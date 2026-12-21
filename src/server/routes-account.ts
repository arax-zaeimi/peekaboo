// Parent accounts: sign-up, sign-in (password or Google), two-step codes,
// recovery codes, and signing a device in or out.
import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { randomId } from '../shared/crypto.js';
import { fingerprint } from '../shared/crypto.js';
import {
  agentLabel, checkPassword, checkTotp, fakePasswordCheck, googleExchange, googleStart, hashPassword, hashRecoveryCode,
  newRecoveryCode, newTotpSecret, passwordProblem, sameHash, totpUri, verifyGoogleIdToken, type GoogleState,
} from './auth.js';
import type { AccountRow, DeviceRow } from './db.js';
import { accountInfo, parentExpiry } from './app.js';
import { HttpError, parse, type Ctx, type Deps, type Routes } from './http.js';
import * as S from './schemas.js';
import {
  endDeviceToken, endTicket, clientIp, hashToken, newToken, readDeviceToken, readGoogleCookie, readTicket,
  grantDeviceToken, setGoogleCookie, grantTicket,
} from './security.js';

const WEAK: Record<string, string> = {
  short: 'Use at least 10 characters.',
  common: 'That password is too easy to guess. Try a short sentence.',
  email: 'Your password should not contain your email.',
};
const BAD_LOGIN = 'The email or password is not right.';
const OFF = 'This account is turned off. Please contact whoever looks after this Peekaboo.';
const LOCKED = 'Too many tries. Please wait a few minutes and try again.';

/** Two-step set-ups waiting for their first code. */
const pendingTotp = new Map<string, { secret: string; expires: number }>();

