// Real-time hub: authenticated WebSockets, presence, and relaying of
// signaling messages between devices of the same family only.
import type { IncomingMessage, Server } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocketServer, type WebSocket } from 'ws';
import type { ServerMessage } from '../shared/protocol.js';
import type { Config } from './config.js';
import type { Store } from './db.js';
import { ClientMessage } from './schemas.js';
import { RateLimiter, hashToken, isApp, isSameOrigin, readDeviceToken } from './security.js';

interface Conn { ws: WebSocket; deviceId: string; familyId: string; role: string; tokenHash: string; alive: boolean }

const isApproved = (store: Store, id: string) => store.device(id)?.approved === 1;

export class Hub {
  private wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });
  private conns = new Set<Conn>();
  private msgLimit = new RateLimiter(60, 1000); // per device: 60 messages per second
  private heartbeat: NodeJS.Timeout;
  private expiry: NodeJS.Timeout;

  constructor(private store: Store, private cfg: Config) {
    this.heartbeat = setInterval(() => {
      for (const c of this.conns) {
        if (!c.alive) { c.ws.terminate(); continue; }
        c.alive = false;
        c.ws.ping();
      }
    }, 20_000);
    // Sign-ins and guest links end on time even while connected.
    this.expiry = setInterval(() => this.sweep(), 15_000);
  }

  /** Closes connections whose access ended: a guest link ran out, or a parent was signed out. */
  sweep(): void {
    for (const c of [...this.conns]) {
      if (this.store.deviceByToken(c.tokenHash)) continue;
      const still = this.store.device(c.deviceId);
      c.ws.close(still?.role === 'parent' ? 4002 : 4001, still?.role === 'parent' ? 'signed-out' : 'removed');
    }
  }

  attach(server: Server): void {
    server.on('upgrade', (req, socket, head) => this.upgrade(req, socket, head));
  }

  private upgrade(req: IncomingMessage, socket: Duplex, head: Buffer): void {
    const reject = (code: number, text: string) => {
      socket.write(`HTTP/1.1 ${code} ${text}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
      socket.destroy();
    };
    if (new URL(req.url ?? '/', 'http://x').pathname !== '/ws') return reject(404, 'Not Found');
    if (!isApp(req) && !isSameOrigin(req, this.cfg)) return reject(403, 'Forbidden');
    const token = readDeviceToken(req, this.cfg);
    const tokenHash = token ? hashToken(token) : '';
    const device = token ? this.store.deviceByToken(tokenHash) : undefined;
    if (!device) return reject(401, 'Unauthorized');

    this.wss.handleUpgrade(req, socket, head, (ws) => {
      const conn: Conn = { ws, deviceId: device.id, familyId: device.family_id, role: device.role, tokenHash, alive: true };
      this.conns.add(conn);
      this.store.touch(device.id);
      ws.on('pong', () => { conn.alive = true; });
      ws.on('message', (raw, isBinary) => this.onMessage(conn, raw.toString(), isBinary));
      ws.on('close', () => {
        this.conns.delete(conn);
        this.store.touch(conn.deviceId);
        this.broadcastPresence(conn.familyId);
      });
      this.send(ws, { t: 'hello', you: device.id, familyId: device.family_id });
      this.broadcastPresence(device.family_id);
    });
  }

  private onMessage(conn: Conn, raw: string, isBinary: boolean): void {
    if (isBinary || !this.msgLimit.take(conn.deviceId)) return;
    let parsed: unknown;
    try { parsed = JSON.parse(raw); } catch { return; }
    const msg = ClientMessage.safeParse(parsed);
    if (!msg.success) return;
    const { to, data } = msg.data;
    // Devices waiting for a parent's approval can neither send nor receive signals.
    if (!isApproved(this.store, conn.deviceId) || !isApproved(this.store, to)) return;
    // A guest talks only to the baby screens it was given, and only those baby screens talk to it.
    if (conn.role === 'guest' && !this.guestMay(conn.deviceId, to)) return;
    if (this.store.device(to)?.role === 'guest' && !this.guestMay(to, conn.deviceId)) return;
    // Relay only inside the sender's family. The payload is end-to-end signed;
    // the server cannot forge or alter it without detection.
    for (const c of this.conns) {
      if (c.deviceId === to && c.familyId === conn.familyId) this.send(c.ws, { t: 'signal', from: conn.deviceId, data });
    }
  }

  private guestMay(guestId: string, other: string): boolean {
    const share = this.store.shareByDevice(guestId);
    if (!share || share.expires_at <= Date.now()) return false;
    return (JSON.parse(share.baby_ids) as string[]).includes(other);
  }

  private send(ws: WebSocket, msg: ServerMessage): void {
    if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
  }

  /** Devices connected right now, in all families. */
  onlineCount(): number {
    return new Set([...this.conns].map((c) => c.deviceId)).size;
  }

  online(familyId: string): string[] {
    return [...new Set([...this.conns].filter((c) => c.familyId === familyId).map((c) => c.deviceId))];
  }

  isOnline(deviceId: string): boolean {
    return [...this.conns].some((c) => c.deviceId === deviceId);
  }

  private broadcastPresence(familyId: string): void {
    this.notifyFamily(familyId, { t: 'presence', online: this.online(familyId) });
  }

  /** Tells the family's devices something changed. Guests hear only about presence and device changes. */
  notifyFamily(familyId: string, msg: ServerMessage): void {
    const guestOk = msg.t === 'presence' || msg.t === 'devices-changed';
    for (const c of this.conns) if (c.familyId === familyId && (c.role !== 'guest' || guestOk)) this.send(c.ws, msg);
  }

  notifyDevice(deviceId: string, msg: ServerMessage): void {
    for (const c of this.conns) if (c.deviceId === deviceId) this.send(c.ws, msg);
  }

  /**
   * Closes every connection of a device. 4001 tells it it was removed (it wipes its keys);
   * 4002 tells a parent it was signed out (it keeps its key, so signing in again restores it).
   */
  disconnectDevice(deviceId: string): void {
    const still = this.store.device(deviceId);
    const signedOut = still?.role === 'parent';
    for (const c of this.conns) if (c.deviceId === deviceId) c.ws.close(signedOut ? 4002 : 4001, signedOut ? 'signed-out' : 'removed');
  }

  disconnectFamily(familyId: string): void {
    for (const c of this.conns) if (c.familyId === familyId) c.ws.close(4001, 'removed');
  }

  close(): void {
    clearInterval(this.heartbeat);
    clearInterval(this.expiry);
    for (const c of this.conns) c.ws.terminate();
    this.wss.close();
  }
}
