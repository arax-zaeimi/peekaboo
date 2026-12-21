// The family's records (for babies and pets), repeating care, family settings, sessions, and smart insights.
// Only approved parent devices can read or change any of this; baby screens and guests never can.
import { randomId } from '../shared/crypto.js';
import { dayKey, isPet, isTimed, type Entry, type EntryData } from '../shared/care.js';
import { isBabyOnlyType, isPetType, type Plan } from '../shared/pets.js';
import { aiStatus } from './admin.js';
import { AiError, babySummary, petSummary } from './ai.js';
import { HttpError, parse, DAY_MS, type Ctx, type Deps, type Routes } from './http.js';
import * as S from './schemas.js';
import { hashToken, newToken } from './security.js';

const FAR = 4_102_444_800_000;
/** Babies and pets together. */
const MAX_MEMBERS = 12;
const MAX_PLANS = 30;

export function careRoutes(d: Deps): Routes {
  const { store, hub, cfg, ai, limits } = d;

  const fam = (ctx: Ctx) => ctx.device!.family_id;
  const babyOf = (ctx: Ctx, id: string | null) => {
    const b = id ? store.baby(fam(ctx), id) : undefined;
    if (!b) throw new HttpError(404, 'That baby or pet is not in your family.');
    return b;
  };
  const changed = (ctx: Ctx, babyId: string | null) => hub.notifyFamily(fam(ctx), { t: 'care-changed', babyId });

  /** Pets and babies keep different records; temperature, medicine and notes fit both. */
  const fits = (member: { kind?: 'baby' | 'pet' }, type: string) => {
    if (isPet(member) ? isBabyOnlyType(type) : isPetType(type)) throw new HttpError(400, 'That kind of record does not fit here.');
  };

  /** A dose or task may name the plan it was done for; it has to be one of this member's. */
  const planOf = (ctx: Ctx, babyId: string, id: string | undefined): Plan | undefined => {
    if (!id) return undefined;
    const p = store.plan(fam(ctx), id);
    if (!p || p.babyId !== babyId) throw new HttpError(400, 'That request was not valid.');
    return p;
  };

  /** Only one sleep, one breastfeed and one walk timer can run per baby or pet. */
  const runningTimer = (ctx: Ctx, babyId: string, data: EntryData, except?: string) => {
    if (!isTimed(data)) return;
    const running = store.entries(fam(ctx), babyId, FAR, FAR, [data.type])
      .find((e) => e.end === null && e.id !== except && isTimed(e.data));
    if (running) throw new HttpError(409, 'A timer for this is already running.');
  };

  const aiReady = (ctx: Ctx) => {
    if (!store.settings(fam(ctx)).ai) throw new HttpError(403, 'Turn on smart insights in Settings first.');
    if (!ai.available) throw new HttpError(503, 'Smart insights are not set up on this server yet.');
    if (aiStatus(store).paused) throw new HttpError(503, 'Smart insights are paused for now. Please try again later.');
    if (!limits.ai.take(ctx.device!.id)) throw new HttpError(429, 'Too many requests. Please slow down.');
  };

  const credit = (ctx: Ctx) => {
    if (!store.takeAiCredit(fam(ctx), dayKey(Date.now()), cfg.ai.perDay)) throw new HttpError(429, 'That is enough questions for today. Smart insights will be back tomorrow.');
  };

  const summaryFor = (ctx: Ctx, babyId: string) => {
    const b = babyOf(ctx, babyId);
    const now = Date.now();
    if (isPet(b)) {
      return petSummary(
        b,
        store.entries(fam(ctx), b.id, now - 8 * DAY_MS, now + DAY_MS),
        store.entriesOfType(fam(ctx), b.id, ['weight']),
        store.entriesOfType(fam(ctx), b.id, ['shot']),
        store.plans(fam(ctx), b.id),
        store.entries(fam(ctx), b.id, now - 390 * DAY_MS, now + DAY_MS, ['med', 'groom']),
      );
    }
    return babySummary(
      b,
      store.entries(fam(ctx), b.id, now - 8 * DAY_MS, now + DAY_MS),
      store.entriesOfType(fam(ctx), b.id, ['growth']),
      store.entriesOfType(fam(ctx), b.id, ['milestone']),
      store.entriesOfType(fam(ctx), b.id, ['vaccine']),
    );
  };

  const aiCall = async <T>(fn: () => Promise<T>): Promise<T> => {
    try { return await fn(); } catch (e) {
      if (e instanceof AiError) throw new HttpError(502, e.message);
      throw e;
    }
  };

  return {
    // ---------- babies ----------
    'GET /api/babies': { auth: 'parent', handler: (ctx) => ({ babies: store.babies(fam(ctx)) }) },

    'POST /api/babies': {
      auth: 'parent',
      handler(ctx) {
        const b = parse(S.NewBaby, ctx.body);
        if (store.countBabies(fam(ctx)) >= MAX_MEMBERS) throw new HttpError(409, 'That is the most babies and pets one family can have here.');
        const id = randomId(16);
        store.saveBaby(fam(ctx), id, b.profile, true);
        changed(ctx, id);
        return { id };
      },
    },

    'POST /api/babies/update': {
      auth: 'parent',
      handler(ctx) {
        const b = parse(S.UpdateBaby, ctx.body);
        const was = babyOf(ctx, b.id);
        if (isPet(was) !== isPet(b.profile)) throw new HttpError(400, 'A baby cannot become a pet, or the other way round.');
        store.saveBaby(fam(ctx), b.id, b.profile, false);
        changed(ctx, b.id);
        return { ok: true };
      },
    },

    'POST /api/babies/delete': {
      auth: 'parent',
      handler(ctx) {
        const b = parse(S.BabyRef, ctx.body);
        babyOf(ctx, b.id);
        store.deleteBaby(fam(ctx), b.id);
        changed(ctx, null);
        return { ok: true };
      },
    },

    // ---------- records ----------
    'GET /api/entries': {
      auth: 'parent',
      handler(ctx) {
        const b = babyOf(ctx, ctx.query.get('baby'));
        const types = (ctx.query.get('types') ?? '').split(',').filter((t) => /^[a-z]{3,10}$/.test(t)).slice(0, 10);
        if (ctx.query.get('all') === '1') {
          if (!types.length) throw new HttpError(400, 'That request was not valid.');
          return { entries: store.entriesOfType(fam(ctx), b.id, types) };
        }
        const from = Number(ctx.query.get('from') ?? Date.now() - DAY_MS);
        const to = Number(ctx.query.get('to') ?? Date.now() + DAY_MS);
        if (!Number.isFinite(from) || !Number.isFinite(to) || to < from || to - from > 400 * DAY_MS) throw new HttpError(400, 'That request was not valid.');
        return { entries: store.entries(fam(ctx), b.id, from, to, types.length ? types : undefined) };
      },
    },

    'POST /api/entries': {
      auth: 'parent',
      handler(ctx) {
        const b = parse(S.NewEntry, ctx.body);
        const member = babyOf(ctx, b.babyId);
        fits(member, b.data.type);
        if (b.data.type === 'med' || b.data.type === 'groom') planOf(ctx, member.id, b.data.plan);
        // Only timers may be left open; anything else ends when it starts, so "no end" always means "running".
        if (!isTimed(b.data as EntryData)) b.end = b.at;
        if (b.end === null) runningTimer(ctx, b.babyId, b.data as EntryData);
        const now = Date.now();
        if (b.at > now + 5 * 60_000) throw new HttpError(400, 'That time is in the future.');
        const e: Entry = { id: randomId(16), babyId: b.babyId, at: b.at, end: b.end, data: b.data as EntryData, by: ctx.device!.name, updatedAt: now };
        store.saveEntry(fam(ctx), e, true);
        changed(ctx, b.babyId);
        return { entry: e };
      },
    },

    'POST /api/entries/update': {
      auth: 'parent',
      handler(ctx) {
        const b = parse(S.UpdateEntry, ctx.body);
        const old = store.entry(fam(ctx), b.id);
        if (!old) throw new HttpError(404, 'That record is gone. It may have been deleted on another phone.');
        if (old.data.type !== b.data.type) throw new HttpError(400, 'That request was not valid.');
        if (b.data.type === 'med' || b.data.type === 'groom') planOf(ctx, old.babyId, b.data.plan);
        if (!isTimed(b.data as EntryData)) b.end = b.at;
        if (b.end === null) runningTimer(ctx, old.babyId, b.data as EntryData, old.id);
        if (b.at > Date.now() + 5 * 60_000) throw new HttpError(400, 'That time is in the future.');
        const e: Entry = { ...old, at: b.at, end: b.end, data: b.data as EntryData, updatedAt: Date.now() };
        store.saveEntry(fam(ctx), e, false);
        changed(ctx, old.babyId);
        return { entry: e };
      },
    },

    'POST /api/entries/delete': {
      auth: 'parent',
      handler(ctx) {
        const b = parse(S.EntryRef, ctx.body);
        const old = store.entry(fam(ctx), b.id);
        if (!old || !store.deleteEntry(fam(ctx), b.id)) throw new HttpError(404, 'That record is gone. It may have been deleted on another phone.');
        changed(ctx, old.babyId);
        return { ok: true };
      },
    },

    /** Everything the family keeps here, as one file the parent can save (data portability). */
    'GET /api/export': {
      auth: 'parent',
      handler(ctx) {
        const babies = store.babies(fam(ctx));
        ctx.res.setHeader('Content-Disposition', `attachment; filename="peekaboo-${dayKey(Date.now())}.json"`);
        return {
          exportedAt: new Date().toISOString(),
          format: 'peekaboo-export/v1',
          babies: babies.map((b) => ({ ...b, entries: store.entries(fam(ctx), b.id, 0, FAR), plans: store.plans(fam(ctx), b.id) })),
          parents: store.familyAccounts(fam(ctx)).map((a) => ({ name: a.name, email: a.email })),
        };
      },
    },

    // ---------- repeating care ----------
    'GET /api/plans': {
      auth: 'parent',
      handler(ctx) {
        const b = babyOf(ctx, ctx.query.get('baby'));
        return { plans: store.plans(fam(ctx), b.id) };
      },
    },

    'POST /api/plans': {
      auth: 'parent',
      handler(ctx) {
        const b = parse(S.NewPlan, ctx.body);
        babyOf(ctx, b.babyId);
        if (store.countPlans(b.babyId) >= MAX_PLANS) throw new HttpError(409, 'That is the most repeating care one pet can have here.');
        const plan: Plan = { id: randomId(16), babyId: b.babyId, data: b.data, createdAt: Date.now() };
        store.savePlan(fam(ctx), plan, true);
        changed(ctx, b.babyId);
        return { plan };
      },
    },

    'POST /api/plans/update': {
      auth: 'parent',
      handler(ctx) {
        const b = parse(S.UpdatePlan, ctx.body);
        const old = store.plan(fam(ctx), b.id);
        if (!old) throw new HttpError(404, 'That plan is gone. It may have been deleted on another phone.');
        const plan: Plan = { ...old, data: b.data };
        store.savePlan(fam(ctx), plan, false);
        changed(ctx, old.babyId);
        return { plan };
      },
    },

    'POST /api/plans/delete': {
      auth: 'parent',
      handler(ctx) {
        const b = parse(S.PlanRef, ctx.body);
        const old = store.plan(fam(ctx), b.id);
        if (!old || !store.deletePlan(fam(ctx), b.id)) throw new HttpError(404, 'That plan is gone. It may have been deleted on another phone.');
        changed(ctx, old.babyId);
        return { ok: true };
      },
    },

    // ---------- family settings and sessions ----------
    'POST /api/settings': {
      auth: 'parent',
      handler(ctx) {
        const b = parse(S.Settings, ctx.body);
        const before = store.settings(fam(ctx));
        store.saveSettings(fam(ctx), b);
        // A shorter limit applies to sign-ins that are already open too.
        if (b.sessionDays < before.sessionDays) {
          store.db.prepare("UPDATE devices SET expires_at = MIN(COALESCE(expires_at, ?1), ?1) WHERE family_id = ?2 AND role = 'parent'")
            .run(Date.now() + b.sessionDays * DAY_MS, fam(ctx));
        }
        if (!b.ai) store.clearInsights(fam(ctx));
        hub.notifyFamily(fam(ctx), { t: 'devices-changed' });
        return { settings: b };
      },
    },

    /** Ends one session: a parent's sign-in (kept for signing in again), or a guest link. */
    'POST /api/devices/sign-out': {
      auth: 'parent',
      handler(ctx) {
        const b = parse(S.DeviceRef, ctx.body);
        const t = store.device(b.deviceId);
        if (!t || t.family_id !== fam(ctx)) throw new HttpError(404, 'That device is not in your family.');
        if (t.role === 'baby') throw new HttpError(400, 'Use Remove for a baby screen.');
        if (t.role === 'parent' && t.account_id) store.signOutDevice(t.id, hashToken(newToken()));
        else {
          const others = store.familyDevices(fam(ctx)).filter((x) => x.approved && x.role !== 'guest' && x.id !== t.id);
          if (t.role === 'parent' && !others.length) throw new HttpError(409, 'This is the last device in your family. To leave, delete the family instead.');
          store.removeDevice(t.id);
        }
        hub.disconnectDevice(t.id);
        hub.notifyFamily(fam(ctx), { t: 'devices-changed' });
        return { ok: true };
      },
    },

    /** Signs out every other parent device and ends every guest link. */
    'POST /api/sessions/end-others': {
      auth: 'parent',
      handler(ctx) {
        parse(S.Empty, ctx.body);
        const me = ctx.device!.id;
        let ended = 0;
        for (const x of store.familyDevices(fam(ctx))) {
          if (x.id === me || x.role === 'baby') continue;
          const row = store.device(x.id);
          if (!row) continue;
          if (row.role === 'parent' && row.account_id) store.signOutDevice(row.id, hashToken(newToken()));
          else if (row.role === 'guest') store.removeDevice(row.id);
          else continue; // a parent phone without an account could never get back in; remove it explicitly instead
          hub.disconnectDevice(row.id);
          ended++;
        }
        hub.notifyFamily(fam(ctx), { t: 'devices-changed' });
        return { ended };
      },
    },

    // ---------- smart insights ----------
    'GET /api/insights': {
      auth: 'parent',
      handler(ctx) {
        const b = babyOf(ctx, ctx.query.get('baby'));
        const on = store.settings(fam(ctx)).ai && ai.available;
        const saved = on ? store.insight(b.id) : undefined;
        return { insight: saved?.insight ?? null, fresh: saved?.day === dayKey(Date.now()) };
      },
    },

    'POST /api/insights': {
      auth: 'parent',
      async handler(ctx) {
        const b = parse(S.InsightRequest, ctx.body);
        aiReady(ctx);
        const saved = store.insight(babyOf(ctx, b.babyId).id);
        if (saved && saved.day === dayKey(Date.now()) && saved.insight.lang === b.lang && !b.refresh) return { insight: saved.insight };
        credit(ctx);
        const insight = await aiCall(() => ai.insight(summaryFor(ctx, b.babyId), b.lang, fam(ctx)));
        insight.lang = b.lang;
        store.saveInsight(b.babyId, dayKey(Date.now()), insight);
        return { insight };
      },
    },

    'POST /api/ask': {
      auth: 'parent',
      async handler(ctx) {
        const b = parse(S.AskRequest, ctx.body);
        aiReady(ctx);
        babyOf(ctx, b.babyId);
        credit(ctx);
        return aiCall(() => ai.ask(summaryFor(ctx, b.babyId), b.question, b.lang, fam(ctx)));
      },
    },
  };
}
