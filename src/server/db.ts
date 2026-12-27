// Storage. For the camera, the server keeps only what it needs to route messages
// between a family's devices: device names, public keys, hashed access tokens and
// signatures. Parent accounts store a slow password hash (never the password).
// Baby profiles, tracker records, AI notes and two-step secrets are encrypted
// with the server's data key before they are written (see vault.ts).
// No video, audio, photos or IP addresses are ever stored.
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import type { DatabaseSync as DatabaseSyncType } from 'node:sqlite';
import type { Baby, BabyProfile, Entry, EntryData, Insight } from '../shared/care.js';
import type { Plan, PlanData } from '../shared/pets.js';
import type {
  DeviceInfo, FamilySettings, GuestPermission, OpenInviteResponse, PendingClaim, Role, RosterEntry, ShareInfo, Song, AdminAccount, AdminCounts, AdminSession, AiSettings, AiTotals, AuditRow,
} from '../shared/protocol.js';
import type { Vault } from './vault.js';

export interface DeviceRow {
  id: string;
  family_id: string;
  role: Role;
  name: string;
  pub: string;
  approved: number;
  created_at: number;
  account_id: string | null;
  expires_at: number | null;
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

export interface AccountRow {
  id: string;
  /** 1 when the operator turned this account off. */
  disabled: number;
  email: string;
  name: string;
  password_hash: string | null;
  google_sub: string | null;
  family_id: string | null;
  totp: string | null;
  recovery_hash: string | null;
  failed: number;
  locked_until: number | null;
  created_at: number;
}

export interface ShareRow {
  lookup_id: string;
  family_id: string;
  device_id: string;
  label: string;
  roster: string;
  roster_mac: string;
  baby_ids: string;
  created_by: string | null;
  created_at: number;
  expires_at: number;
  /** JSON list of GuestPermission. */
  allow: string;
}

/** Only a guess until the operator enters the provider's real prices on the admin page. */
export const DEFAULT_AI_PRICE = { inPerMillion: 5, outPerMillion: 25 };

const DEFAULT_SETTINGS: FamilySettings = { sessionDays: 30, guestMinutes: 60, ai: false };

const SCHEMA_V1 = `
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

/** Version 2: parent accounts, guests, sign-in expiry, and the family's baby records. */
const MIGRATE_V2 = `
CREATE TABLE accounts (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  password_hash TEXT,
  google_sub TEXT UNIQUE,
  family_id TEXT REFERENCES families(id) ON DELETE SET NULL,
  totp TEXT,
  recovery_hash TEXT,
  failed INTEGER NOT NULL DEFAULT 0,
  locked_until INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX accounts_family ON accounts(family_id);

CREATE TABLE devices_v2 (
  id TEXT PRIMARY KEY,
  family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('parent', 'baby', 'guest')),
  name TEXT NOT NULL,
  pub TEXT NOT NULL,
  approved INTEGER NOT NULL DEFAULT 0,
  token_hash TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL,
  last_seen INTEGER,
  account_id TEXT REFERENCES accounts(id) ON DELETE SET NULL,
  expires_at INTEGER,
  agent TEXT
);
INSERT INTO devices_v2 (id, family_id, role, name, pub, approved, token_hash, created_at, last_seen)
  SELECT id, family_id, role, name, pub, approved, token_hash, created_at, last_seen FROM devices;
DROP TABLE devices;
ALTER TABLE devices_v2 RENAME TO devices;
CREATE INDEX devices_family ON devices(family_id);
CREATE INDEX devices_account ON devices(account_id);

CREATE TABLE settings (
  family_id TEXT PRIMARY KEY REFERENCES families(id) ON DELETE CASCADE,
  data TEXT NOT NULL
);

CREATE TABLE shares (
  lookup_id TEXT PRIMARY KEY,
  family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  device_id TEXT NOT NULL UNIQUE REFERENCES devices(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  roster TEXT NOT NULL,
  roster_mac TEXT NOT NULL,
  baby_ids TEXT NOT NULL,
  created_by TEXT,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE TABLE babies (
  id TEXT PRIMARY KEY,
  family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  data TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX babies_family ON babies(family_id);

CREATE TABLE entries (
  id TEXT PRIMARY KEY,
  family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  baby_id TEXT NOT NULL REFERENCES babies(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  at INTEGER NOT NULL,
  end_at INTEGER,
  data TEXT NOT NULL,
  by_name TEXT,
  updated_at INTEGER NOT NULL
);
CREATE INDEX entries_baby_at ON entries(baby_id, at);

CREATE TABLE insights (
  baby_id TEXT PRIMARY KEY REFERENCES babies(id) ON DELETE CASCADE,
  day TEXT NOT NULL,
  data TEXT NOT NULL
);

CREATE TABLE ai_usage (
  family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  day TEXT NOT NULL,
  count INTEGER NOT NULL,
  PRIMARY KEY (family_id, day)
);
`;

// Loaded with require so test tooling does not rewrite the "node:" built-in name.
const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite');

const DEVICE_COLS = 'id, family_id, role, name, pub, approved, created_at, account_id, expires_at';

export class Store {
  readonly db: DatabaseSyncType;

  constructor(file: string, private vault: Vault) {
    this.db = new DatabaseSync(file);
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA secure_delete = ON;');
    this.migrate();
  }

  private migrate(): void {
    this.db.exec(SCHEMA_V1);
    const version = (this.db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version;
    if (version < 2) {
      // Rebuilding the devices table needs foreign keys off for the copy (SQLite's documented procedure).
      this.db.exec('PRAGMA foreign_keys = OFF');
      this.tx(() => {
        this.db.exec(MIGRATE_V2);
        this.db.exec('PRAGMA user_version = 2');
      });
      this.db.exec('PRAGMA foreign_keys = ON');
      const problems = this.db.prepare('PRAGMA foreign_key_check').all();
      if (problems.length) throw new Error('Database migration left broken references.');
    }
    if (version < 3) {
      // Version 3: what a guest may do besides watching.
      this.tx(() => {
        this.db.exec("ALTER TABLE shares ADD COLUMN allow TEXT NOT NULL DEFAULT '[]'");
        this.db.exec('PRAGMA user_version = 3');
      });
    }
    if (version < 4) {
      // Version 4: a parent of another family asked to move into this one. Remembers the device it
      // came from, until a parent here approves and the move is finished.
      this.tx(() => {
        this.db.exec('ALTER TABLE devices ADD COLUMN moving_from TEXT');
        this.db.exec('PRAGMA user_version = 4');
      });
    }
    if (version < 5) {
      // Version 5: repeating care for a pet (medicine, flea and tick, grooming). Sealed like the records.
      this.tx(() => {
        this.db.exec(`
          CREATE TABLE plans (
            id TEXT PRIMARY KEY,
            family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
            baby_id TEXT NOT NULL REFERENCES babies(id) ON DELETE CASCADE,
            data TEXT NOT NULL,
            created_at INTEGER NOT NULL
          );
          CREATE INDEX plans_baby ON plans(baby_id);
        `);
        this.db.exec('PRAGMA user_version = 5');
      });
    }
    if (version < 6) {
      // Version 6: the family song library. The title is sealed like other family text; the MP3 file
      // itself is kept by the server's song storage (see songs.ts), named by the song's id.
      this.tx(() => {
        this.db.exec(`
          CREATE TABLE songs (
            id TEXT PRIMARY KEY,
            family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
            title TEXT NOT NULL,
            size INTEGER NOT NULL,
            created_at INTEGER NOT NULL
          );
          CREATE INDEX songs_family ON songs(family_id);
        `);
        this.db.exec('PRAGMA user_version = 6');
      });
    }
    if (version < 7) {
      // Version 7: what the operator's admin page needs. A way to turn an account off, a short log of
      // security events (no IP addresses, no family content), every AI call's token counts, and settings.
      this.tx(() => {
        this.db.exec(`
          ALTER TABLE accounts ADD COLUMN disabled INTEGER NOT NULL DEFAULT 0;
          CREATE TABLE audit (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            at INTEGER NOT NULL,
            event TEXT NOT NULL,
            account_id TEXT,
            detail TEXT
          );
          CREATE INDEX audit_at ON audit(at);
          CREATE TABLE ai_calls (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            at INTEGER NOT NULL,
            family_id TEXT,
            kind TEXT NOT NULL,
            model TEXT NOT NULL,
            input_tokens INTEGER NOT NULL,
            output_tokens INTEGER NOT NULL
          );
          CREATE INDEX ai_calls_at ON ai_calls(at);
          CREATE TABLE admin_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
        `);
        this.db.exec('PRAGMA user_version = 7');
      });
    }
    if (version < 8) {
      // Version 8: alerts to parents' phones. Where Google delivers them (sealed; the hash finds a
      // phone that changed hands), and which baby screens are listening for crying.
      this.tx(() => {
        this.db.exec(`
          CREATE TABLE push_tokens (
            device_id TEXT PRIMARY KEY REFERENCES devices(id) ON DELETE CASCADE,
            token_hash TEXT NOT NULL UNIQUE,
            token TEXT NOT NULL,
            lang TEXT NOT NULL
          );
          CREATE TABLE listening (
            device_id TEXT PRIMARY KEY REFERENCES devices(id) ON DELETE CASCADE,
            told INTEGER NOT NULL DEFAULT 0
          );
        `);
        this.db.exec('PRAGMA user_version = 8');
      });
    }
  }

  tx<T>(fn: () => T): T {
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

  // ======================= families and devices =======================
  createFamily(familyId: string, d: { id: string; name: string; pub: string; role: Role; tokenHash: string; accountId?: string; expiresAt?: number | null; agent?: string | null }): void {
    const now = Date.now();
    this.tx(() => {
      this.db.prepare('INSERT INTO families (id, created_at) VALUES (?, ?)').run(familyId, now);
      this.db.prepare(`INSERT INTO devices (id, family_id, role, name, pub, approved, token_hash, created_at, account_id, expires_at, agent)
        VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)`)
        .run(d.id, familyId, d.role, d.name, d.pub, d.tokenHash, now, d.accountId ?? null, d.expiresAt ?? null, d.agent ?? null);
      if (d.accountId) this.db.prepare('UPDATE accounts SET family_id = ? WHERE id = ?').run(familyId, d.accountId);
    });
  }

  /** The device holding this access token, unless its sign-in has ended. */
  deviceByToken(tokenHash: string): DeviceRow | undefined {
    return this.db.prepare(`SELECT ${DEVICE_COLS} FROM devices WHERE token_hash = ? AND (expires_at IS NULL OR expires_at > ?)`)
      .get(tokenHash, Date.now()) as DeviceRow | undefined;
  }

  device(id: string): DeviceRow | undefined {
    return this.db.prepare(`SELECT ${DEVICE_COLS} FROM devices WHERE id = ?`).get(id) as DeviceRow | undefined;
  }

  deviceExists(id: string): boolean {
    return !!this.db.prepare('SELECT 1 FROM devices WHERE id = ?').get(id);
  }

  familyDevices(familyId: string): DeviceInfo[] {
    const rows = this.db.prepare(`SELECT d.id, d.role, d.name, d.pub, d.approved, d.created_at, d.last_seen, d.expires_at, d.agent, a.name AS account_name, s.allow
      FROM devices d LEFT JOIN accounts a ON a.id = d.account_id LEFT JOIN shares s ON s.device_id = d.id
      WHERE d.family_id = ? AND (d.role != 'guest' OR d.expires_at > ?) ORDER BY d.created_at`)
      .all(familyId, Date.now()) as { id: string; role: Role; name: string; pub: string; approved: number; created_at: number; last_seen: number | null; expires_at: number | null; agent: string | null; account_name: string | null; allow: string | null }[];
    const ends = this.db.prepare(`SELECT e.device_id, e.signer_id, e.sig FROM endorsements e
      JOIN devices d ON d.id = e.device_id WHERE d.family_id = ?`).all(familyId) as { device_id: string; signer_id: string; sig: string }[];
    return rows.map((r) => ({
      id: r.id, role: r.role, name: r.name, pub: r.pub, approved: r.approved === 1, createdAt: r.created_at, lastSeen: r.last_seen,
      expiresAt: r.expires_at, agent: r.agent, accountName: r.account_name,
      ...(r.role === 'guest' ? { allow: JSON.parse(r.allow ?? '[]') as GuestPermission[] } : {}),
      endorsements: ends.filter((e) => e.device_id === r.id).map((e) => ({ signer: e.signer_id, sig: e.sig })),
    }));
  }

  touch(id: string): void {
    this.db.prepare('UPDATE devices SET last_seen = ? WHERE id = ?').run(Date.now(), id);
  }

  /** Moves a parent's sign-in end date forward (sliding expiry: it ends after N days without use). */
  extend(id: string, expiresAt: number): void {
    this.db.prepare("UPDATE devices SET expires_at = ? WHERE id = ? AND role = 'parent'").run(expiresAt, id);
  }

  rename(id: string, name: string): void {
    this.db.prepare('UPDATE devices SET name = ? WHERE id = ?').run(name, id);
  }

  /** Removes a device and its access. Endorsements it signed for others stay, so their approval survives. */
  removeDevice(id: string): void {
    this.db.prepare('DELETE FROM devices WHERE id = ?').run(id);
  }

  /** Ends a parent device's sign-in but keeps its record, so signing in again on it keeps its camera approval. */
  signOutDevice(id: string, replacementHash: string): void {
    this.db.prepare('UPDATE devices SET token_hash = ?, expires_at = ? WHERE id = ?').run(replacementHash, Date.now() - 1, id);
  }

  /** Song files of families that were deleted, waiting for the server to remove them from storage. */
  private orphanSongs: string[] = [];

  deleteFamily(familyId: string): void {
    this.orphanSongs.push(...this.songIds(familyId).map((id) => `${familyId}/${id}`));
    this.db.prepare('DELETE FROM families WHERE id = ?').run(familyId);
  }

  takeOrphanSongs(): string[] {
    return this.orphanSongs.splice(0);
  }

  addEndorsement(deviceId: string, signerId: string, sig: string): void {
    this.tx(() => {
      this.db.prepare('INSERT OR REPLACE INTO endorsements (device_id, signer_id, sig, created_at) VALUES (?, ?, ?, ?)')
        .run(deviceId, signerId, sig, Date.now());
      this.db.prepare('UPDATE devices SET approved = 1 WHERE id = ?').run(deviceId);
    });
  }

  // ---------- parent sign-in on a device ----------
  /**
   * Gives a signed-in parent account access on this device. A device this account used
   * before keeps its record (and with it its camera approval); a new one joins the family.
   */
  attachParentDevice(a: { familyId: string; accountId: string; id: string; pub: string; name: string; tokenHash: string; expiresAt: number; agent: string | null }): 'reattached' | 'new' | 'taken' {
    return this.tx(() => {
      const existing = this.device(a.id);
      if (existing) {
        if (existing.family_id !== a.familyId || existing.role !== 'parent') return 'taken';
        if (existing.account_id && existing.account_id !== a.accountId) return 'taken';
        this.db.prepare('UPDATE devices SET token_hash = ?, expires_at = ?, account_id = ?, agent = ?, approved = 1 WHERE id = ?')
          .run(a.tokenHash, a.expiresAt, a.accountId, a.agent, a.id);
        return 'reattached';
      }
      this.db.prepare(`INSERT INTO devices (id, family_id, role, name, pub, approved, token_hash, created_at, account_id, expires_at, agent)
        VALUES (?, ?, 'parent', ?, ?, 1, ?, ?, ?, ?, ?)`)
        .run(a.id, a.familyId, a.name, a.pub, a.tokenHash, Date.now(), a.accountId, a.expiresAt, a.agent);
      return 'new';
    });
  }

  /** Links the parent device that is signed in to an account (after creating one from that device). */
  linkDeviceAccount(deviceId: string, accountId: string, familyId: string, expiresAt: number, agent: string | null): void {
    this.tx(() => {
      this.db.prepare('UPDATE devices SET account_id = ?, expires_at = ?, agent = COALESCE(agent, ?) WHERE id = ?').run(accountId, expiresAt, agent, deviceId);
      this.db.prepare('UPDATE accounts SET family_id = ? WHERE id = ?').run(familyId, accountId);
    });
  }

  accountDevices(accountId: string): string[] {
    return (this.db.prepare('SELECT id FROM devices WHERE account_id = ?').all(accountId) as { id: string }[]).map((r) => r.id);
  }

  // ======================= invites (pairing) =======================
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
  /**
   * `move`: a parent device of another family is moving here (with its account, if any). The new
   * device remembers where it came from; nothing else changes until a parent here approves it.
   */
  claimInvite(lookupId: string, d: { id: string; name: string; pub: string; tokenHash: string; expiresAt: number | null; agent: string | null }, joinMac: string,
    move?: { fromDevice: string; fromFamily: string; accountId: string | null }):
    { familyId: string; role: Role; inviterId: string } | undefined {
    return this.tx(() => {
      const r = this.db.prepare('SELECT * FROM invites WHERE lookup_id = ?').get(lookupId) as InviteRow | undefined;
      if (!r || r.claimed_by || r.expires_at <= Date.now()) return undefined;
      if (move && (r.role !== 'parent' || r.family_id === move.fromFamily)) return undefined;
      this.db.prepare(`INSERT INTO devices (id, family_id, role, name, pub, token_hash, created_at, expires_at, agent, account_id, moving_from)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(d.id, r.family_id, r.role, d.name, d.pub, d.tokenHash, Date.now(), r.role === 'parent' ? d.expiresAt : null, d.agent,
          move?.accountId ?? null, move?.fromDevice ?? null);
      this.db.prepare('UPDATE invites SET claimed_by = ?, join_mac = ? WHERE lookup_id = ?').run(d.id, joinMac, lookupId);
      return { familyId: r.family_id, role: r.role, inviterId: r.inviter_id };
    });
  }

