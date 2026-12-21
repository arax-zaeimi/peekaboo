import { describe, expect, it } from 'vitest';
import { totpNow } from '../src/server/auth.js';
import { aiStatus, costOf, isAdmin, monthStart } from '../src/server/admin.js';
import { Client, newParent, srv, useServer, PASSWORD } from './helpers.js';

const ADMIN = 'boss@example.com';
useServer({ adminEmails: [ADMIN] });

async function admin(twoStep = true) {
  const { parent } = await newParent('Admin phone', ADMIN);
  if (twoStep) {
    const start = await parent.req('POST', '/api/account/two-step/start', {});
    expect((await parent.req('POST', '/api/account/two-step/confirm', { code: totpNow(start.data.secret, Date.now() - 30_000) })).status).toBe(200);
  }
  return parent;
}

// One admin account for the whole file (an email can be used once).
let boss: Promise<Client> | undefined;
const theAdmin = () => (boss ??= admin());

describe('admin page', () => {
  it('opens only for a listed email whose account is protected', async () => {
    const stranger = (await newParent()).parent;
    expect((await stranger.req('GET', '/api/admin/overview')).status).toBe(403);
    expect((await stranger.req('GET', '/api/admin/me')).data).toMatchObject({ admin: false, listed: false });

    const boss = await theAdmin();
    expect((await boss.req('GET', '/api/admin/me')).data).toMatchObject({ admin: true });
    expect((await boss.req('GET', '/api/admin/overview')).status).toBe(200);
    expect((await boss.req('GET', '/api/account')).data.account.admin).toBe(true);
    expect((await stranger.req('GET', '/api/account')).data.account.admin).toBe(false);
  });

  it('does not open for the listed email until two-step or Google protects the account', async () => {
    // The listed email is already taken by the admin above, so check the rule itself.
    const loose = { disabled: 0, email: ADMIN, totp: null, google_sub: null } as never;
    const safe = { disabled: 0, email: ADMIN.toUpperCase(), totp: 'x', google_sub: null } as never;
    expect(isAdmin({ adminEmails: [ADMIN] } as never, loose)).toBe(false);
    expect(isAdmin({ adminEmails: [ADMIN] } as never, safe)).toBe(true);
    expect(isAdmin({ adminEmails: [ADMIN] } as never, { ...(safe as object), disabled: 1 } as never)).toBe(false);
  });

  it('lists accounts and turns one off: it is signed out and cannot sign back in', async () => {
    const boss = await theAdmin();
    const { parent: victim, email } = await newParent('Their phone', 'victim@example.com');
    const list = (await boss.req('GET', '/api/admin/accounts?q=victim')).data.accounts;
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ email: 'victim@example.com', disabled: false, devices: 1 });
    expect(JSON.stringify(list)).not.toContain('Their phone');

    expect((await boss.req('POST', '/api/admin/accounts/block', { id: list[0].id, blocked: true })).status).toBe(200);
    expect((await victim.req('GET', '/api/me')).status).toBe(401);
    const again = await new Client().init();
    const login = await again.req('POST', '/api/auth/login', { email, password: PASSWORD });
    expect(login.status).toBe(403);
    expect(login.data.error).toContain('turned off');

    expect((await boss.req('POST', '/api/admin/accounts/block', { id: list[0].id, blocked: false })).status).toBe(200);
    expect((await again.req('POST', '/api/auth/login', { email, password: PASSWORD })).status).toBe(200);

    // The admin cannot lock themselves out.
    const me = (await boss.req('GET', '/api/admin/accounts?q=boss')).data;
    expect((await boss.req('POST', '/api/admin/accounts/block', { id: me.you, blocked: true })).status).toBe(409);
  });

  it('shows devices without their names and ends a session', async () => {
    const boss = await theAdmin();
    const { parent: other } = await newParent('Ava room tablet');
    const { sessions } = (await boss.req('GET', '/api/admin/sessions')).data as { sessions: { id: string; role: string }[] };
    expect(JSON.stringify(sessions)).not.toContain('Ava room');
    expect((await boss.req('POST', '/api/admin/sessions/end', { deviceId: other.key.id })).status).toBe(200);
    expect((await other.req('GET', '/api/me')).status).toBe(401);
    // Not your own device, and not a baby screen.
    expect((await boss.req('POST', '/api/admin/sessions/end', { deviceId: boss.key.id })).status).toBe(409);
  });

  it('keeps a security log with no personal data beyond the account email', async () => {
    const boss = await theAdmin();
    const { logs, events } = (await boss.req('GET', '/api/admin/logs')).data as { logs: { event: string; email: string | null; detail: string | null }[]; events: string[] };
    expect(events).toEqual(expect.arrayContaining(['sign-up', 'sign-in', 'account-turned-off']));
    expect(logs.find((l) => l.event === 'account-turned-off')).toMatchObject({ email: 'victim@example.com', detail: 'by admin' });
    const only = (await boss.req('GET', '/api/admin/logs?event=sign-up')).data.logs as { event: string }[];
    expect(only.every((l) => l.event === 'sign-up')).toBe(true);
  });

  it('counts AI calls, prices them from the settings, and pauses at the budget', async () => {
    const boss = await theAdmin();
    expect(aiStatus(srv.store).paused).toBe(false);
    srv.store.addAiCall({ familyId: null, kind: 'insight', model: 'm', input: 1_000_000, output: 100_000 });
    const s0 = (await boss.req('GET', '/api/admin/ai')).data;
    expect(s0.month.calls).toBe(1);
    expect(s0.month.costUsd).toBeCloseTo(5 + 2.5, 5); // default prices: $5 in, $25 out per million

    expect((await boss.req('POST', '/api/admin/ai/settings', { enabled: true, budgetUsd: 10, inPerMillion: 1, outPerMillion: 2 })).status).toBe(200);
    expect((await boss.req('GET', '/api/admin/ai')).data.month.costUsd).toBeCloseTo(1.2, 5);
    expect(aiStatus(srv.store).paused).toBe(false);
    expect((await boss.req('POST', '/api/admin/ai/settings', { enabled: true, budgetUsd: 1, inPerMillion: 1, outPerMillion: 2 })).status).toBe(200);
    expect(aiStatus(srv.store)).toMatchObject({ paused: true, why: 'budget' });
    expect((await boss.req('POST', '/api/admin/ai/settings', { enabled: false, budgetUsd: 0, inPerMillion: 1, outPerMillion: 2 })).status).toBe(200);
    expect(aiStatus(srv.store)).toMatchObject({ paused: true, why: 'off' });
    expect((await boss.req('POST', '/api/admin/ai/settings', { enabled: true, budgetUsd: 0, inPerMillion: 1, outPerMillion: 2 })).status).toBe(200);
    expect(aiStatus(srv.store).paused).toBe(false); // 0 means no limit
    expect((await boss.req('POST', '/api/admin/ai/settings', { enabled: true, budgetUsd: -1, inPerMillion: 1, outPerMillion: 2 })).status).toBe(400);

    expect(costOf({ calls: 1, input: 2_000_000, output: 0 }, { enabled: true, budgetUsd: 0, inPerMillion: 3, outPerMillion: 9 })).toBe(6);
    expect(monthStart(Date.UTC(2026, 11, 21))).toBe(Date.UTC(2026, 11, 1));
  });
});
