// Real-time hub: authenticated WebSockets, presence, and relaying of
// signaling messages between devices of the same family only.
import type { IncomingMessage, Server } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocketServer, type WebSocket } from 'ws';
import type { ServerMessage } from '../shared/protocol.js';
import type { Config } from './config.js';
import type { Store } from './db.js';
import { ClientMessage } from './schemas.js';
import { RateLimiter, hashToken, isSameOrigin, readDeviceToken } from './security.js';

interface Conn { ws: WebSocket; deviceId: string; familyId: string; alive: boolean }

const isApproved = (store: Store, id: string) => store.device(id)?.approved === 1;

export class Hub {
  private wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });
  private conns = new Set<Conn>();
  private msgLimit = new RateLimiter(60, 1000); // per device: 60 messages per second
  private heartbeat: NodeJS.Timeout;

  constructor(private store: Store, private cfg: Config) {
    this.heartbeat = setInterval(() => {
      for (const c of this.conns) {
        if (!c.alive) { c.ws.terminate(); continue; }
        c.alive = false;
        c.ws.ping();
      }
    }, 20_000);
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
    if (!isSameOrigin(req, this.cfg)) return reject(403, 'Forbidden');
    const token = readDeviceToken(req, this.cfg);
    const device = token ? this.store.deviceByToken(hashToken(token)) : undefined;
    if (!device) return reject(401, 'Unauthorized');

    this.wss.handleUpgrade(req, socket, head, (ws) => {
      const conn: Conn = { ws, deviceId: device.id, familyId: device.family_id, alive: true };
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
    // Relay only inside the sender's family. The payload is end-to-end signed;
    // the server cannot forge or alter it without detection.
    for (const c of this.conns) {
      if (c.deviceId === to && c.familyId === conn.familyId) this.send(c.ws, { t: 'signal', from: conn.deviceId, data });
    }
  }

  private send(ws: WebSocket, msg: ServerMessage): void {
    if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
  }

  online(familyId: string): string[] {
    return [...new Set([...this.conns].filter((c) => c.familyId === familyId).map((c) => c.deviceId))];
  }

  private broadcastPresence(familyId: string): void {
    this.notifyFamily(familyId, { t: 'presence', online: this.online(familyId) });
  }

  notifyFamily(familyId: string, msg: ServerMessage): void {
    for (const c of this.conns) if (c.familyId === familyId) this.send(c.ws, msg);
  }

  notifyDevice(deviceId: string, msg: ServerMessage): void {
    for (const c of this.conns) if (c.deviceId === deviceId) this.send(c.ws, msg);
  }

  /** Closes every connection of a removed device (close code 4001 tells it it was removed). */
  disconnectDevice(deviceId: string): void {
    for (const c of this.conns) if (c.deviceId === deviceId) c.ws.close(4001, 'removed');
  }

  disconnectFamily(familyId: string): void {
    for (const c of this.conns) if (c.familyId === familyId) c.ws.close(4001, 'removed');
  }

  close(): void {
    clearInterval(this.heartbeat);
    for (const c of this.conns) c.ws.terminate();
    this.wss.close();
  }
}