  /**
   * What leaving this family would leave behind, for a parent device about to move to another
   * family. `alone`: no other parent stays, so the baby records go along.
   */
  leavePreview(deviceId: string): { alone: boolean; babies: string[]; screens: string[] } {
    const dv = this.device(deviceId)!;
    const mine = new Set([dv.id, ...(dv.account_id ? this.accountDevices(dv.account_id) : [])]);
    const all = this.familyDevices(dv.family_id);
    const alone = !all.some((x) => x.role === 'parent' && x.approved && !mine.has(x.id))
      && !this.familyAccounts(dv.family_id).some((a) => a.id !== dv.account_id);
    return {
      alone,
      babies: alone ? this.babies(dv.family_id).map((b) => b.name) : [],
      screens: all.filter((x) => x.role === 'baby').map((x) => x.name),
    };
  }

  /**
   * Finishes a move once a parent of the new family approved the device: the account (if any)
   * belongs to the new family from now on, and its devices in the old family are removed. If no
   * parent is left in the old family, its baby records come along: a baby with the same name here
   * gets the records added to it, others come over as they are. An old family with no devices
   * left is closed. Baby screens stay behind, with no parents, so a parent can scan them again.
   */
  completeMove(deviceId: string): { from: string; to: string; removed: string[]; babies: number; closed: boolean } | undefined {
    return this.tx(() => {
      const row = this.db.prepare('SELECT family_id, account_id, moving_from FROM devices WHERE id = ?').get(deviceId) as
        { family_id: string; account_id: string | null; moving_from: string | null } | undefined;
      if (!row?.moving_from) return undefined;
      this.db.prepare('UPDATE devices SET moving_from = NULL WHERE id = ?').run(deviceId);
      const to = row.family_id;
      const old = this.device(row.moving_from);
      const from = old?.family_id ?? (row.account_id ? this.account(row.account_id)?.family_id ?? null : null);
      if (row.account_id) this.db.prepare('UPDATE accounts SET family_id = ? WHERE id = ?').run(to, row.account_id);
      if (!from || from === to) return undefined;

      const removed = (this.db.prepare('SELECT id FROM devices WHERE family_id = ? AND (id = ? OR (account_id IS NOT NULL AND account_id = ?))')
        .all(from, row.moving_from, row.account_id) as { id: string }[]).map((r) => r.id);
      for (const id of removed) this.removeDevice(id);

      const parentsLeft = (this.db.prepare("SELECT COUNT(*) AS n FROM devices WHERE family_id = ? AND role = 'parent' AND approved = 1").get(from) as { n: number }).n;
      const accountsLeft = this.familyAccounts(from).length;
      let babies = 0, closed = false;
      if (!parentsLeft && !accountsLeft) {
        const key = (n: string) => n.trim().toLocaleLowerCase();
        const here = this.babies(to);
        for (const b of this.babies(from)) {
          const same = here.find((x) => key(x.name) === key(b.name));
          if (same) {
            this.db.prepare('UPDATE entries SET baby_id = ?, family_id = ? WHERE baby_id = ?').run(same.id, to, b.id);
            this.db.prepare('UPDATE plans SET baby_id = ?, family_id = ? WHERE baby_id = ?').run(same.id, to, b.id);
            this.db.prepare('DELETE FROM babies WHERE id = ?').run(b.id);
          } else {
            this.db.prepare('UPDATE babies SET family_id = ? WHERE id = ?').run(to, b.id);
            this.db.prepare('UPDATE entries SET family_id = ? WHERE baby_id = ?').run(to, b.id);
            this.db.prepare('UPDATE plans SET family_id = ? WHERE baby_id = ?').run(to, b.id);
          }
          babies++;
        }
        const left = (this.db.prepare("SELECT COUNT(*) AS n FROM devices WHERE family_id = ? AND role != 'guest'").get(from) as { n: number }).n;
        if (!left) { this.deleteFamily(from); closed = true; }
      }
      return { from, to, removed, babies, closed };
    });
  }

