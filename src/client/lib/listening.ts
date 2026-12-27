// "Listen for crying": a baby screen that alerts the parents' phones even when nobody is watching.
// The sound level is measured on the baby screen itself; no sound is recorded or sent, only "alert".
// The same rules run on the web baby screen and the phone app's.
import { LoudWatcher } from './alerts.js';
import { api } from './api.js';
import { platform } from './platform.js';

/** Without a sound level for this long, listening is broken and the parents are told. */
const DEAF_MS = 30_000;
/** How often to try again to tell the server that listening is on or off. */
const RETRY_MS = 15_000;

export class Listening {
  on = false;
  /** The level, 0 to 100, that counts as loud. */
  limit = 60;
  /** The microphone gives nothing right now, so crying can't be heard. */
  deaf = false;
  private loud = new LoudWatcher();
  private heardAt = 0;
  private told: boolean | null = null;
  private telling = false;
  private tellAt = 0;
  private stopped = false;

  async load(): Promise<void> {
    const kv = platform().kv;
    this.limit = (await kv.get<number>('listenLimit')) ?? this.limit;
    this.on = (await kv.get<boolean>('listen')) ?? false;
  }

  set(on: boolean): void {
    this.on = on;
    this.deaf = false;
    this.heardAt = 0;
    this.tellAt = 0;
    void platform().kv.set('listen', on);
  }

  setLimit(limit: number): void {
    this.limit = limit;
    void platform().kv.set('listenLimit', limit);
  }

  /**
   * Call once a second with the loudest level since the last call. `null`: the microphone gives
   * nothing. `undefined`: it is changing hands (a call is starting), which is fine for a moment.
   */
  tick(level: number | null | undefined, now = Date.now()): void {
    if (this.stopped) return;
    this.tell(now);
    if (!this.on) return;
    this.heardAt ||= now;
    if (typeof level === 'number') {
      this.heardAt = now;
      this.deaf = false;
      if (this.loud.hear(level, this.limit, now)) this.alert();
    } else if (!this.deaf && now - this.heardAt > DEAF_MS) {
      this.deaf = true;
      this.alert();
    }
  }

  /** The baby screen was turned off on purpose: parents must not get a "disappeared" alert. */
  stop(): void {
    if (this.stopped) return;
    this.stopped = true;
    if (this.told !== false || this.telling) void api.pushListening(false).catch(() => {});
  }

  private alert(): void {
    // Not delivered: the next loud moment tries again at once.
    api.pushAlert().catch(() => { this.loud.again(); });
  }

  private tell(now: number): void {
    if (this.told === this.on || this.telling || now < this.tellAt) return;
    const on = this.on;
    this.telling = true;
    this.tellAt = now + RETRY_MS;
    api.pushListening(on).then(() => { this.told = on; }).catch(() => {}).finally(() => {
      this.telling = false;
      if (this.on !== on) this.tellAt = 0;
    });
  }
}
