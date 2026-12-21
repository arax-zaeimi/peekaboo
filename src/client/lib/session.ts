import type { MeResponse, RosterEntry } from '../../shared/protocol.js';
import { api, ApiError } from './api.js';
import type { Peer } from './call.js';
import { guestTrust, resolveTrust, type FamilyDevice, type Identity } from './identity.js';
import { Signaling } from './signaling.js';

/** Everything a signed-in device needs: who it is, its family, presence and the relay. */
export class Session {
  devices: FamilyDevice[] = [];
  online = new Set<string>();
  readonly sig = new Signaling();
  private listeners = new Set<() => void>();
  private iceCache: { at: number; cfg: RTCConfiguration } | null = null;
  onRemoved: () => void = () => {};
  /** The sign-in ended (expired or signed out elsewhere). The keys stay, so signing in again reconnects this device. */
  onSignedOut: () => void = () => {};
  private careListeners = new Set<(babyId: string | null) => void>();
  private songListeners = new Set<() => void>();
  private signInListeners = new Set<(deviceId: string) => void>();

  private constructor(public identity: Identity, public me: MeResponse, private guestRoster?: RosterEntry[]) {
    this.sig.on((m) => {
      if (m.t === 'presence') { this.online = new Set(m.online); this.emit(); }
      else if (m.t === 'devices-changed' || m.t === 'invite-claimed') void this.refresh();
      else if (m.t === 'connection') { if (m.up) void this.refresh(); this.emit(); }
      else if (m.t === 'removed') this.onRemoved();
      else if (m.t === 'signed-out') this.onSignedOut();
      else if (m.t === 'care-changed') for (const fn of [...this.careListeners]) fn(m.babyId);
      else if (m.t === 'songs-changed') for (const fn of [...this.songListeners]) fn();
      else if (m.t === 'new-sign-in') { void this.refresh(); for (const fn of [...this.signInListeners]) fn(m.deviceId); }
    });
  }

  /** `guestRoster`: for a guest, the devices its link proved (a guest keeps nothing on the device). */
  static async create(identity: Identity, me: MeResponse, guestRoster?: RosterEntry[]): Promise<Session> {
    const s = new Session(identity, me, guestRoster);
    s.devices = await s.trust();
    s.sig.connect();
    return s;
  }

  get familyId(): string { return this.me.device.familyId; }

  async refresh(): Promise<void> {
    try {
      this.me = await api.me();
      this.devices = await this.trust();
      this.emit();
    } catch (e) {
      // A 401 here means the sign-in ended; the socket tells removal (4001) apart.
      if (e instanceof ApiError && e.status === 401) { if (this.role === 'parent') this.onSignedOut(); else this.onRemoved(); }
    }
  }

  private trust(): Promise<FamilyDevice[]> {
    return this.guestRoster ? Promise.resolve(guestTrust(this.me, this.guestRoster)) : resolveTrust(this.me, this.identity);
  }

  device(id: string): FamilyDevice | undefined { return this.devices.find((d) => d.id === id); }

  trustedPeer(id: string): Peer | undefined {
    const d = this.devices.find((x) => x.id === id && x.trusted);
    return d ? { id: d.id, pub: d.pub, role: d.role, ...(d.role === 'guest' ? { until: d.expiresAt ?? 0, allow: d.allow ?? [] } : {}) } : undefined;
  }

  async ice(): Promise<RTCConfiguration> {
    if (this.iceCache && Date.now() - this.iceCache.at < 30 * 60_000) return this.iceCache.cfg;
    const r = await api.ice();
    const cfg: RTCConfiguration = { iceServers: r.iceServers };
    this.iceCache = { at: Date.now(), cfg };
    return cfg;
  }

  get role() { return this.me.device.role; }

  /** Calls `fn` when another family device changes the baby records. */
  onCare(fn: (babyId: string | null) => void): () => void {
    this.careListeners.add(fn);
    return () => this.careListeners.delete(fn);
  }

  /** Calls `fn` when a parent adds, renames or removes a song. */
  onSongs(fn: () => void): () => void {
    this.songListeners.add(fn);
    return () => this.songListeners.delete(fn);
  }

  onNewSignIn(fn: (deviceId: string) => void): () => void {
    this.signInListeners.add(fn);
    return () => this.signInListeners.delete(fn);
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(): void { for (const fn of [...this.listeners]) fn(); }

  close(): void { this.sig.close(); this.listeners.clear(); this.careListeners.clear(); this.signInListeners.clear(); }
}