  /** An existing parent device uses a same-family invite to ask the inviter for its endorsement. */
  vouchInvite(lookupId: string, deviceId: string, familyId: string, joinMac: string): string | undefined {
    return this.tx(() => {
      const r = this.db.prepare('SELECT * FROM invites WHERE lookup_id = ?').get(lookupId) as InviteRow | undefined;
      if (!r || r.claimed_by || r.expires_at <= Date.now() || r.family_id !== familyId || r.role !== 'parent') return undefined;
      this.db.prepare('UPDATE invites SET claimed_by = ?, join_mac = ? WHERE lookup_id = ?').run(deviceId, joinMac, lookupId);
      return r.inviter_id;
    });
  }

  /** Devices that used this device's invites and still wait for its endorsement. */
  pendingClaims(inviterId: string): PendingClaim[] {
    const rows = this.db.prepare(`SELECT i.lookup_id, i.join_mac, d.id, d.pub, d.role, d.name FROM invites i
      JOIN devices d ON d.id = i.claimed_by
      WHERE i.inviter_id = ? AND (d.approved = 0 OR NOT EXISTS (SELECT 1 FROM endorsements e WHERE e.device_id = d.id AND e.signer_id = i.inviter_id))`)
      .all(inviterId) as { lookup_id: string; join_mac: string; id: string; pub: string; role: Role; name: string }[];
    return rows.map((r) => ({ lookupId: r.lookup_id, joinMac: r.join_mac, device: { id: r.id, pub: r.pub, role: r.role, name: r.name } }));
  }

