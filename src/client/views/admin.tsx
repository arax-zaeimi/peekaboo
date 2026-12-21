// The admin page, for the person who runs this server (see routes-admin.ts for who may open it).
// It is operator tooling, so it is in English only. It never shows baby or pet records, songs, photos or device names.
import { BanIcon, CheckIcon, Loader2Icon, LogOutIcon, SearchIcon, ShieldAlertIcon, ShieldCheckIcon } from 'lucide-react';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import type { AdminAccount, AdminAiInfo, AdminOverview, AdminSession, AiSettings, AuditRow } from '../../shared/protocol';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Page } from '@/components/page';
import { toast } from '@/components/toaster';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { api, ApiError } from '@/lib/api';

const when = (ms: number | null) => (ms ? new Date(ms).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '—');
const MB = 1024 * 1024;
const usd = (n: number) => `$${n < 10 ? n.toFixed(2) : n.toFixed(0)}`;
const num = (n: number) => n.toLocaleString();

/** "5 min ago", "3 days ago", or "never". */
function ago(ms: number | null): string {
  if (!ms) return 'never';
  const s = Math.max(0, (Date.now() - ms) / 1000);
  if (s < 90) return 'just now';
  if (s < 5400) return `${Math.round(s / 60)} min ago`;
  if (s < 129_600) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86_400)} days ago`;
}

const msg = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong.');

export function AdminApp() {
  const [gate, setGate] = useState<'loading' | 'signin' | 'no' | 'protect' | 'yes'>('loading');

  useEffect(() => {
    api.adminMe().then(
      (r) => setGate(r.admin ? 'yes' : r.needsProtection ? 'protect' : 'no'),
      (e) => setGate(e instanceof ApiError && (e.status === 401 || e.status === 403) ? 'signin' : 'no'),
    );
  }, []);

  if (gate === 'loading') return <main className="boot"><div className="boot-spinner" aria-hidden /></main>;
  if (gate !== 'yes') {
    return (
      <Page back="/" title="Admin">
        <Alert variant={gate === 'protect' ? 'default' : 'destructive'}>
          {gate === 'protect' ? <ShieldAlertIcon /> : <BanIcon />}
          <AlertTitle>{gate === 'protect' ? 'One more step' : gate === 'signin' ? 'Sign in first' : 'This page is not for you'}</AlertTitle>
          <AlertDescription>
            {gate === 'protect' && 'Your email is on the admin list, but the account needs two-step sign-in or a linked Google account first. Turn one on in Settings, Account, then open this page again.'}
            {gate === 'signin' && 'Sign in to Peekaboo as a parent on this device, then open this page again.'}
            {gate === 'no' && 'Only the people who run this Peekaboo can open the admin page.'}
          </AlertDescription>
        </Alert>
      </Page>
    );
  }

  return (
    <Page back="/" title="Admin" wide>
      <Tabs defaultValue="overview" className="gap-4">
        <div className="-mx-4 overflow-x-auto px-4">
          <TabsList>
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="accounts">Accounts</TabsTrigger>
            <TabsTrigger value="sessions">Sessions</TabsTrigger>
            <TabsTrigger value="logs">Logs</TabsTrigger>
            <TabsTrigger value="ai">AI and budget</TabsTrigger>
          </TabsList>
        </div>
        <TabsContent value="overview"><Overview /></TabsContent>
        <TabsContent value="accounts"><Accounts /></TabsContent>
        <TabsContent value="sessions"><Sessions /></TabsContent>
        <TabsContent value="logs"><Logs /></TabsContent>
        <TabsContent value="ai"><Ai /></TabsContent>
      </Tabs>
    </Page>
  );
}

/** Loads something, and again whenever `reload` runs. */
function useLoad<T>(load: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const reload = useCallback(() => load().then((d) => { setData(d); setError(''); }, (e) => setError(msg(e))), deps);
  useEffect(() => { void reload(); }, [reload]);
  return { data, error, reload };
}

function Failed({ text }: { text: string }) {
  return text ? <Alert variant="destructive"><BanIcon /><AlertDescription>{text}</AlertDescription></Alert> : null;
}

function Loading() {
  return <div className="text-muted-foreground flex items-center gap-2 py-6 text-sm"><Loader2Icon className="size-4 animate-spin" /> Loading…</div>;
}

/** A table on wide screens, a list of cards on phones. */
function Rows<T>({ items, head, cells, card, empty }: {
  items: T[]; head: string[]; cells: (x: T) => ReactNode[]; card: (x: T) => ReactNode; empty: string;
}) {
  if (!items.length) return <p className="text-muted-foreground py-6 text-sm">{empty}</p>;
  return (
    <>
      <div className="hidden md:block">
        <Table>
          <TableHeader><TableRow>{head.map((h) => <TableHead key={h}>{h}</TableHead>)}</TableRow></TableHeader>
          <TableBody>
            {items.map((x, i) => <TableRow key={i}>{cells(x).map((c, j) => <TableCell key={j}>{c}</TableCell>)}</TableRow>)}
          </TableBody>
        </Table>
      </div>
      <div className="grid grid-cols-1 gap-2 md:hidden">
        {items.map((x, i) => <div key={i} className="bg-card rounded-xl border p-3">{card(x)}</div>)}
      </div>
    </>
  );
}

function Confirm({ open, title, body, yes, onYes, onClose }: { open: boolean; title: string; body: string; yes: string; onYes: () => void; onClose: () => void }) {
  return (
    <AlertDialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <AlertDialogContent>
        <AlertDialogHeader><AlertDialogTitle>{title}</AlertDialogTitle><AlertDialogDescription>{body}</AlertDialogDescription></AlertDialogHeader>
        <AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={onYes}>{yes}</AlertDialogAction></AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

// ---------- overview ----------
function Stat({ label, value, note }: { label: string; value: ReactNode; note?: ReactNode }) {
  return (
    <Card>
      <CardHeader className="pb-0"><CardDescription>{label}</CardDescription><CardTitle className="text-2xl">{value}</CardTitle></CardHeader>
      {note && <CardContent className="text-muted-foreground pt-2 text-sm">{note}</CardContent>}
    </Card>
  );
}

function Overview() {
  const { data, error } = useLoad<AdminOverview>(api.adminOverview);
  if (!data) return error ? <Failed text={error} /> : <Loading />;
  const { counts: c, ai } = data;
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <Stat label="Accounts" value={num(c.accounts)} note={`${c.newThisWeek} new this week${c.disabled ? `, ${c.disabled} turned off` : ''}`} />
      <Stat label="Families" value={num(c.families)} note={`${num(c.parentDevices)} parent devices, ${num(c.babyScreens)} baby screens, ${num(c.guests)} guest links`} />
      <Stat label="Online now" value={num(data.online)} note={`${num(c.activeToday)} devices seen in the last day`} />
      <Stat label="Songs" value={num(c.songs)} note={`${(c.songBytes / MB).toFixed(1)} MB stored`} />
      <Stat
        label="AI this month"
        value={<>{usd(ai.spentUsd)}{ai.budgetUsd > 0 && <span className="text-muted-foreground text-base font-semibold"> of {usd(ai.budgetUsd)}</span>}</>}
        note={ai.paused ? <Badge variant="destructive">Paused: {ai.why === 'budget' ? 'budget used up' : 'turned off'}</Badge> : !ai.configured ? 'No AI key on this server' : `${num(ai.calls)} calls (an estimate)`}
      />
    </div>
  );
}

// ---------- accounts ----------
function Accounts() {
  const [query, setQuery] = useState('');
  const [typed, setTyped] = useState('');
  useEffect(() => { const id = setTimeout(() => setQuery(typed.trim()), 300); return () => clearTimeout(id); }, [typed]);
  const { data, error, reload } = useLoad(() => api.adminAccounts(query), [query]);
  const [ask, setAsk] = useState<{ a: AdminAccount; what: 'off' | 'on' | 'out' } | null>(null);

  const run = async () => {
    const x = ask;
    setAsk(null);
    if (!x) return;
    try {
      if (x.what === 'out') await api.adminSignOut(x.a.id); else await api.adminBlock(x.a.id, x.what === 'off');
      toast.success(x.what === 'out' ? 'Signed out everywhere.' : x.what === 'off' ? 'Account turned off.' : 'Account turned on.');
      void reload();
    } catch (e) { toast.error(msg(e)); }
  };

  const actions = (a: AdminAccount, you: boolean) => you ? <span className="text-muted-foreground text-sm">You</span> : (
    <div className="flex flex-wrap gap-2">
      <Button size="sm" variant="outline" onClick={() => setAsk({ a, what: 'out' })}><LogOutIcon /> Sign out</Button>
      {a.disabled
        ? <Button size="sm" variant="outline" onClick={() => setAsk({ a, what: 'on' })}><CheckIcon /> Turn on</Button>
        : <Button size="sm" variant="destructive" onClick={() => setAsk({ a, what: 'off' })}><BanIcon /> Turn off</Button>}
    </div>
  );
  const flags = (a: AdminAccount) => (
    <div className="flex flex-wrap gap-1">
      {a.disabled && <Badge variant="destructive">Turned off</Badge>}
      {a.twoStep && <Badge variant="secondary">Two-step</Badge>}
      {a.google && <Badge variant="secondary">Google</Badge>}
    </div>
  );

  return (
    <div className="grid gap-3">
      <div className="relative max-w-sm">
        <SearchIcon className="text-muted-foreground pointer-events-none absolute start-3.5 top-1/2 size-4 -translate-y-1/2" />
        <Input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Search by email or name" aria-label="Search accounts" className="ps-10" />
      </div>
      <Failed text={error} />
      {!data ? !error && <Loading /> : (
        <Rows
          items={data.accounts} empty="No accounts match."
          head={['Account', 'Created', 'Last seen', 'Devices', 'Status', '']}
          cells={(a) => [<div key="a"><p className="font-semibold">{a.email}</p><p className="text-muted-foreground text-xs">{a.name}</p></div>, when(a.createdAt), ago(a.lastSeen), a.devices, flags(a), actions(a, a.id === data.you)]}
          card={(a) => (
            <div className="grid gap-2">
              <div><p className="font-semibold break-all">{a.email}</p><p className="text-muted-foreground text-xs">{a.name}</p></div>
              {flags(a)}
              <p className="text-muted-foreground text-xs">Created {when(a.createdAt)} · seen {ago(a.lastSeen)} · {a.devices} signed-in {a.devices === 1 ? 'device' : 'devices'}</p>
              {actions(a, a.id === data.you)}
            </div>
          )}
        />
      )}
      <Confirm
        open={!!ask} onClose={() => setAsk(null)} onYes={() => void run()}
        title={ask?.what === 'off' ? 'Turn off this account?' : ask?.what === 'on' ? 'Turn on this account?' : 'Sign out everywhere?'}
        body={ask ? (ask.what === 'off' ? `${ask.a.email} is signed out on every device and cannot sign in until you turn it on again. Its family and records are kept.`
          : ask.what === 'on' ? `${ask.a.email} can sign in again.` : `${ask.a.email} is signed out on every device. They can sign in again.`) : ''}
        yes={ask?.what === 'off' ? 'Turn off' : ask?.what === 'on' ? 'Turn on' : 'Sign out'}
      />
    </div>
  );
}

// ---------- sessions ----------
const ROLE: Record<string, string> = { parent: 'Parent', baby: 'Baby screen', guest: 'Guest link' };

function Sessions() {
  const { data, error, reload } = useLoad(api.adminSessions);
  const [role, setRole] = useState('all');
  const [ask, setAsk] = useState<AdminSession | null>(null);

  const end = async () => {
    const s = ask;
    setAsk(null);
    if (!s) return;
    try { await api.adminEndSession(s.id); toast.success('Session ended.'); void reload(); } catch (e) { toast.error(msg(e)); }
  };
  if (!data) return error ? <Failed text={error} /> : <Loading />;
  const live = (s: AdminSession) => s.expiresAt === null || s.expiresAt > Date.now();
  const items = data.sessions.filter((s) => role === 'all' || s.role === role);
  const action = (s: AdminSession) => s.id === data.current ? <span className="text-muted-foreground text-sm">This device</span>
    : s.role === 'baby' || !live(s) ? null : <Button size="sm" variant="outline" onClick={() => setAsk(s)}><LogOutIcon /> End</Button>;

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <div className="w-48">
          <NativeSelect value={role} onChange={(e) => setRole(e.target.value)} aria-label="Show">
            <option value="all">All devices</option>
            <option value="parent">Parents</option>
            <option value="baby">Baby screens</option>
            <option value="guest">Guest links</option>
          </NativeSelect>
        </div>
        <p className="text-muted-foreground text-sm">{num(data.online)} online now. Device names are hidden on purpose.</p>
      </div>
      <Rows
        items={items} empty="No devices."
        head={['Device', 'Account', 'Last seen', 'Sign-in ends', 'Family', '']}
        cells={(s) => [<div key="d"><Badge variant="secondary">{ROLE[s.role]}</Badge><p className="text-muted-foreground mt-1 text-xs">{s.agent ?? 'Unknown browser'}</p></div>, s.email ?? '—', ago(s.lastSeen), !live(s) ? 'Ended' : s.expiresAt ? when(s.expiresAt) : 'Until removed', s.family, action(s)]}
        card={(s) => (
          <div className="grid gap-1.5">
            <div className="flex items-center justify-between gap-2"><Badge variant="secondary">{ROLE[s.role]}</Badge>{action(s)}</div>
            <p className="text-sm break-all">{s.email ?? 'No account'}</p>
            <p className="text-muted-foreground text-xs">{s.agent ?? 'Unknown browser'} · seen {ago(s.lastSeen)} · {!live(s) ? 'sign-in ended' : s.expiresAt ? `ends ${when(s.expiresAt)}` : 'until removed'} · family {s.family}</p>
          </div>
        )}
      />
      <Confirm
        open={!!ask} onClose={() => setAsk(null)} onYes={() => void end()}
        title="End this session?"
        body={ask ? (ask.role === 'guest' ? 'The guest link stops working right away.' : `${ask.email ?? 'This parent'} is signed out on this device. They can sign in again.`) : ''}
        yes="End session"
      />
    </div>
  );
}

// ---------- logs ----------
const EVENT_NAMES: Record<string, string> = {
  'sign-up': 'Account created', 'sign-in': 'Signed in', 'sign-in-failed': 'Sign-in failed', 'recovery-code-used': 'Recovery code used', 'account-deleted': 'Account deleted',
  'account-turned-off': 'Turned off by admin', 'account-turned-on': 'Turned on by admin', 'signed-out-by-admin': 'Signed out by admin',
  'session-ended-by-admin': 'Session ended by admin', 'ai-settings-changed': 'AI settings changed',
};
const eventName = (e: string) => EVENT_NAMES[e] ?? e;

function Logs() {
  const [event, setEvent] = useState('all');
  const [rows, setRows] = useState<AuditRow[]>([]);
  const [events, setEvents] = useState<string[]>([]);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async (before?: number) => {
    setBusy(true);
    try {
      const r = await api.adminLogs(before, event === 'all' ? undefined : event);
      setRows((old) => (before ? [...old, ...r.logs] : r.logs));
      setEvents(r.events);
      setMore(r.logs.length === 100);
      setError('');
    } catch (e) { setError(msg(e)); } finally { setBusy(false); }
  }, [event]);
  useEffect(() => { void load(); }, [load]);

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <div className="w-60">
          <NativeSelect value={event} onChange={(e) => setEvent(e.target.value)} aria-label="Show">
            <option value="all">All events</option>
            {events.map((e) => <option key={e} value={e}>{eventName(e)}</option>)}
          </NativeSelect>
        </div>
        <p className="text-muted-foreground text-sm">Kept for 90 days. No IP addresses and nothing a family wrote.</p>
      </div>
      <Failed text={error} />
      <Rows
        items={rows} empty={busy ? 'Loading…' : 'Nothing logged yet.'}
        head={['When', 'Event', 'Account', 'Detail']}
        cells={(r) => [when(r.at), <Badge key="e" variant={r.event === 'sign-in-failed' ? 'destructive' : 'secondary'}>{eventName(r.event)}</Badge>, r.email ?? '—', r.detail ?? '']}
        card={(r) => (
          <div className="grid gap-1">
            <div className="flex items-center justify-between gap-2"><Badge variant={r.event === 'sign-in-failed' ? 'destructive' : 'secondary'}>{eventName(r.event)}</Badge><span className="text-muted-foreground text-xs">{when(r.at)}</span></div>
            <p className="text-sm break-all">{r.email ?? 'No account'}{r.detail ? ` · ${r.detail}` : ''}</p>
          </div>
        )}
      />
      {more && <Button variant="outline" className="justify-self-start" disabled={busy} onClick={() => void load(rows[rows.length - 1]?.id)}>{busy && <Loader2Icon className="animate-spin" />} Load older</Button>}
    </div>
  );
}

// ---------- AI and budget ----------
function Ai() {
  const { data, error, reload } = useLoad<AdminAiInfo>(api.adminAi);
  const [form, setForm] = useState<{ enabled: boolean; budget: string; inP: string; outP: string } | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (data) setForm({ enabled: data.settings.enabled, budget: String(data.settings.budgetUsd), inP: String(data.settings.inPerMillion), outP: String(data.settings.outPerMillion) });
  }, [data]);
  if (!data || !form) return error ? <Failed text={error} /> : <Loading />;

  const next: AiSettings = { enabled: form.enabled, budgetUsd: Number(form.budget), inPerMillion: Number(form.inP), outPerMillion: Number(form.outP) };
  const valid = [next.budgetUsd, next.inPerMillion, next.outPerMillion].every((n) => Number.isFinite(n) && n >= 0) && form.budget.trim() !== '' && form.inP.trim() !== '' && form.outP.trim() !== '';
  const save = async () => {
    setSaving(true);
    try { await api.adminSaveAi(next); toast.success('Saved.'); void reload(); } catch (e) { toast.error(msg(e)); } finally { setSaving(false); }
  };

  const spent = data.month.costUsd;
  const budget = data.settings.budgetUsd;
  const pct = budget > 0 ? Math.min(100, (spent / budget) * 100) : 0;
  const maxDay = Math.max(0.0001, ...data.days.map((d) => d.costUsd));

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>This month</CardTitle>
          <CardDescription>
            {data.configured ? `${data.provider === 'anthropic' ? 'Anthropic' : 'OpenAI'}, model ${data.model}. Each family gets ${data.perDay} requests a day.` : 'No AI key is set on this server, so smart insights are off.'}
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3">
          <p className="text-3xl font-extrabold">{usd(spent)}{budget > 0 && <span className="text-muted-foreground text-base font-semibold"> of {usd(budget)}</span>}</p>
          {budget > 0 && (
            <div className="bg-muted h-2.5 overflow-hidden rounded-full" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label="Budget used">
              <div className={`h-full rounded-full ${pct >= 100 ? 'bg-destructive' : pct >= 80 ? 'bg-warning' : 'bg-primary'}`} style={{ width: `${pct}%` }} />
            </div>
          )}
          {data.paused && <Badge variant="destructive" className="justify-self-start">Smart insights are paused: {data.why === 'budget' ? 'the budget is used up' : 'turned off'}</Badge>}
          <p className="text-muted-foreground text-sm">{num(data.month.calls)} calls, {num(data.month.input)} tokens in, {num(data.month.output)} tokens out.</p>
          <p className="text-muted-foreground text-xs">The cost is an estimate from token counts and the prices below. Check your provider's bill for the real amount.</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Budget and prices</CardTitle><CardDescription>When the month's estimate reaches the budget, smart insights pause until next month or until you raise it.</CardDescription></CardHeader>
        <CardContent className="grid gap-4">
          <label className="flex items-center justify-between gap-3 font-semibold">
            Smart insights on
            <Switch checked={form.enabled} onCheckedChange={(v) => setForm({ ...form, enabled: v })} />
          </label>
          <div className="grid gap-1.5">
            <Label htmlFor="budget">Monthly budget (US dollars, 0 for no limit)</Label>
            <Input id="budget" inputMode="decimal" value={form.budget} onChange={(e) => setForm({ ...form, budget: e.target.value })} />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="inp">Price per million tokens in</Label>
              <Input id="inp" inputMode="decimal" value={form.inP} onChange={(e) => setForm({ ...form, inP: e.target.value })} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="outp">Price per million tokens out</Label>
              <Input id="outp" inputMode="decimal" value={form.outP} onChange={(e) => setForm({ ...form, outP: e.target.value })} />
            </div>
          </div>
          <Button className="justify-self-start" disabled={!valid || saving} onClick={() => void save()}>{saving ? <Loader2Icon className="animate-spin" /> : <ShieldCheckIcon />} Save</Button>
        </CardContent>
      </Card>

      <Card className="lg:col-span-2">
        <CardHeader><CardTitle>Last 30 days</CardTitle></CardHeader>
        <CardContent className="grid gap-4">
          {data.days.length === 0 ? <p className="text-muted-foreground text-sm">No AI calls yet.</p> : (
            <div className="grid gap-1.5">
              {data.days.map((d) => (
                <div key={d.day} className="grid grid-cols-[5.5rem_1fr_4.5rem] items-center gap-2 text-sm">
                  <span className="text-muted-foreground">{d.day.slice(5)}</span>
                  <div className="bg-muted h-3 overflow-hidden rounded-full"><div className="bg-primary h-full rounded-full" style={{ width: `${Math.max(2, (d.costUsd / maxDay) * 100)}%` }} /></div>
                  <span className="text-end tabular-nums">{usd(d.costUsd)}</span>
                </div>
              ))}
            </div>
          )}
          {data.kinds.length > 0 && (
            <p className="text-muted-foreground text-sm">This month by use: {data.kinds.map((k) => `${k.kind === 'answer' ? 'Ask' : 'Insights'} ${num(k.calls)} calls, ${usd(k.costUsd)}`).join('; ')}.</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
