// Who may run this server, and what its AI costs. Used by the admin page (routes-admin.ts) and by the
// AI routes, which pause when the month's budget is used up.
import type { AiSettings, AiTotals } from '../shared/protocol.js';
import type { AccountRow, Store } from './db.js';
import type { Config } from './config.js';

/**
 * An admin is a listed email whose account is also protected by two-step sign-in or Google. Without
 * that, whoever signed up with that address first (before its owner) could open the admin page.
 */
export function isAdmin(cfg: Config, a: AccountRow | undefined): boolean {
  return !!a && a.disabled === 0 && cfg.adminEmails.includes(a.email.toLowerCase()) && (!!a.totp || !!a.google_sub);
}

/** Listed, but missing the protection above: the admin page tells this person what to turn on. */
export function isAdminEmail(cfg: Config, a: AccountRow | undefined): boolean {
  return !!a && cfg.adminEmails.includes(a.email.toLowerCase());
}

export const monthStart = (now = Date.now()): number => {
  const d = new Date(now);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
};

/** An estimate in US dollars from token counts and the prices the operator entered. */
export const costOf = (t: AiTotals, s: AiSettings): number => (t.input * s.inPerMillion + t.output * s.outPerMillion) / 1_000_000;

export interface AiStatus { paused: boolean; why: 'off' | 'budget' | null; spentUsd: number; settings: AiSettings }

export function aiStatus(store: Store, now = Date.now()): AiStatus {
  const settings = store.aiSettings();
  const spentUsd = costOf(store.aiTotals(monthStart(now)), settings);
  if (!settings.enabled) return { paused: true, why: 'off', spentUsd, settings };
  if (settings.budgetUsd > 0 && spentUsd >= settings.budgetUsd) return { paused: true, why: 'budget', spentUsd, settings };
  return { paused: false, why: null, spentUsd, settings };
}