  // ======================= guest share links =======================
  createShare(s: { lookupId: string; familyId: string; device: { id: string; pub: string; tokenHash: string }; label: string; roster: RosterEntry[]; rosterMac: string; babyIds: string[]; createdBy: string; endorsement: string; expiresAt: number; allow: GuestPermission[] }): void {
    const now = Date.now();
    this.tx(() => {
      this.db.prepare(`INSERT INTO devices (id, family_id, role, name, pub, approved, token_hash, created_at, expires_at)
        VALUES (?, ?, 'guest', ?, ?, 1, ?, ?, ?)`).run(s.device.id, s.familyId, s.label, s.device.pub, s.device.tokenHash, now, s.expiresAt);
      this.db.prepare('INSERT INTO endorsements (device_id, signer_id, sig, created_at) VALUES (?, ?, ?, ?)').run(s.device.id, s.createdBy, s.endorsement, now);
      this.db.prepare(`INSERT INTO shares (lookup_id, family_id, device_id, label, roster, roster_mac, baby_ids, created_by, created_at, expires_at, allow)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(s.lookupId, s.familyId, s.device.id, s.label, JSON.stringify(s.roster), s.rosterMac, JSON.stringify(s.babyIds), s.createdBy, now, s.expiresAt, JSON.stringify(s.allow));
    });
  }

  liveShare(lookupId: string): ShareRow | undefined {
    const r = this.db.prepare('SELECT * FROM shares WHERE lookup_id = ?').get(lookupId) as ShareRow | undefined;
    return r && r.expires_at > Date.now() ? r : undefined;
  }

  shareByDevice(deviceId: string): ShareRow | undefined {
    return this.db.prepare('SELECT * FROM shares WHERE device_id = ?').get(deviceId) as ShareRow | undefined;
  }

  /** A new access token for the guest device: whoever opens the link last is the one watching. */
  setGuestToken(deviceId: string, tokenHash: string): void {
    this.db.prepare("UPDATE devices SET token_hash = ? WHERE id = ? AND role = 'guest'").run(tokenHash, deviceId);
  }

  familyShares(familyId: string): ShareInfo[] {
    const rows = this.db.prepare(`SELECT s.*, d.name AS creator FROM shares s LEFT JOIN devices d ON d.id = s.created_by
      WHERE s.family_id = ? AND s.expires_at > ? ORDER BY s.created_at DESC`).all(familyId, Date.now()) as unknown as (ShareRow & { creator: string | null })[];
    return rows.map((r) => ({ deviceId: r.device_id, label: r.label, createdAt: r.created_at, expiresAt: r.expires_at, createdBy: r.creator, babyIds: JSON.parse(r.baby_ids) as string[], allow: JSON.parse(r.allow) as GuestPermission[] }));
  }

  /** Guest devices whose time is up (to disconnect them). */
  expiredGuests(): { id: string; family_id: string }[] {
    return this.db.prepare("SELECT id, family_id FROM devices WHERE role = 'guest' AND expires_at <= ?").all(Date.now()) as { id: string; family_id: string }[];
  }

  // ======================= accounts =======================
  createAccount(a: { id: string; email: string; name: string; passwordHash: string | null; googleSub: string | null; recoveryHash: string | null }): boolean {
    try {
      this.db.prepare('INSERT INTO accounts (id, email, name, password_hash, google_sub, recovery_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(a.id, a.email, a.name, a.passwordHash, a.googleSub, a.recoveryHash, Date.now());
      return true;
    } catch {
      return false; // email or Google account already registered
    }
  }

  account(id: string): AccountRow | undefined {
    return this.db.prepare('SELECT * FROM accounts WHERE id = ?').get(id) as AccountRow | undefined;
  }

  accountByEmail(email: string): AccountRow | undefined {
    return this.db.prepare('SELECT * FROM accounts WHERE email = ?').get(email) as AccountRow | undefined;
  }

  accountByGoogle(sub: string): AccountRow | undefined {
    return this.db.prepare('SELECT * FROM accounts WHERE google_sub = ?').get(sub) as AccountRow | undefined;
  }

  familyAccounts(familyId: string): { id: string; name: string; email: string; created_at: number }[] {
    return this.db.prepare('SELECT id, name, email, created_at FROM accounts WHERE family_id = ? ORDER BY created_at').all(familyId) as { id: string; name: string; email: string; created_at: number }[];
  }

  updateAccount(id: string, f: Partial<{ name: string; password_hash: string | null; google_sub: string | null; totp: string | null; recovery_hash: string | null; family_id: string | null }>): void {
    const keys = Object.keys(f) as (keyof typeof f)[];
    if (!keys.length) return;
    this.db.prepare(`UPDATE accounts SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`).run(...keys.map((k) => f[k] ?? null), id);
  }

  /** Counts a failed sign-in. After 5 in a row the account waits, longer each time (up to an hour). */
  recordFailure(id: string): void {
    const a = this.account(id);
    if (!a) return;
    const failed = a.failed + 1;
    const lock = failed >= 5 ? Date.now() + Math.min(3600_000, 60_000 * 2 ** (failed - 5)) : null;
    this.db.prepare('UPDATE accounts SET failed = ?, locked_until = ? WHERE id = ?').run(failed, lock, id);
  }

  clearFailures(id: string): void {
    this.db.prepare('UPDATE accounts SET failed = 0, locked_until = NULL WHERE id = ?').run(id);
  }

  deleteAccount(id: string): void {
    this.db.prepare('DELETE FROM accounts WHERE id = ?').run(id);
  }

  sealTotp(accountId: string, secret: string): string { return this.vault.seal(`totp:${accountId}`, secret); }
  openTotp(accountId: string, sealed: string): string { return this.vault.open<string>(`totp:${accountId}`, sealed); }

  // ======================= family settings =======================
  settings(familyId: string): FamilySettings {
    const r = this.db.prepare('SELECT data FROM settings WHERE family_id = ?').get(familyId) as { data: string } | undefined;
    return { ...DEFAULT_SETTINGS, ...(r ? JSON.parse(r.data) as Partial<FamilySettings> : {}) };
  }

  saveSettings(familyId: string, s: FamilySettings): void {
    this.db.prepare('INSERT INTO settings (family_id, data) VALUES (?, ?) ON CONFLICT(family_id) DO UPDATE SET data = excluded.data')
      .run(familyId, JSON.stringify(s));
  }

  // ======================= babies and records =======================
  babies(familyId: string): Baby[] {
    const rows = this.db.prepare('SELECT id, data, created_at FROM babies WHERE family_id = ? ORDER BY created_at').all(familyId) as { id: string; data: string; created_at: number }[];
    return rows.map((r) => ({ id: r.id, createdAt: r.created_at, ...this.vault.open<BabyProfile>(`baby:${r.id}`, r.data) }));
  }

  baby(familyId: string, id: string): Baby | undefined {
    return this.babies(familyId).find((b) => b.id === id);
  }

  saveBaby(familyId: string, id: string, p: BabyProfile, isNew: boolean): void {
    const data = this.vault.seal(`baby:${id}`, p);
    if (isNew) this.db.prepare('INSERT INTO babies (id, family_id, data, created_at) VALUES (?, ?, ?, ?)').run(id, familyId, data, Date.now());
    else this.db.prepare('UPDATE babies SET data = ? WHERE id = ? AND family_id = ?').run(data, id, familyId);
  }

  deleteBaby(familyId: string, id: string): void {
    this.db.prepare('DELETE FROM babies WHERE id = ? AND family_id = ?').run(id, familyId);
  }

  countBabies(familyId: string): number {
    return (this.db.prepare('SELECT COUNT(*) AS n FROM babies WHERE family_id = ?').get(familyId) as { n: number }).n;
  }

  countEntries(babyId: string): number {
    return (this.db.prepare('SELECT COUNT(*) AS n FROM entries WHERE baby_id = ?').get(babyId) as { n: number }).n;
  }

  private rowToEntry(r: { id: string; baby_id: string; at: number; end_at: number | null; data: string; by_name: string | null; updated_at: number }): Entry {
    return { id: r.id, babyId: r.baby_id, at: r.at, end: r.end_at, data: this.vault.open<EntryData>(`entry:${r.id}`, r.data), by: r.by_name, updatedAt: r.updated_at };
  }

  /** Records for a baby between two times (by start time), newest first. Running timers are always included. */
  entries(familyId: string, babyId: string, from: number, to: number, types?: string[]): Entry[] {
    const typeClause = types?.length ? ` AND type IN (${types.map(() => '?').join(',')})` : '';
    const rows = this.db.prepare(`SELECT id, baby_id, at, end_at, data, by_name, updated_at FROM entries
      WHERE family_id = ? AND baby_id = ? AND ((at >= ? AND at < ?) OR (end_at IS NULL AND type IN ('sleep', 'feed', 'walk')))${typeClause}
      ORDER BY at DESC LIMIT 5000`).all(familyId, babyId, from, to, ...(types ?? [])) as Parameters<Store['rowToEntry']>[0][];
    return rows.map((r) => this.rowToEntry(r));
  }

  /** Every record of these kinds, whenever it happened (growth, milestones, vaccines). */
  entriesOfType(familyId: string, babyId: string, types: string[]): Entry[] {
    const rows = this.db.prepare(`SELECT id, baby_id, at, end_at, data, by_name, updated_at FROM entries
      WHERE family_id = ? AND baby_id = ? AND type IN (${types.map(() => '?').join(',')}) ORDER BY at DESC LIMIT 5000`)
      .all(familyId, babyId, ...types) as Parameters<Store['rowToEntry']>[0][];
    return rows.map((r) => this.rowToEntry(r));
  }

  entry(familyId: string, id: string): Entry | undefined {
    const r = this.db.prepare('SELECT id, baby_id, at, end_at, data, by_name, updated_at FROM entries WHERE id = ? AND family_id = ?')
      .get(id, familyId) as Parameters<Store['rowToEntry']>[0] | undefined;
    return r ? this.rowToEntry(r) : undefined;
  }

  saveEntry(familyId: string, e: Entry, isNew: boolean): void {
    const data = this.vault.seal(`entry:${e.id}`, e.data);
    if (isNew) {
      this.db.prepare('INSERT INTO entries (id, family_id, baby_id, type, at, end_at, data, by_name, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(e.id, familyId, e.babyId, e.data.type, e.at, e.end, data, e.by, e.updatedAt);
    } else {
      this.db.prepare('UPDATE entries SET type = ?, at = ?, end_at = ?, data = ?, updated_at = ? WHERE id = ? AND family_id = ?')
        .run(e.data.type, e.at, e.end, data, e.updatedAt, e.id, familyId);
    }
  }

  deleteEntry(familyId: string, id: string): boolean {
    return Number(this.db.prepare('DELETE FROM entries WHERE id = ? AND family_id = ?').run(id, familyId).changes) > 0;
  }

  // ======================= repeating care =======================
  plans(familyId: string, babyId: string): Plan[] {
    const rows = this.db.prepare('SELECT id, baby_id, data, created_at FROM plans WHERE family_id = ? AND baby_id = ? ORDER BY created_at')
      .all(familyId, babyId) as { id: string; baby_id: string; data: string; created_at: number }[];
    return rows.map((r) => ({ id: r.id, babyId: r.baby_id, createdAt: r.created_at, data: this.vault.open<PlanData>(`plan:${r.id}`, r.data) }));
  }

  plan(familyId: string, id: string): Plan | undefined {
    const r = this.db.prepare('SELECT id, baby_id, data, created_at FROM plans WHERE id = ? AND family_id = ?')
      .get(id, familyId) as { id: string; baby_id: string; data: string; created_at: number } | undefined;
    return r ? { id: r.id, babyId: r.baby_id, createdAt: r.created_at, data: this.vault.open<PlanData>(`plan:${r.id}`, r.data) } : undefined;
  }

  countPlans(babyId: string): number {
    return (this.db.prepare('SELECT COUNT(*) AS n FROM plans WHERE baby_id = ?').get(babyId) as { n: number }).n;
  }

  savePlan(familyId: string, p: Plan, isNew: boolean): void {
    const data = this.vault.seal(`plan:${p.id}`, p.data);
    if (isNew) this.db.prepare('INSERT INTO plans (id, family_id, baby_id, data, created_at) VALUES (?, ?, ?, ?, ?)').run(p.id, familyId, p.babyId, data, p.createdAt);
    else this.db.prepare('UPDATE plans SET data = ? WHERE id = ? AND family_id = ?').run(data, p.id, familyId);
  }

  deletePlan(familyId: string, id: string): boolean {
    return Number(this.db.prepare('DELETE FROM plans WHERE id = ? AND family_id = ?').run(id, familyId).changes) > 0;
  }

  // ======================= AI insights =======================
  insight(babyId: string): { day: string; insight: Insight } | undefined {
    const r = this.db.prepare('SELECT day, data FROM insights WHERE baby_id = ?').get(babyId) as { day: string; data: string } | undefined;
    return r ? { day: r.day, insight: this.vault.open<Insight>(`insight:${babyId}`, r.data) } : undefined;
  }

  saveInsight(babyId: string, day: string, insight: Insight): void {
    this.db.prepare('INSERT INTO insights (baby_id, day, data) VALUES (?, ?, ?) ON CONFLICT(baby_id) DO UPDATE SET day = excluded.day, data = excluded.data')
      .run(babyId, day, this.vault.seal(`insight:${babyId}`, insight));
  }

  clearInsights(familyId: string): void {
    this.db.prepare('DELETE FROM insights WHERE baby_id IN (SELECT id FROM babies WHERE family_id = ?)').run(familyId);
  }

  /** Counts one AI request for the family today; false once the day's allowance is used. */
  takeAiCredit(familyId: string, day: string, perDay: number): boolean {
    return this.tx(() => {
      const r = this.db.prepare('SELECT count FROM ai_usage WHERE family_id = ? AND day = ?').get(familyId, day) as { count: number } | undefined;
      if ((r?.count ?? 0) >= perDay) return false;
      this.db.prepare('INSERT INTO ai_usage (family_id, day, count) VALUES (?, ?, 1) ON CONFLICT(family_id, day) DO UPDATE SET count = count + 1').run(familyId, day);
      return true;
    });
  }

  // ======================= songs =======================
  private songRow(r: { id: string; title: string; size: number; created_at: number }): Song {
    return { id: r.id, title: this.vault.open<string>(`song:${r.id}`, r.title), size: r.size, createdAt: r.created_at };
  }

  songs(familyId: string): Song[] {
    const rows = this.db.prepare('SELECT id, title, size, created_at FROM songs WHERE family_id = ? ORDER BY created_at DESC').all(familyId) as { id: string; title: string; size: number; created_at: number }[];
    return rows.map((r) => this.songRow(r));
  }

  song(familyId: string, id: string): Song | undefined {
    const r = this.db.prepare('SELECT id, title, size, created_at FROM songs WHERE family_id = ? AND id = ?').get(familyId, id) as { id: string; title: string; size: number; created_at: number } | undefined;
    return r ? this.songRow(r) : undefined;
  }

  songTotals(familyId: string): { count: number; bytes: number } {
    const r = this.db.prepare('SELECT COUNT(*) AS count, COALESCE(SUM(size), 0) AS bytes FROM songs WHERE family_id = ?').get(familyId) as { count: number; bytes: number };
    return { count: r.count, bytes: r.bytes };
  }

  addSong(familyId: string, s: Song): void {
    this.db.prepare('INSERT INTO songs (id, family_id, title, size, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(s.id, familyId, this.vault.seal(`song:${s.id}`, s.title), s.size, s.createdAt);
  }

  renameSong(familyId: string, id: string, title: string): boolean {
    return Number(this.db.prepare('UPDATE songs SET title = ? WHERE family_id = ? AND id = ?').run(this.vault.seal(`song:${id}`, title), familyId, id).changes) > 0;
  }

  deleteSong(familyId: string, id: string): boolean {
    return Number(this.db.prepare('DELETE FROM songs WHERE family_id = ? AND id = ?').run(familyId, id).changes) > 0;
  }

  /** The ids of a family's songs, to remove their files before the family goes. */
  songIds(familyId: string): string[] {
    return (this.db.prepare('SELECT id FROM songs WHERE family_id = ?').all(familyId) as { id: string }[]).map((r) => r.id);
  }

  // ======================= admin =======================
  /** Records a security event. `detail` is short plain text and never holds personal data. */
  log(event: string, accountId: string | null = null, detail: string | null = null): void {
    this.db.prepare('INSERT INTO audit (at, event, account_id, detail) VALUES (?, ?, ?, ?)').run(Date.now(), event, accountId, detail);
  }

  auditLog(o: { limit: number; before?: number; event?: string }): AuditRow[] {
    const rows = this.db.prepare(`
      SELECT l.id, l.at, l.event, l.detail, a.email FROM audit l LEFT JOIN accounts a ON a.id = l.account_id
      WHERE (? IS NULL OR l.id < ?) AND (? IS NULL OR l.event = ?) ORDER BY l.id DESC LIMIT ?`)
      .all(o.before ?? null, o.before ?? null, o.event ?? null, o.event ?? null, o.limit) as { id: number; at: number; event: string; detail: string | null; email: string | null }[];
    return rows.map((r) => ({ id: r.id, at: r.at, event: r.event, detail: r.detail, email: r.email }));
  }

  auditEvents(): string[] {
    return (this.db.prepare('SELECT DISTINCT event FROM audit ORDER BY event').all() as { event: string }[]).map((r) => r.event);
  }

  adminAccounts(q: string, limit: number): AdminAccount[] {
    const like = `%${q.replace(/[\\%_]/g, (c) => '\\' + c)}%`;
    const rows = this.db.prepare(`
      SELECT a.id, a.email, a.name, a.created_at, a.disabled, a.totp IS NOT NULL AS two_step, a.google_sub IS NOT NULL AS google,
             (SELECT COUNT(*) FROM devices d WHERE d.account_id = a.id AND d.expires_at > ?) AS devices,
             (SELECT MAX(last_seen) FROM devices d WHERE d.account_id = a.id) AS last_seen
      FROM accounts a WHERE a.email LIKE ? ESCAPE '\\' OR a.name LIKE ? ESCAPE '\\' ORDER BY a.created_at DESC LIMIT ?`)
      .all(Date.now(), like, like, limit) as { id: string; email: string; name: string; created_at: number; disabled: number; two_step: number; google: number; devices: number; last_seen: number | null }[];
    return rows.map((r) => ({ id: r.id, email: r.email, name: r.name, createdAt: r.created_at, disabled: r.disabled === 1, twoStep: r.two_step === 1, google: r.google === 1, devices: r.devices, lastSeen: r.last_seen }));
  }

  setAccountDisabled(id: string, disabled: boolean): boolean {
    return Number(this.db.prepare('UPDATE accounts SET disabled = ? WHERE id = ?').run(disabled ? 1 : 0, id).changes) > 0;
  }

  /** Every device, newest activity first. Names are left out: a device may be named after a child. */
  adminSessions(limit: number): AdminSession[] {
    const rows = this.db.prepare(`
      SELECT d.id, d.role, d.agent, d.created_at, d.last_seen, d.expires_at, d.approved, d.family_id, a.email
      FROM devices d LEFT JOIN accounts a ON a.id = d.account_id
      ORDER BY COALESCE(d.last_seen, d.created_at) DESC LIMIT ?`)
      .all(limit) as { id: string; role: Role; agent: string | null; created_at: number; last_seen: number | null; expires_at: number | null; approved: number; family_id: string; email: string | null }[];
    return rows.map((r) => ({ id: r.id, role: r.role, agent: r.agent, createdAt: r.created_at, lastSeen: r.last_seen, expiresAt: r.expires_at, approved: r.approved === 1, family: r.family_id.slice(0, 6), email: r.email }));
  }

  adminCounts(): AdminCounts {
    const n = (sql: string, ...a: number[]) => (this.db.prepare(sql).get(...a) as { n: number }).n;
    const day = Date.now() - 86_400_000;
    return {
      accounts: n('SELECT COUNT(*) AS n FROM accounts'),
      disabled: n('SELECT COUNT(*) AS n FROM accounts WHERE disabled = 1'),
      newThisWeek: n('SELECT COUNT(*) AS n FROM accounts WHERE created_at > ?', Date.now() - 7 * 86_400_000),
      families: n('SELECT COUNT(*) AS n FROM families'),
      parentDevices: n("SELECT COUNT(*) AS n FROM devices WHERE role = 'parent' AND approved = 1 AND expires_at > ?", Date.now()),
      babyScreens: n("SELECT COUNT(*) AS n FROM devices WHERE role = 'baby'"),
      guests: n("SELECT COUNT(*) AS n FROM devices WHERE role = 'guest' AND expires_at > ?", Date.now()),
      activeToday: n('SELECT COUNT(*) AS n FROM devices WHERE last_seen > ?', day),
      songs: n('SELECT COUNT(*) AS n FROM songs'),
      songBytes: n('SELECT COALESCE(SUM(size), 0) AS n FROM songs'),
    };
  }

  // AI usage and the budget
  addAiCall(c: { familyId: string | null; kind: string; model: string; input: number; output: number }): void {
    this.db.prepare('INSERT INTO ai_calls (at, family_id, kind, model, input_tokens, output_tokens) VALUES (?, ?, ?, ?, ?, ?)')
      .run(Date.now(), c.familyId, c.kind, c.model, c.input, c.output);
  }

  aiTotals(since: number): AiTotals {
    const r = this.db.prepare('SELECT COUNT(*) AS calls, COALESCE(SUM(input_tokens), 0) AS input, COALESCE(SUM(output_tokens), 0) AS output FROM ai_calls WHERE at >= ?').get(since) as unknown as AiTotals;
    return { calls: r.calls, input: r.input, output: r.output };
  }

  aiByDay(since: number): (AiTotals & { day: string })[] {
    return this.db.prepare(`
      SELECT strftime('%Y-%m-%d', at / 1000, 'unixepoch') AS day, COUNT(*) AS calls, SUM(input_tokens) AS input, SUM(output_tokens) AS output
      FROM ai_calls WHERE at >= ? GROUP BY day ORDER BY day`).all(since) as unknown as (AiTotals & { day: string })[];
  }

  aiByKind(since: number): (AiTotals & { kind: string })[] {
    return this.db.prepare(`
      SELECT kind, COUNT(*) AS calls, SUM(input_tokens) AS input, SUM(output_tokens) AS output
      FROM ai_calls WHERE at >= ? GROUP BY kind ORDER BY calls DESC`).all(since) as unknown as (AiTotals & { kind: string })[];
  }

  aiSettings(): AiSettings {
    const rows = this.db.prepare("SELECT key, value FROM admin_settings WHERE key LIKE 'ai.%'").all() as { key: string; value: string }[];
    const v = Object.fromEntries(rows.map((r) => [r.key, r.value]));
    return {
      enabled: v['ai.enabled'] !== '0',
      budgetUsd: Number(v['ai.budgetUsd'] ?? 0),
      inPerMillion: Number(v['ai.inPerMillion'] ?? DEFAULT_AI_PRICE.inPerMillion),
      outPerMillion: Number(v['ai.outPerMillion'] ?? DEFAULT_AI_PRICE.outPerMillion),
    };
  }

  saveAiSettings(s: AiSettings): void {
    const put = this.db.prepare('INSERT INTO admin_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
    this.tx(() => {
      put.run('ai.enabled', s.enabled ? '1' : '0');
      put.run('ai.budgetUsd', String(s.budgetUsd));
      put.run('ai.inPerMillion', String(s.inPerMillion));
      put.run('ai.outPerMillion', String(s.outPerMillion));
    });
  }

  // ======================= alerts to phones =======================
  savePushToken(deviceId: string, token: string, lang: 'en' | 'fa'): void {
    const hash = crypto.createHash('sha256').update(token).digest('base64url');
    this.tx(() => {
      // One phone, one owner: whoever used this phone before stops getting alerts on it.
      this.db.prepare('DELETE FROM push_tokens WHERE token_hash = ? OR device_id = ?').run(hash, deviceId);
      this.db.prepare('INSERT INTO push_tokens (device_id, token_hash, token, lang) VALUES (?, ?, ?, ?)')
        .run(deviceId, hash, this.vault.seal(`push:${deviceId}`, token), lang);
    });
  }

  removePushToken(deviceId: string): void {
    this.db.prepare('DELETE FROM push_tokens WHERE device_id = ?').run(deviceId);
  }

  /** The family's parent phones that are approved and still signed in. */
  pushTargets(familyId: string): { deviceId: string; token: string; lang: 'en' | 'fa' }[] {
    const rows = this.db.prepare(`SELECT p.device_id, p.token, p.lang FROM push_tokens p JOIN devices d ON d.id = p.device_id
      WHERE d.family_id = ? AND d.role = 'parent' AND d.approved = 1 AND (d.expires_at IS NULL OR d.expires_at > ?)`)
      .all(familyId, Date.now()) as { device_id: string; token: string; lang: 'en' | 'fa' }[];
    return rows.map((r) => ({ deviceId: r.device_id, token: this.vault.open<string>(`push:${r.device_id}`, r.token), lang: r.lang }));
  }

  setListening(deviceId: string, on: boolean): void {
    if (on) this.db.prepare('INSERT INTO listening (device_id) VALUES (?) ON CONFLICT(device_id) DO NOTHING').run(deviceId);
    else this.db.prepare('DELETE FROM listening WHERE device_id = ?').run(deviceId);
  }

  listeningDevices(): { id: string; familyId: string; told: boolean }[] {
    const rows = this.db.prepare('SELECT l.device_id, l.told, d.family_id FROM listening l JOIN devices d ON d.id = l.device_id')
      .all() as { device_id: string; told: number; family_id: string }[];
    return rows.map((r) => ({ id: r.device_id, familyId: r.family_id, told: r.told === 1 }));
  }

  setLostTold(deviceId: string, told: boolean): void {
    this.db.prepare('UPDATE listening SET told = ? WHERE device_id = ?').run(told ? 1 : 0, deviceId);
  }

  // ======================= housekeeping =======================
  purgeExpired(): void {
    const now = Date.now();
    this.db.prepare('DELETE FROM invites WHERE claimed_by IS NULL AND expires_at < ?').run(now - 60_000);
    // Devices that joined but were never approved within a day are removed.
    this.db.prepare('DELETE FROM devices WHERE approved = 0 AND created_at < ?').run(now - 86_400_000);
    // Guest links that ended, and parent sign-ins that ended more than six months ago.
    this.db.prepare("DELETE FROM devices WHERE role = 'guest' AND expires_at < ?").run(now);
    this.db.prepare("DELETE FROM devices WHERE role = 'parent' AND expires_at < ?").run(now - 180 * 86_400_000);
    this.db.prepare('DELETE FROM ai_usage WHERE day < ?').run(new Date(now - 7 * 86_400_000).toISOString().slice(0, 10));
    this.db.prepare('DELETE FROM audit WHERE at < ?').run(now - 90 * 86_400_000);
    this.db.prepare('DELETE FROM ai_calls WHERE at < ?').run(now - 400 * 86_400_000);
  }

  close(): void { this.db.close(); }
}