export function accountRoutes(d: Deps): Routes {
  const { store, cfg, tickets, hub, limits } = d;

  const authLimit = (ctx: Ctx, key?: string) => {
    if (!limits.auth.take(ctx.ip) || (key && !limits.auth.take('email:' + key))) throw new HttpError(429, LOCKED);
  };

  const myAccount = (ctx: Ctx): AccountRow => {
    const a = ctx.device!.account_id ? store.account(ctx.device!.account_id) : undefined;
    if (!a) throw new HttpError(403, 'Create an account first.');
    return a;
  };

  /** Ends the account's sign-in on every device except `keep` (after a password change or recovery). */
  const signOutAccount = (accountId: string, keep?: string) => {
    for (const id of store.accountDevices(accountId)) {
      if (id === keep) continue;
      const dv = store.device(id);
      if (dv?.role !== 'parent') continue;
      store.signOutDevice(id, hashToken(newToken()));
      hub.disconnectDevice(id);
    }
    tickets.revokeAccount(accountId);
  };

  const verifyIdentity = async (a: AccountRow, b: { password?: string; code?: string }) => {
    if (a.password_hash) {
      if (!b.password || !(await checkPassword(b.password, a.password_hash))) { store.recordFailure(a.id); throw new HttpError(401, 'That password is not right.'); }
    } else if (a.totp) {
      if (!b.code || !checkTotp(store.openTotp(a.id, a.totp), b.code, a.id)) throw new HttpError(401, 'That code is not right.');
    }
  };

  return {
    // ---------- signing up and in ----------
    'POST /api/auth/signup': {
      auth: 'none',
      async handler(ctx) {
        authLimit(ctx);
        const b = parse(S.Signup, ctx.body);
        const weak = passwordProblem(b.password, b.email);
        if (weak) throw new HttpError(400, WEAK[weak]!);
        const recoveryCode = newRecoveryCode();
        const id = randomId(16);
        const ok = store.createAccount({ id, email: b.email, name: b.name, passwordHash: await hashPassword(b.password), googleSub: null, recoveryHash: hashRecoveryCode(recoveryCode) });
        if (!ok) throw new HttpError(409, 'An account with this email already exists. Sign in instead.');
        grantTicket(ctx.req, ctx.res, cfg, tickets.issue(id, false));
        store.log('sign-up', id);
        return { recoveryCode };
      },
    },

    'POST /api/auth/login': {
      auth: 'none',
      async handler(ctx) {
        const b = parse(S.Login, ctx.body);
        authLimit(ctx, b.email);
        const a = store.accountByEmail(b.email);
        if (!a || !a.password_hash) { await fakePasswordCheck(b.password); throw new HttpError(401, BAD_LOGIN); }
        if (a.locked_until && a.locked_until > Date.now()) throw new HttpError(429, LOCKED);
        if (!(await checkPassword(b.password, a.password_hash))) { store.recordFailure(a.id); store.log('sign-in-failed', a.id, 'wrong password'); throw new HttpError(401, BAD_LOGIN); }
        if (a.disabled) throw new HttpError(403, OFF);
        store.clearFailures(a.id);
        grantTicket(ctx.req, ctx.res, cfg, tickets.issue(a.id, !!a.totp));
        return { twoStep: !!a.totp };
      },
    },

    'POST /api/auth/two-step': {
      auth: 'none',
      handler(ctx) {
        authLimit(ctx);
        const b = parse(S.TwoStep, ctx.body);
        const token = readTicket(ctx.req, cfg);
        const t = tickets.get(token);
        if (!t || !token) throw new HttpError(401, 'Your sign-in has expired. Please sign in again.');
        const a = store.account(t.accountId);
        if (!a) throw new HttpError(401, 'Your sign-in has expired. Please sign in again.');
        if (a.locked_until && a.locked_until > Date.now()) throw new HttpError(429, LOCKED);
        if (a.totp && !checkTotp(store.openTotp(a.id, a.totp), b.code, a.id)) { store.recordFailure(a.id); throw new HttpError(401, 'That code is not right.'); }
        store.clearFailures(a.id);
        tickets.passTwoStep(token);
        return { ok: true };
      },
    },

    'POST /api/auth/recover': {
      auth: 'none',
      async handler(ctx) {
        const b = parse(S.Recover, ctx.body);
        authLimit(ctx, b.email);
        const a = store.accountByEmail(b.email);
        if (!a?.recovery_hash || !sameHash(hashRecoveryCode(b.recoveryCode), a.recovery_hash)) {
          if (a) store.recordFailure(a.id);
          throw new HttpError(401, 'That email and recovery code do not match.');
        }
        if (a.locked_until && a.locked_until > Date.now()) throw new HttpError(429, LOCKED);
        const weak = passwordProblem(b.password, b.email);
        if (weak) throw new HttpError(400, WEAK[weak]!);
        // A recovery code replaces the password and the two-step app, unlinks Google (in case someone
        // else linked theirs), and is then used up.
        const recoveryCode = newRecoveryCode();
        store.updateAccount(a.id, { password_hash: await hashPassword(b.password), totp: null, google_sub: null, recovery_hash: hashRecoveryCode(recoveryCode) });
        store.clearFailures(a.id);
        signOutAccount(a.id);
        store.log('recovery-code-used', a.id);
        grantTicket(ctx.req, ctx.res, cfg, tickets.issue(a.id, false));
        return { recoveryCode };
      },
    },

    'GET /api/auth/ticket': {
      auth: 'none',
      handler(ctx) {
        const t = tickets.get(readTicket(ctx.req, cfg));
        const a = t ? store.account(t.accountId) : undefined;
        if (!t || !a) throw new HttpError(401, 'Your sign-in has expired. Please sign in again.');
        return { name: a.name, email: a.email, hasFamily: !!a.family_id, twoStep: t.needsTwoStep };
      },
    },

    /** Spends the ticket: this device gets its own access token for the account's family. */
    'POST /api/auth/complete': {
      auth: 'none',
      async handler(ctx) {
        const b = parse(S.CompleteSignIn, ctx.body);
        const token = readTicket(ctx.req, cfg);
        const t = tickets.get(token);
        const a = t ? store.account(t.accountId) : undefined;
        if (!t || !a || !token) throw new HttpError(401, 'Your sign-in has expired. Please sign in again.');
        if (a.disabled) throw new HttpError(403, OFF);
        if (t.needsTwoStep) throw new HttpError(401, 'Enter the code from your two-step app.');
        const id = await fingerprint(b.pub);
        const agent = agentLabel(ctx.req.headers['user-agent']);
        const devToken = newToken();
        let familyId = a.family_id;
        let fresh = false;

        if (familyId) {
          const expiresAt = parentExpiry(d, familyId);
          const r = store.attachParentDevice({ familyId, accountId: a.id, id, pub: b.pub, name: b.name, tokenHash: hashToken(devToken), expiresAt, agent });
          if (r === 'taken') throw new HttpError(409, 'This device is already set up.');
          fresh = r === 'new';
          grantDeviceToken(ctx.req, ctx.res, cfg, devToken, expiresAt);
        } else {
          // Creating an account on a parent device that is already in a family links the two.
          const current = readDeviceToken(ctx.req, cfg);
          const dv: DeviceRow | undefined = current ? store.deviceByToken(hashToken(current)) : undefined;
          if (dv && dv.id === id && dv.role === 'parent' && dv.approved === 1 && !dv.account_id) {
            familyId = dv.family_id;
            store.linkDeviceAccount(dv.id, a.id, familyId, parentExpiry(d, familyId), agent);
            grantDeviceToken(ctx.req, ctx.res, cfg, current!, parentExpiry(d, familyId));
          } else {
            if (!b.baby) throw new HttpError(400, 'Tell us about your baby first.');
            if (store.deviceExists(id)) throw new HttpError(409, 'This device is already set up.');
            familyId = crypto.randomBytes(16).toString('base64url');
            const expiresAt = Date.now() + store.settings(familyId).sessionDays * 86_400_000;
            store.createFamily(familyId, { id, name: b.name, pub: b.pub, role: 'parent', tokenHash: hashToken(devToken), accountId: a.id, expiresAt, agent });
            store.saveBaby(familyId, randomId(16), b.baby, true);
            grantDeviceToken(ctx.req, ctx.res, cfg, devToken, expiresAt);
          }
        }
        tickets.spend(token);
        endTicket(ctx.req, ctx.res, cfg);
        store.log('sign-in', a.id, fresh ? 'new device' : 'known device');
        if (fresh) hub.notifyFamily(familyId, { t: 'new-sign-in', deviceId: id });
        hub.notifyFamily(familyId, { t: 'devices-changed' });
        return { familyId, newDevice: fresh };
      },
    },

    'POST /api/auth/logout': {
      auth: 'pending',
      handler(ctx) {
        parse(S.Empty, ctx.body);
        const dv = ctx.device!;
        if (dv.role !== 'parent') throw new HttpError(403, 'Only a parent can do that.');
        if (!dv.account_id) throw new HttpError(409, 'Create an account first, so you can sign in again.');
        store.signOutDevice(dv.id, hashToken(newToken()));
        endDeviceToken(ctx.req, ctx.res, cfg);
        hub.disconnectDevice(dv.id);
        hub.notifyFamily(dv.family_id, { t: 'devices-changed' });
        return { ok: true };
      },
    },

    // ---------- the signed-in account ----------
    'GET /api/account': {
      auth: 'parent',
      handler(ctx) {
        const a = myAccount(ctx);
        return { account: accountInfo(d, a.id), family: store.familyAccounts(ctx.device!.family_id).map((x) => ({ id: x.id, name: x.name, email: x.email, createdAt: x.created_at })) };
      },
    },

    'POST /api/account/update': {
      auth: 'parent',
      handler(ctx) {
        const b = parse(S.UpdateAccount, ctx.body);
        store.updateAccount(myAccount(ctx).id, { name: b.name });
        hub.notifyFamily(ctx.device!.family_id, { t: 'devices-changed' });
        return { ok: true };
      },
    },

    'POST /api/account/password': {
      auth: 'parent',
      async handler(ctx) {
        authLimit(ctx);
        const b = parse(S.ChangePassword, ctx.body);
        const a = myAccount(ctx);
        if (a.password_hash && !(b.current && await checkPassword(b.current, a.password_hash))) {
          store.recordFailure(a.id);
          throw new HttpError(401, 'That password is not right.');
        }
        const weak = passwordProblem(b.password, a.email);
        if (weak) throw new HttpError(400, WEAK[weak]!);
        store.updateAccount(a.id, { password_hash: await hashPassword(b.password) });
        const recoveryCode = a.recovery_hash ? null : newRecoveryCode();
        if (recoveryCode) store.updateAccount(a.id, { recovery_hash: hashRecoveryCode(recoveryCode) });
        signOutAccount(a.id, ctx.device!.id);
        hub.notifyFamily(ctx.device!.family_id, { t: 'devices-changed' });
        return { ok: true, recoveryCode };
      },
    },

    'POST /api/account/two-step/start': {
      auth: 'parent',
      handler(ctx) {
        parse(S.Empty, ctx.body);
        const a = myAccount(ctx);
        if (a.totp) throw new HttpError(409, 'Two-step sign-in is already on.');
        const secret = newTotpSecret();
        pendingTotp.set(a.id, { secret, expires: Date.now() + 15 * 60_000 });
        return { secret, uri: totpUri(secret, a.email) };
      },
    },

    'POST /api/account/two-step/confirm': {
      auth: 'parent',
      handler(ctx) {
        authLimit(ctx);
        const b = parse(S.TwoStep, ctx.body);
        const a = myAccount(ctx);
        const p = pendingTotp.get(a.id);
        if (!p || p.expires < Date.now()) throw new HttpError(410, 'That took too long. Please start again.');
        if (!checkTotp(p.secret, b.code, a.id)) throw new HttpError(401, 'That code is not right.');
        pendingTotp.delete(a.id);
        store.updateAccount(a.id, { totp: store.sealTotp(a.id, p.secret) });
        return { ok: true };
      },
    },

    'POST /api/account/two-step/disable': {
      auth: 'parent',
      async handler(ctx) {
        authLimit(ctx);
        const b = parse(S.ConfirmPassword, ctx.body);
        const a = myAccount(ctx);
        if (!a.totp) return { ok: true };
        if (!b.code || !checkTotp(store.openTotp(a.id, a.totp), b.code, a.id)) throw new HttpError(401, 'That code is not right.');
        store.updateAccount(a.id, { totp: null });
        return { ok: true };
      },
    },

    'POST /api/account/recovery-code': {
      auth: 'parent',
      async handler(ctx) {
        authLimit(ctx);
        const b = parse(S.ConfirmPassword, ctx.body);
        const a = myAccount(ctx);
        await verifyIdentity(a, b);
        const recoveryCode = newRecoveryCode();
        store.updateAccount(a.id, { recovery_hash: hashRecoveryCode(recoveryCode) });
        return { recoveryCode };
      },
    },

    'POST /api/account/google/unlink': {
      auth: 'parent',
      handler(ctx) {
        parse(S.Empty, ctx.body);
        const a = myAccount(ctx);
        if (!a.password_hash) throw new HttpError(409, 'Set a password first, so you can still sign in.');
        store.updateAccount(a.id, { google_sub: null });
        return { ok: true };
      },
    },

    'POST /api/account/delete': {
      auth: 'parent',
      async handler(ctx) {
        authLimit(ctx);
        const b = parse(S.DeleteAccount, ctx.body);
        const a = myAccount(ctx);
        if (b.email !== a.email) throw new HttpError(400, 'Type your email exactly to confirm.');
        await verifyIdentity(a, b);
        const familyId = ctx.device!.family_id;
        for (const id of store.accountDevices(a.id)) { store.removeDevice(id); hub.disconnectDevice(id); }
        tickets.revokeAccount(a.id);
        store.log('account-deleted', null);
        store.deleteAccount(a.id);
        // With no parent left, nobody could look after the family's records: erase them.
        const parentsLeft = store.familyDevices(familyId).some((x) => x.role === 'parent' && x.approved);
        if (!parentsLeft && !store.familyAccounts(familyId).length) { hub.disconnectFamily(familyId); store.deleteFamily(familyId); }
        else hub.notifyFamily(familyId, { t: 'devices-changed' });
        endDeviceToken(ctx.req, ctx.res, cfg);
        return { ok: true };
      },
    },
  };
}

