// When a watching parent should be alerted, from the baby screen's status messages. The same rules run in the
// web app and the phone app; each shows the alert in its own way.
import type { BabyStatus, Mode } from '../../shared/protocol.js';

export type AlertKind = 'security' | 'noSignal' | 'loud' | 'move' | 'camera' | 'time';

export interface Thresholds { sound: number; motion: number }

/** How long without a status message before the signal counts as lost. */
const SILENT_MS = 8000;
/** Statuses come about once a second: a level must hold for this many in a row. */
const HOLD = 3;
/** After an alert for sound or movement, the same one stays quiet this long. */
const COOLDOWN_MS = 60_000;

/** Decides when a sound level has been loud for long enough to alert, and not again straight away. */
export class LoudWatcher {
  private loudFor = 0;
  private quietUntil = 0;

  /** Feed the level about once a second. True when it is time to alert. */
  hear(level: number, limit: number, now = Date.now()): boolean {
    this.loudFor = level >= limit ? this.loudFor + 1 : 0;
    if (this.loudFor < HOLD || now <= this.quietUntil) return false;
    this.quietUntil = now + COOLDOWN_MS;
    return true;
  }

  /** The last alert did not get through: the next loud moment may alert again. */
  again(): void { this.quietUntil = 0; }
}

export class AlertWatcher {
  private loud = new LoudWatcher();
  private moveFor = 0;
  private lastMode: Mode | null = null;
  private cameraLost = false;
  private moveQuietUntil = 0;
  private lastStatusAt = 0;

  /** Feed each status message. Returns the alerts it caused; `quiet` ones go in the log without a beep. */
  status(x: BabyStatus, th: Thresholds, now = Date.now()): { kind: AlertKind; quiet?: boolean }[] {
    const out: { kind: AlertKind; quiet?: boolean }[] = [];
    this.lastStatusAt = now;
    this.moveFor = x.mode === 'sleep' && x.motion >= th.motion ? this.moveFor + 1 : 0;
    if (this.loud.hear(x.sound, th.sound, now)) out.push({ kind: 'loud' });
    if (this.moveFor >= HOLD && now > this.moveQuietUntil) { this.moveQuietUntil = now + COOLDOWN_MS; out.push({ kind: 'move' }); }
    if (!x.camera && !this.cameraLost) out.push({ kind: 'camera' });
    this.cameraLost = !x.camera;
    if (this.lastMode === 'play' && x.mode === 'rest') out.push({ kind: 'time', quiet: true });
    this.lastMode = x.mode;
    return out;
  }

  /** Call every couple of seconds. True once when the status messages stopped coming. */
  silent(now = Date.now()): boolean {
    if (!this.lastStatusAt || now - this.lastStatusAt <= SILENT_MS) return false;
    this.lastStatusAt = 0;
    return true;
  }
}
