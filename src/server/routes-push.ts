// Alerts on a parent's phone while the app is closed (see push.ts).
import { HttpError, parse, type Ctx, type Deps, type Routes } from './http.js';
import * as S from './schemas.js';

export function pushRoutes(d: Deps): Routes {
  const { store, push, limits } = d;
  const babyScreen = (ctx: Ctx) => {
    if (ctx.device!.role !== 'baby') throw new HttpError(403, 'Only a baby screen can do that.');
    return ctx.device!;
  };

  return {
    /** A parent's phone says where its alerts go. */
    'POST /api/push/register': {
      auth: 'parent',
      handler(ctx) {
        const b = parse(S.PushRegister, ctx.body);
        store.savePushToken(ctx.device!.id, b.token, b.lang);
        return { ok: true };
      },
    },

    /** A baby screen started or stopped listening. While it listens, parents hear if it disappears. */
    'POST /api/push/listening': {
      auth: 'device',
      handler(ctx) {
        const dv = babyScreen(ctx);
        store.setListening(dv.id, parse(S.PushListening, ctx.body).on);
        return { ok: true };
      },
    },

    /** A baby screen heard something (or a grown-up there is trying the alert out). */
    'POST /api/push/alert': {
      auth: 'device',
      async handler(ctx) {
        const dv = babyScreen(ctx);
        parse(S.Empty, ctx.body);
        if (!limits.push.take(dv.id)) throw new HttpError(429, 'Too many requests. Please slow down.');
        return { sent: await push.alertParents(dv.family_id) };
      },
    },
  };
}