// ---------- Google sign-in ----------
function redirect(res: ServerResponse, to: string): void {
  res.writeHead(302, { Location: to, 'Cache-Control': 'no-store' });
  res.end();
}

/** GET /auth/google/start?intent=signin|link: sends the browser to Google. */
export async function googleStartHandler(d: Deps, req: IncomingMessage, res: ServerResponse, url: URL): Promise<void> {
  if (!d.cfg.google) throw new HttpError(404, 'Not found.');
  if (req.method !== 'GET') throw new HttpError(405, 'Method not allowed.');
  if (!d.limits.auth.take(clientIp(req, d.cfg))) throw new HttpError(429, LOCKED);
  const intent = url.searchParams.get('intent') === 'link' ? 'link' : 'signin';
  let accountId: string | null = null;
  if (intent === 'link') {
    const token = readDeviceToken(req, d.cfg);
    const dv = token ? d.store.deviceByToken(hashToken(token)) : undefined;
    if (!dv?.account_id || dv.role !== 'parent') return redirect(res, '/');
    accountId = dv.account_id;
  }
  const { url: to, state } = googleStart(d.cfg, intent, accountId);
  setGoogleCookie(req, res, d.cfg, d.vault.seal('google-state', state));
  redirect(res, to);
}

/** GET /auth/google/callback: checks everything Google sent back, then signs in or links. */
export async function googleCallback(d: Deps, req: IncomingMessage, res: ServerResponse, url: URL): Promise<void> {
  if (!d.cfg.google) throw new HttpError(404, 'Not found.');
  const sealed = readGoogleCookie(req, d.cfg);
  setGoogleCookie(req, res, d.cfg, null);
  let state: GoogleState;
  try { state = d.vault.open<GoogleState>('google-state', sealed ?? ''); } catch { return redirect(res, '/?auth=expired'); }
  const back = state.intent === 'link' ? '/#settings/account' : '/';
  const sep = back.includes('?') ? '&' : '?';
  const fail = (why: string) => redirect(res, state.intent === 'link' ? `/?google=${why}#settings/account` : `/?auth=${why}`);
  if (Date.now() - state.at > 10 * 60_000) return fail('expired');
  const got = url.searchParams.get('state') ?? '';
  if (!sameHash(got, state.state)) return fail('expired');
  const code = url.searchParams.get('code');
  if (!code || url.searchParams.get('error')) return fail('cancelled');

  let who;
  try {
    who = await verifyGoogleIdToken(d.cfg, await googleExchange(d.cfg, code, state.verifier), state.nonce);
  } catch (e) {
    console.error('Google sign-in failed:', (e as Error).message);
    return fail('error');
  }

  if (state.intent === 'link') {
    const a = state.accountId ? d.store.account(state.accountId) : undefined;
    if (!a) return fail('error');
    const other = d.store.accountByGoogle(who.sub);
    if (other && other.id !== a.id) return fail('taken');
    d.store.updateAccount(a.id, { google_sub: who.sub });
    return redirect(res, `/?google=linked#settings/account`);
  }

  let a = d.store.accountByGoogle(who.sub);
  if (!a) {
    const byEmail = d.store.accountByEmail(who.email);
    // Never join a Google sign-in onto an existing account by email alone: someone could have
    // registered that email first. The owner signs in with the password and links Google there.
    if (byEmail) return fail('email-in-use');
    const id = randomId(16);
    if (!d.store.createAccount({ id, email: who.email, name: who.name, passwordHash: null, googleSub: who.sub, recoveryHash: null })) return fail('error');
    a = d.store.account(id)!;
  }
  grantTicket(req, res, d.cfg, d.tickets.issue(a.id, !!a.totp));
  redirect(res, `${back}${sep}auth=google`);
}
