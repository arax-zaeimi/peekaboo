import type { MeResponse } from '../../shared/protocol.js';
import { api, ApiError } from './api.js';
import type { Peer } from './call.js';
import { resolveTrust, type FamilyDevice, type Identity } from './identity.js';
import { Signaling } from './signaling.js';

/** Everything a signed-in device needs: who it is, its family, presence and the relay. */
export class Session {
  devices: FamilyDevice[] = [];
  online = new Set<string>();
  readonly sig = new Signaling();
  private listeners = new Set<() => void>();
  private iceCache: { at: number; cfg: RTCConfiguration } | null = null;
  onRemoved: () => void = () => {};

  private constructor(public identity: Identity, public me: MeResponse) {
    this.sig.on((m) => {
      if (m.t === 'presence') { this.online = new Set(m.online); this.emit(); }
      else if (m.t === 'devices-changed' || m.t === 'invite-claimed') void this.refresh();
      else if (m.t === 'connection') { if (m.up) void this.refresh(); this.emit(); }
      else if (m.t === 'removed') this.onRemoved();
    });
  }

  static async create(identity: Identity, me: MeResponse): Promise<Session> {
    const s = new Session(identity, me);
    s.devices = await resolveTrust(me, identity);
    s.sig.connect();
    return s;
  }

  get familyId(): string { return this.me.device.familyId; }

  async refresh(): Promise<void> {
    try {
      this.me = await api.me();
      this.devices = await resolveTrust(this.me, this.identity);
      this.emit();
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) this.onRemoved();
    }
  }

  device(id: string): FamilyDevice | undefined { return this.devices.find((d) => d.id === id); }

  trustedPeer(id: string): Peer | undefined {
    const d = this.devices.find((x) => x.id === id && x.trusted);
    return d ? { id: d.id, pub: d.pub, role: d.role } : undefined;
  }

  async ice(): Promise<RTCConfiguration> {
    if (this.iceCache && Date.now() - this.iceCache.at < 30 * 60_000) return this.iceCache.cfg;
    const r = await api.ice();
    const cfg: RTCConfiguration = { iceServers: r.iceServers };
    this.iceCache = { at: Date.now(), cfg };
    return cfg;
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(): void { for (const fn of [...this.listeners]) fn(); }

  close(): void { this.sig.close(); this.listeners.clear(); }
}
