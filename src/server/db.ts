// Storage. The server keeps only what it needs to route messages between a
// family's devices: device names, public keys, hashed access tokens and
// signatures. No video, audio, images, baby details or IP addresses.
import { createRequire } from 'node:module';
import type { DatabaseSync as DatabaseSyncType } from 'node:sqlite';
import type { DeviceInfo, OpenInviteResponse, PendingClaim, Role, RosterEntry } from '../shared/protocol.js';

export interface DeviceRow {
  id: string;
  family_id: string;
  role: Role;
  name: string;
  pub: string;
  approved: number;
  created_at: number;
}

export interface InviteRow {
  lookup_id: string;
  family_id: string;
  inviter_id: string;
  role: Role;
  roster: string;
  roster_mac: string;
  expires_at: number;
  claimed_by: string | null;
  join_mac: string | null;
  attempts: number;
}

const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS families (
  id TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS devices (
  id TEXT PRIMARY KEY,
  family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('parent', 'baby')),
  name TEXT NOT NULL,
  pub TEXT NOT NULL,
  approved INTEGER NOT NULL DEFAULT 0,
  token_hash TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL,
  last_seen INTEGER
);
CREATE INDEX IF NOT EXISTS devices_family ON devices(family_id);
CREATE TABLE IF NOT EXISTS endorsements (
  device_id TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  signer_id TEXT NOT NULL,
  sig TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (device_id, signer_id)
);
CREATE TABLE IF NOT EXISTS invites (
  lookup_id TEXT PRIMARY KEY,
  family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  inviter_id TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  role TEXT NOT NULL,
  roster TEXT NOT NULL,
  roster_mac TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  claimed_by TEXT REFERENCES devices(id) ON DELETE CASCADE,
  join_mac TEXT,
  attempts INTEGER NOT NULL DEFAULT 0
);
`;

// Loaded with require so test tooling does not rewrite the "node:" built-in name.
const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite');

export class Store {
  readonly db: DatabaseSyncType;

  constructor(file: string) {
    this.db = new DatabaseSync(file);
    this.db.exec(SCHEMA);
  }

  private tx<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const r = fn();
      this.db.exec('COMMIT');
      return r;
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }

  createFamily(familyId: string, d: { id: string; name: string; pub: string; role: Role; tokenHash: string }): void {
    const now = Date.now();
    this.tx(() => {
      this.db.prepare('INSERT INTO families (id, created_at) VALUES (?, ?)').run(familyId, now);
      this.db.prepare('INSERT INTO devices (id, family_id, role, name, pub, approved, token_hash, created_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?)')
        .run(d.id, familyId, d.role, d.name, d.pub, d.tokenHash, now);
    });
  }

  deviceByToken(tokenHash: string): DeviceRow | undefined {
    return this.db.prepare('SELECT id, family_id, role, name, pub, approved, created_at FROM devices WHERE token_hash = ?')
      .get(tokenHash) as DeviceRow | undefined;
  }

  device(id: string): DeviceRow | undefined {
    return this.db.prepare('SELECT id, family_id, role, name, pub, approved, created_at FROM devices WHERE id = ?')
      .get(id) as DeviceRow | undefined;
  }

  deviceExists(id: string): boolean {
    return !!this.db.prepare('SELECT 1 FROM devices WHERE id = ?').get(id);
  }

  familyDevices(familyId: string): DeviceInfo[] {
    const rows = this.db.prepare('SELECT id, role, name, pub, approved, created_at, last_seen FROM devices WHERE family_id = ? ORDER BY created_at')
      .all(familyId) as { id: string; role: Role; name: string; pub: string; approved: number; created_at: number; last_seen: number | null }[];
    const ends = this.db.prepare(`SELECT e.device_id, e.signer_id, e.sig FROM endorsements e
      JOIN devices d ON d.id = e.device_id WHERE d.family_id = ?`).all(familyId) as { device_id: string; signer_id: string; sig: string }[];
    return rows.map((r) => ({
      id: r.id, role: r.role, name: r.name, pub: r.pub, approved: r.approved === 1, createdAt: r.created_at, lastSeen: r.last_seen,
      endorsements: ends.filter((e) => e.device_id === r.id).map((e) => ({ signer: e.signer_id, sig: e.sig })),
    }));
  }

  touch(id: string): void {
    this.db.prepare('UPDATE devices SET last_seen = ? WHERE id = ?').run(Date.now(), id);
  }

  rename(id: string, name: string): void {
    this.db.prepare('UPDATE devices SET name = ? WHERE id = ?').run(name, id);
  }

  /** Removes a device and its access. Endorsements it signed for others stay, so their approval survives. */
  removeDevice(id: string): void {
    this.db.prepare('DELETE FROM devices WHERE id = ?').run(id);
  }

  deleteFamily(familyId: string): void {
    this.db.prepare('DELETE FROM families WHERE id = ?').run(familyId);
  }

  addEndorsement(deviceId: string, signerId: string, sig: string): void {
    this.tx(() => {
      this.db.prepare('INSERT OR REPLACE INTO endorsements (device_id, signer_id, sig, created_at) VALUES (?, ?, ?, ?)')
        .run(deviceId, signerId, sig, Date.now());
      this.db.prepare('UPDATE devices SET approved = 1 WHERE id = ?').run(deviceId);
    });
  }

  activeInvites(familyId: string): number {
    const r = this.db.prepare('SELECT COUNT(*) AS n FROM invites WHERE family_id = ? AND claimed_by IS NULL AND expires_at > ?')
      .get(familyId, Date.now()) as { n: number };
    return r.n;
  }

  createInvite(i: { lookupId: string; familyId: string; inviterId: string; role: Role; roster: RosterEntry[]; rosterMac: string; expiresAt: number }): boolean {
    try {
      this.db.prepare('INSERT INTO invites (lookup_id, family_id, inviter_id, role, roster, roster_mac, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(i.lookupId, i.familyId, i.inviterId, i.role, JSON.stringify(i.roster), i.rosterMac, i.expiresAt);
      return true;
    } catch {
      return false; // lookup id collision
    }
  }

  /** An open, unclaimed, unexpired invite. Each look-up counts as an attempt; after 5 the invite is burned. */
  openInvite(lookupId: string): OpenInviteResponse | undefined {
    const r = this.liveInvite(lookupId);
    if (!r || r.attempts >= 5) return undefined;
    const inviter = this.device(r.inviter_id);
    if (!inviter) return undefined;
    this.db.prepare('UPDATE invites SET attempts = attempts + 1 WHERE lookup_id = ?').run(lookupId);
    return {
      familyId: r.family_id, role: r.role, inviterRole: inviter.role, inviterName: inviter.name,
      roster: JSON.parse(r.roster) as RosterEntry[], rosterMac: r.roster_mac, expiresAt: r.expires_at,
    };
  }

  /** An unclaimed, unexpired invite, without counting a look-up. */
  liveInvite(lookupId: string): InviteRow | undefined {
    const r = this.db.prepare('SELECT * FROM invites WHERE lookup_id = ?').get(lookupId) as InviteRow | undefined;
    return r && !r.claimed_by && r.expires_at > Date.now() ? r : undefined;
  }

  /** Withdraws an unclaimed invite. Only the device that made it can. */
  cancelInvite(lookupId: string, inviterId: string): void {
    this.db.prepare('DELETE FROM invites WHERE lookup_id = ? AND inviter_id = ? AND claimed_by IS NULL').run(lookupId, inviterId);
  }

  /** Atomically claims an invite and creates the new device. Returns the invite's family, or undefined. */
  claimInvite(lookupId: string, d: { id: string; name: string; pub: string; tokenHash: string }, joinMac: string):
    { familyId: string; role: Role; inviterId: string } | undefined {
    return this.tx(() => {
      const r = this.db.prepare('SELECT * FROM invites WHERE lookup_id = ?').get(lookupId) as InviteRow | undefined;
      if (!r || r.claimed_by || r.expires_at <= Date.now()) return undefined;
      this.db.prepare('INSERT INTO devices (id, family_id, role, name, pub, token_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(d.id, r.family_id, r.role, d.name, d.pub, d.tokenHash, Date.now());
      this.db.prepare('UPDATE invites SET claimed_by = ?, join_mac = ? WHERE lookup_id = ?').run(d.id, joinMac, lookupId);
      return { familyId: r.family_id, role: r.role, inviterId: r.inviter_id };
    });
  }

  /** Devices that used this parent's invites and are still waiting for its approval. */
  pendingClaims(inviterId: string): PendingClaim[] {
    const rows = this.db.prepare(`SELECT i.lookup_id, i.join_mac, d.id, d.pub, d.role, d.name FROM invites i
      JOIN devices d ON d.id = i.claimed_by
      WHERE i.inviter_id = ? AND d.approved = 0`)
      .all(inviterId) as { lookup_id: string; join_mac: string; id: string; pub: string; role: Role; name: string }[];
    return rows.map((r) => ({ lookupId: r.lookup_id, joinMac: r.join_mac, device: { id: r.id, pub: r.pub, role: r.role, name: r.name } }));
  }

  purgeExpired(): void {
    this.db.prepare('DELETE FROM invites WHERE claimed_by IS NULL AND expires_at < ?').run(Date.now() - 60_000);
    // Devices that joined but were never approved within a day are removed.
    this.db.prepare('DELETE FROM devices WHERE approved = 0 AND created_at < ?').run(Date.now() - 86_400_000);
  }

  close(): void { this.db.close(); }
}
