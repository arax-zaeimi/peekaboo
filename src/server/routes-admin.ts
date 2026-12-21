// The admin page's API, for the person who runs this server (ADMIN_EMAILS). It shows accounts, devices,
// a short security log and AI spending. It never reads baby or pet records, songs or photos: those stay
// encrypted for the operator too, and nothing here returns a family's names or a device's name.
import { aiStatus, costOf, isAdminEmail, isAdmin, monthStart } from './admin.js';
import type { AccountRow } from './db.js';
import { HttpError, parse, DAY_MS, type Ctx, type Deps, type Routes } from './http.js';
import * as S from './schemas.js';
import { hashToken, newToken } from './security.js';

export function adminRoutes(d: Deps): Routes {
  const { store, hub, cfg, tickets } = d;

  const me = (ctx: Ctx): AccountRow | undefined => (ctx.device!.account_id ? store.account(ctx.device!.account_id) : undefined);

  const signOutAccount = (accountId: string) => {
    for (const id of store.accountDevices(accountId)) {
      if (store.device(id)?.role !== 'parent') continue;
      store.signOutDevice(id, hashToken(newToken()));
      hub.disconnectDevice(id);
    }
    tickets.revokeAccount(accountId);
  };

  const accountOf = (id: string): AccountRow => {
    const a = store.account(id);
    if (!a) throw new HttpError(404, 'That account does not exist.');
    return a;
  };

  return {
    // Any parent may ask, so the page can say what is missing for someone who is listed.
    'GET /api/admin/me': {
      auth: 'parent',
      handler(ctx) {
        const a = me(ctx);
        return { admin: isAdmin(cfg, a), listed: isAdminEmail(cfg, a), needsProtection: isAdminEmail(cfg, a) && !isAdmin(cfg, a) && a?.disabled === 0 };
      },
    },

    'GET /api/admin/overview': {
      auth: 'admin',
      handler() {
        const ai = aiStatus(store);
        const month = store.aiTotals(monthStart());
        return {
          counts: store.adminCounts(),
          online: hub.onlineCount(),
          ai: { paused: ai.paused, why: ai.why, calls: month.calls, spentUsd: costOf(month, ai.settings), budgetUsd: ai.settings.budgetUsd, configured: d.ai.available },
        };
      },
    },

    'GET /api/admin/accounts': {
      auth: 'admin',
      handler: (ctx) => ({ accounts: store.adminAccounts((ctx.query.get('q') ?? '').slice(0, 80), 200), you: ctx.device!.account_id }),
    },

    'POST /api/admin/accounts/block': {
      auth: 'admin',
      handler(ctx) {
        const b = parse(S.AdminBlock, ctx.body);
        const a = accountOf(b.id);
        if (a.id === ctx.device!.account_id) throw new HttpError(409, 'You cannot turn off your own account.');
        if (b.blocked && isAdminEmail(cfg, a)) throw new HttpError(409, 'An admin account cannot be turned off here.');
        store.setAccountDisabled(a.id, b.blocked);
        if (b.blocked) signOutAccount(a.id);
        store.log(b.blocked ? 'account-turned-off' : 'account-turned-on', a.id, 'by admin');
        return { ok: true };
      },
    },

    'POST /api/admin/accounts/sign-out': {
      auth: 'admin',
      handler(ctx) {
        const b = parse(S.AdminAccountRef, ctx.body);
        const a = accountOf(b.id);
        if (a.id === ctx.device!.account_id) throw new HttpError(409, 'Use Sign out in Settings for your own account.');
        signOutAccount(a.id);
        store.log('signed-out-by-admin', a.id, 'every device');
        return { ok: true };
      },
    },

    'GET /api/admin/sessions': {
      auth: 'admin',
      handler: (ctx) => ({ sessions: store.adminSessions(300), online: hub.onlineCount(), current: ctx.device!.id }),
    },

    'POST /api/admin/sessions/end': {
      auth: 'admin',
      handler(ctx) {
        const b = parse(S.AdminDevice, ctx.body);
        const dv = store.device(b.deviceId);
        if (!dv) throw new HttpError(404, 'That device does not exist.');
        if (dv.id === ctx.device!.id) throw new HttpError(409, 'That is the device you are using.');
        if (dv.role === 'baby') throw new HttpError(400, 'A baby screen can only be removed by the family.');
        if (dv.role === 'parent') store.signOutDevice(dv.id, hashToken(newToken()));
        else store.removeDevice(dv.id);
        hub.disconnectDevice(dv.id);
        hub.notifyFamily(dv.family_id, { t: 'devices-changed' });
        store.log('session-ended-by-admin', dv.account_id, dv.role);
        return { ok: true };
      },
    },

    'GET /api/admin/logs': {
      auth: 'admin',
      handler(ctx) {
        const before = Number(ctx.query.get('before'));
        const event = ctx.query.get('event') ?? '';
        return {
          logs: store.auditLog({ limit: 100, before: Number.isFinite(before) && before > 0 ? before : undefined, event: /^[a-z-]{1,40}$/.test(event) ? event : undefined }),
          events: store.auditEvents(),
        };
      },
    },

    'GET /api/admin/ai': {
      auth: 'admin',
      handler() {
        const status = aiStatus(store);
        const s = status.settings;
        const days = store.aiByDay(Date.now() - 30 * DAY_MS).map((x) => ({ ...x, costUsd: costOf(x, s) }));
        const month = store.aiTotals(monthStart());
        return {
          settings: s,
          paused: status.paused,
          why: status.why,
          configured: d.ai.available,
          provider: d.ai.available ? cfg.ai.provider : null,
          model: cfg.ai.provider === 'anthropic' ? cfg.ai.anthropicModel : cfg.ai.provider === 'openai' ? cfg.ai.openaiModel : null,
          perDay: cfg.ai.perDay,
          month: { ...month, costUsd: status.spentUsd },
          days,
          kinds: store.aiByKind(monthStart()).map((x) => ({ ...x, costUsd: costOf(x, s) })),
        };
      },
    },

    'POST /api/admin/ai/settings': {
      auth: 'admin',
      handler(ctx) {
        const b = parse(S.AdminAi, ctx.body);
        store.saveAiSettings(b);
        store.log('ai-settings-changed', ctx.device!.account_id, `${b.enabled ? 'on' : 'off'}, budget ${b.budgetUsd}`);
        return { ok: true };
      },
    },
  };
}
