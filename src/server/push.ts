// Alerts to parents' phones when the app is closed, through Firebase Cloud Messaging (FCM).
// Google carries these messages, so they never say what happened, who it is about or which
// device sent it: only "open Peekaboo". Everything else stays inside the family's own devices.
import crypto from 'node:crypto';
import type { Config, FcmAccount } from './config.js';
import type { Store } from './db.js';
import type { Hub } from './hub.js';

export type PushLang = 'en' | 'fa';

const TEXT: Record<PushLang, { title: string; body: string }> = {
  en: { title: 'Peekaboo', body: 'Please check your baby screen. Tap to open Peekaboo.' },
  fa: { title: 'پیکابو', body: 'لطفاً صفحهٔ کودک را بررسی کنید. برای باز کردن پیکابو بزنید.' },
};

/** A listening baby screen that is gone this long is reported to the parents. */
export const LOST_MS = 90_000;
const TIMEOUT_MS = 10_000;

const b64 = (v: string | object) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url');

/** Sends messages to phones through FCM's HTTP v1 API. */
export class Fcm {
  private access: { token: string; until: number } | null = null;

  constructor(private account: FcmAccount) {}

  private async accessToken(): Promise<string> {
    if (this.access && Date.now() < this.access.until) return this.access.token;
    const now = Math.floor(Date.now() / 1000);
    const unsigned = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({
      iss: this.account.clientEmail, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud: this.account.authUrl, iat: now, exp: now + 3600,
    })}`;
    const assertion = `${unsigned}.${crypto.sign('sha256', Buffer.from(unsigned), this.account.privateKey).toString('base64url')}`;
    const r = await fetch(this.account.authUrl, {
      method: 'POST',
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!r.ok) throw new Error(`sign-in answered ${r.status}`);
    const d = await r.json() as { access_token: string; expires_in: number };
    this.access = { token: d.access_token, until: Date.now() + (d.expires_in - 300) * 1000 };
    return d.access_token;
  }

  /** 'gone': this phone no longer has the app, so its token can be forgotten. */
  async send(token: string, lang: PushLang): Promise<'sent' | 'gone'> {
    for (let attempt = 0; ; attempt++) {
      const r = await fetch(`${this.account.sendUrl}/v1/projects/${this.account.projectId}/messages:send`, {
        method: 'POST',
        headers: { authorization: `Bearer ${await this.accessToken()}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          message: {
            token,
            notification: TEXT[lang],
            // An alert that could not be delivered for ten minutes is no longer true: let it go.
            android: { priority: 'HIGH', ttl: '600s', notification: { channel_id: 'alerts', tag: 'baby-alert', notification_priority: 'PRIORITY_MAX' } },
          },
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (r.ok) return 'sent';
      if (r.status === 404) return 'gone';
      if (r.status === 401) this.access = null;
      if (attempt || (r.status !== 401 && r.status < 500)) throw new Error(`send answered ${r.status}`);
    }
  }
}

/** Who gets an alert, and noticing when a listening baby screen disappears. */
export class Push {
  private fcm: Fcm | null;
  /** Listening baby screens that are not connected, and since when. */
  private missing = new Map<string, number>();

  constructor(private store: Store, private hub: Hub, cfg: Config) {
    this.fcm = cfg.fcm ? new Fcm(cfg.fcm) : null;
  }

  get available(): boolean { return this.fcm !== null; }

  /** Alerts every signed-in parent phone of the family. Returns how many phones it went out to. */
  async alertParents(familyId: string): Promise<number> {
    const fcm = this.fcm;
    if (!fcm) return 0;
    const results = await Promise.all(this.store.pushTargets(familyId).map(async (t) => {
      try {
        if (await fcm.send(t.token, t.lang) === 'sent') return true;
        this.store.removePushToken(t.deviceId);
      } catch (e) {
        console.error('Could not send an alert:', (e as Error).message);
      }
      return false;
    }));
    return results.filter(Boolean).length;
  }

  /** Runs every few seconds: tells parents once when a listening baby screen went away without being turned off. */
  async sweep(now = Date.now()): Promise<void> {
    if (!this.fcm) return;
    const listening = this.store.listeningDevices();
    const ids = new Set(listening.map((d) => d.id));
    for (const id of this.missing.keys()) if (!ids.has(id)) this.missing.delete(id);
    for (const d of listening) {
      if (this.hub.isOnline(d.id)) {
        this.missing.delete(d.id);
        if (d.told) this.store.setLostTold(d.id, false);
        continue;
      }
      const since = this.missing.get(d.id) ?? now;
      this.missing.set(d.id, since);
      if (d.told || now - since < LOST_MS) continue;
      this.store.setLostTold(d.id, true);
      await this.alertParents(d.familyId);
    }
  }
}
