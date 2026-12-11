import type { ServerMessage, SignalData } from '../../shared/protocol.js';
import { api, ApiError } from './api.js';

/** removed: this device left the family (keys are wiped). signed-out: the sign-in ended (keys stay, to sign in again). */
export type LocalMessage = ServerMessage | { t: 'removed' } | { t: 'signed-out' } | { t: 'connection'; up: boolean };
type Handler = (m: LocalMessage) => void;

/** WebSocket to the relay, with automatic reconnect. */
export class Signaling {
  private ws: WebSocket | null = null;
  private handlers = new Set<Handler>();
  private stopped = false;
  private backoff = 1000;
  private failures = 0;
  private retryTimer = 0;
  up = false;

  constructor() {
    // Phones suspend background pages; reconnect at once when the page is back in front.
    const wake = () => { if (document.visibilityState === 'visible') this.wake(); };
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('pageshow', wake);
    window.addEventListener('online', () => this.wake());
  }

  /** Reconnects now instead of waiting for the next retry. */
  wake(): void {
    if (this.stopped || (this.ws && this.ws.readyState <= WebSocket.OPEN)) return;
    clearTimeout(this.retryTimer);
    this.backoff = 1000;
    this.connect();
  }

  connect(): void {
    if (this.stopped) return;
    const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
    this.ws = ws;
    ws.onopen = () => {
      this.backoff = 1000;
      this.failures = 0;
      this.up = true;
      this.emit({ t: 'connection', up: true });
    };
    ws.onmessage = (e) => {
      try { this.emit(JSON.parse(String(e.data)) as ServerMessage); } catch { /* ignore */ }
    };
    ws.onclose = (e) => {
      if (this.ws !== ws) return;
      const wasUp = this.up;
      this.up = false;
      if (wasUp) this.emit({ t: 'connection', up: false });
      if (e.code === 4001) return this.removed();
      if (e.code === 4002) return this.end({ t: 'signed-out' });
      if (this.stopped) return;
      // After a few failed attempts, check whether this device was removed while offline.
      if (++this.failures === 3) {
        api.me().catch((err) => { if (err instanceof ApiError && err.status === 401) this.end({ t: 'signed-out' }); });
      }
      this.retryTimer = window.setTimeout(() => this.connect(), this.backoff);
      this.backoff = Math.min(15_000, this.backoff * 2);
    };
  }

  private removed(): void { this.end({ t: 'removed' }); }

  private end(m: LocalMessage): void {
    this.stopped = true;
    this.emit(m);
  }

  private emit(m: LocalMessage): void {
    for (const h of [...this.handlers]) h(m);
  }

  on(h: Handler): () => void {
    this.handlers.add(h);
    return () => this.handlers.delete(h);
  }

  send(to: string, data: SignalData): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ t: 'signal', to, data }));
  }

  close(): void {
    this.stopped = true;
    clearTimeout(this.retryTimer);
    this.ws?.close();
  }
}
