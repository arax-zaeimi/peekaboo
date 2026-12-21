// Settings: the account, Family & security (sessions, guests, devices: the parents' admin panel),
// babies, smart insights, language, data and privacy.
import {
  BabyIcon, ChevronRightIcon, DownloadIcon, KeyRoundIcon, LanguagesIcon, LaptopIcon, LogOutIcon, PencilIcon, PlusIcon,
  ServerCogIcon, ShieldCheckIcon, SmartphoneIcon, SparklesIcon, TabletIcon, Trash2Icon, UserIcon, UserPlusIcon, UsersIcon,
} from 'lucide-react';
import { useState, type FormEvent, type ReactNode } from 'react';
import { ageOf, isPet, type Baby } from '../../shared/care';
import type { AccountInfo, FamilySettings, GuestMinutes, ServerFeatures, SessionDays } from '../../shared/protocol';
import { CodeInput, Confirm, Field, PageTitle, PasswordInput, SectionTitle, Segmented } from '@/components/kit';
import { LanguageSwitch } from '@/components/language';
import { QrCode } from '@/components/qr-code';
import { toast } from '@/components/toaster';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { digits, shortDate, t as msg, timeAgo, useT } from '@/i18n';
import { api } from '@/lib/api';
import { loadBabies, resetCare, useBabies } from '@/lib/care-store';
import { errorText } from '@/lib/device';
import { forgetDevice, type FamilyDevice } from '@/lib/identity';
import type { Session } from '@/lib/session';
import { cn } from '@/lib/utils';
import { RecoveryCodeBox } from './auth';
import { MemberForm } from './member-form';
import { InsightOffer } from './insights';

export function Settings({ s, page, features }: { s: Session; page: string; features: ServerFeatures }) {
  switch (page) {
    case 'account': return <AccountPage s={s} features={features} />;
    case 'family': return <FamilyPage s={s} />;
    case 'babies': return <BabiesPage />;
    case 'smart': return <SmartPage s={s} features={features} />;
    case 'data': return <DataPage s={s} />;
    default: return <SettingsHome s={s} />;
  }
}

function Back() {
  const t = useT();
  return <a href="#settings" className="text-muted-foreground hover:text-foreground -mb-2 inline-flex items-center gap-1 text-sm font-semibold"><ChevronRightIcon className="size-4 rotate-180 rtl:rotate-0" /> {t.hub.settings.title}</a>;
}

function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <section className={cn('bg-card shadow-soft grid gap-4 rounded-2xl border p-5', className)}>{children}</section>;
}

// ---------- home ----------
function SettingsHome({ s }: { s: Session }) {
  const t = useT();
  const a = s.me.account;
  const rows: { href: string; icon: ReactNode; title: string; sub?: string }[] = [
    { href: '#settings/account', icon: <UserIcon />, title: t.hub.settings.account, sub: a?.email ?? t.hub.settings.noAccount },
    { href: '#settings/family', icon: <ShieldCheckIcon />, title: t.hub.settings.family, sub: t.hub.settings.sessions },
    { href: '#settings/babies', icon: <BabyIcon />, title: t.hub.settings.babies },
    { href: '#settings/smart', icon: <SparklesIcon />, title: t.hub.settings.smart, sub: s.me.settings?.ai ? t.hub.settings.smartOn : undefined },
    { href: '#settings/data', icon: <DownloadIcon />, title: t.hub.settings.data },
    // For the person who runs this server only (the admin page is in English).
    ...(a?.admin ? [{ href: '/admin', icon: <ServerCogIcon />, title: 'Admin', sub: 'Accounts, sessions, logs, AI cost' }] : []),
  ];
  return (
    <div className="grid gap-6">
      <PageTitle title={t.hub.settings.title} />
      {a && (
        <div className="flex items-center gap-4">
          <span className="bg-primary text-primary-foreground grid size-14 place-items-center rounded-full text-xl font-bold">{a.name.slice(0, 1).toUpperCase()}</span>
          <div className="min-w-0">
            <p className="truncate text-lg font-bold">{a.name}</p>
            <p className="text-muted-foreground truncate text-sm" dir="ltr">{a.email}</p>
          </div>
        </div>
      )}
      <nav className="bg-card shadow-soft divide-y rounded-2xl border">
        {rows.map((r) => (
          <a key={r.href} href={r.href} className="hover:bg-accent/60 flex items-center gap-3 px-4 py-3.5 transition-colors first:rounded-t-2xl last:rounded-b-2xl">
            <span className="bg-secondary text-secondary-foreground grid size-10 place-items-center rounded-xl [&_svg]:size-5">{r.icon}</span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">{r.title}</span>
              {r.sub && <span className="text-muted-foreground block truncate text-sm">{r.sub}</span>}
            </span>
            <ChevronRightIcon className="flip-rtl text-muted-foreground size-5" />
          </a>
        ))}
      </nav>
      <Card>
        <h2 className="flex items-center gap-2 font-bold"><LanguagesIcon className="size-5" /> {t.hub.settings.language}</h2>
        <LanguageSwitch />
      </Card>
      <Card>
        <h2 className="flex items-center gap-2 font-bold"><ShieldCheckIcon className="size-5" /> {t.hub.settings.about}</h2>
        <ul className="text-muted-foreground grid list-disc gap-2 ps-5 text-sm">
          {t.hub.settings.privacy.map((p) => <li key={p}>{p}</li>)}
        </ul>
      </Card>
      {a && <SignOut />}
    </div>
  );
}

function SignOut() {
  const t = useT();
  const out = async () => {
    try { await api.logout(); } catch (e) { toast.error(errorText(e)); return; }
    resetCare();
    location.replace('/');
  };
  return (
    <Confirm title={t.hub.settings.signOut} body={t.hub.settings.signOutBody} action={t.hub.settings.signOut} onConfirm={out} destructive={false}>
      <Button variant="outline" size="lg"><LogOutIcon /> {t.hub.settings.signOut}</Button>
    </Confirm>
  );
}

// ---------- account ----------
function AccountPage({ s, features }: { s: Session; features: ServerFeatures }) {
  const t = useT();
  const a = s.me.account;
  if (!a) {
    return (
      <div className="grid gap-6">
        <Back />
        <PageTitle title={t.hub.today.accountTitle} sub={t.hub.today.accountBody} />
        <Button size="xl" asChild><a href="#create-account">{t.hub.today.accountButton}</a></Button>
      </div>
    );
  }
  return (
    <div className="grid gap-6">
      <Back />
      <PageTitle title={t.hub.settings.account} />
      <ProfileCard s={s} a={a} />
      <PasswordCard s={s} a={a} />
      <TwoStepCard s={s} a={a} />
      <RecoveryCard a={a} />
      {features.google && <GoogleCard s={s} a={a} />}
      <SignOut />
      <DeleteAccount a={a} />
    </div>
  );
}

function ProfileCard({ s, a }: { s: Session; a: AccountInfo }) {
  const t = useT();
  const [name, setName] = useState(a.name);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    try { await api.updateAccount(name.trim()); await s.refresh(); toast.success(msg().hub.settings.saved); } catch (ex) { toast.error(errorText(ex)); }
  };
  return (
    <Card>
      <h2 className="font-bold">{t.hub.settings.profile}</h2>
      <form onSubmit={submit} className="grid gap-3">
        <Field label={t.hub.settings.nameLabel} htmlFor="aname">
          <div className="flex gap-2">
            <Input id="aname" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} required />
            <Button type="submit" size="lg" variant="outline" disabled={name.trim() === a.name}>{t.common.save}</Button>
          </div>
        </Field>
        <Field label={t.hub.auth.email}><p className="text-muted-foreground" dir="ltr">{a.email}</p></Field>
      </form>
    </Card>
  );
}

function PasswordCard({ s, a }: { s: Session; a: AccountInfo }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [code, setCode] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      const r = await api.changePassword({ current: a.hasPassword ? current : undefined, password });
      toast.success(msg().hub.settings.passwordChanged);
      setCurrent(''); setPassword(''); setOpen(false);
      if (r.recoveryCode) setCode(r.recoveryCode);
      await s.refresh();
    } catch (ex) { setErr(errorText(ex)); }
    setBusy(false);
  };
  return (
    <Card>
      <div className="flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 font-bold"><KeyRoundIcon className="size-5" /> {t.hub.settings.password}</h2>
        {!open && <Button variant="outline" size="sm" onClick={() => setOpen(true)}>{a.hasPassword ? t.hub.settings.changePassword : t.hub.settings.setPassword}</Button>}
      </div>
      {open && (
        <form onSubmit={submit} className="grid gap-3">
          {a.hasPassword && <Field label={t.hub.settings.current} htmlFor="cur"><PasswordInput id="cur" value={current} onChange={setCurrent} autoComplete="current-password" /></Field>}
          <Field label={t.hub.auth.newPassword} htmlFor="np" help={t.hub.auth.passwordHint}><PasswordInput id="np" value={password} onChange={setPassword} autoComplete="new-password" /></Field>
          {err && <Alert variant="destructive"><AlertDescription>{err}</AlertDescription></Alert>}
          <div className="flex gap-2">
            <Button type="submit" disabled={busy}>{t.common.save}</Button>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>{t.common.cancel}</Button>
          </div>
        </form>
      )}
      <CodeDialog code={code} onClose={() => setCode(null)} />
    </Card>
  );
}

function CodeDialog({ code, onClose }: { code: string | null; onClose: () => void }) {
  const t = useT();
  return (
    <Dialog open={!!code} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent>
        <DialogHeader><DialogTitle>{t.hub.auth.codeTitle}</DialogTitle><DialogDescription>{t.hub.auth.codeBody}</DialogDescription></DialogHeader>
        {code && <RecoveryCodeBox code={code} />}
        <Button size="lg" onClick={onClose}>{t.common.done}</Button>
      </DialogContent>
    </Dialog>
  );
}

function TwoStepCard({ s, a }: { s: Session; a: AccountInfo }) {
  const t = useT();
  const [setup, setSetup] = useState<{ secret: string; uri: string } | null>(null);
  const [disabling, setDisabling] = useState(false);
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const start = async () => {
    setErr('');
    try { setSetup(await api.twoStepStart()); setCode(''); } catch (e) { toast.error(errorText(e)); }
  };
  const confirm = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try { await api.twoStepConfirm(code); toast.success(msg().hub.settings.twoStepDone); setSetup(null); await s.refresh(); }
    catch (ex) { setErr(errorText(ex)); setCode(''); }
    setBusy(false);
  };
  const disable = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try { await api.twoStepDisable(code); toast(msg().hub.settings.twoStepOffDone); setDisabling(false); await s.refresh(); }
    catch (ex) { setErr(errorText(ex)); setCode(''); }
    setBusy(false);
  };
  return (
    <Card>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 font-bold"><ShieldCheckIcon className="size-5" /> {t.hub.settings.twoStep}</h2>
          <p className="text-muted-foreground mt-1 text-sm">{a.twoStep ? t.hub.settings.twoStepOn : t.hub.settings.twoStepOff}</p>
        </div>
        {!setup && !disabling && (a.twoStep
          ? <Button variant="ghost" size="sm" onClick={() => { setDisabling(true); setCode(''); setErr(''); }}>{t.hub.settings.twoStepDisable}</Button>
          : <Button size="sm" onClick={() => void start()}>{t.hub.settings.twoStepSetup}</Button>)}
      </div>
      {setup && (
        <form onSubmit={confirm} className="grid gap-4">
          <p className="text-sm">{t.hub.settings.twoStepScan}</p>
          <QrCode text={setup.uri} size={180} className="mx-auto w-[180px]" />
          <p className="text-muted-foreground text-center text-xs">{t.hub.settings.twoStepKey} <span className="text-foreground font-mono font-bold break-all select-all" dir="ltr">{setup.secret}</span></p>
          <Field label={t.hub.auth.code} htmlFor="tsc"><CodeInput id="tsc" value={code} onChange={setCode} /></Field>
          {err && <Alert variant="destructive"><AlertDescription>{err}</AlertDescription></Alert>}
          <div className="flex gap-2">
            <Button type="submit" disabled={busy || code.length !== 6}>{t.hub.auth.verify}</Button>
            <Button type="button" variant="ghost" onClick={() => setSetup(null)}>{t.common.cancel}</Button>
          </div>
        </form>
      )}
      {disabling && (
        <form onSubmit={disable} className="grid gap-3">
          <p className="text-sm">{t.hub.settings.twoStepDisableBody}</p>
          <CodeInput id="tsd" value={code} onChange={setCode} autoFocus />
          {err && <Alert variant="destructive"><AlertDescription>{err}</AlertDescription></Alert>}
          <div className="flex gap-2">
            <Button type="submit" variant="destructive" disabled={busy || code.length !== 6}>{t.hub.settings.twoStepDisable}</Button>
            <Button type="button" variant="ghost" onClick={() => setDisabling(false)}>{t.common.cancel}</Button>
          </div>
        </form>
      )}
    </Card>
  );
}

function RecoveryCard({ a }: { a: AccountInfo }) {
  const t = useT();
  const [asking, setAsking] = useState(false);
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [result, setResult] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const needs = a.hasPassword ? 'password' : a.twoStep ? 'code' : 'none';
  const make = async (e?: FormEvent) => {
    e?.preventDefault();
    setErr('');
    try {
      const r = await api.newRecoveryCode(needs === 'password' ? { password } : needs === 'code' ? { code } : {});
      setResult(r.recoveryCode); setAsking(false); setPassword(''); setCode('');
    } catch (ex) { setErr(errorText(ex)); }
  };
  return (
    <Card>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-bold">{t.hub.settings.recovery}</h2>
          <p className="text-muted-foreground mt-1 text-sm">{t.hub.settings.recoveryBody}</p>
        </div>
      </div>
      {asking ? (
        <form onSubmit={make} className="grid gap-3">
          <p className="text-sm font-semibold">{t.hub.settings.confirmWith}</p>
          {needs === 'password' && <PasswordInput id="rpw" value={password} onChange={setPassword} autoComplete="current-password" autoFocus />}
          {needs === 'code' && <CodeInput id="rcd" value={code} onChange={setCode} autoFocus />}
          {err && <Alert variant="destructive"><AlertDescription>{err}</AlertDescription></Alert>}
          <div className="flex gap-2">
            <Button type="submit">{t.hub.settings.recoveryNew}</Button>
            <Button type="button" variant="ghost" onClick={() => setAsking(false)}>{t.common.cancel}</Button>
          </div>
        </form>
      ) : (
        <Button variant="outline" className="justify-self-start" onClick={() => (needs === 'none' ? void make() : setAsking(true))}>{t.hub.settings.recoveryNew}</Button>
      )}
      <CodeDialog code={result} onClose={() => setResult(null)} />
    </Card>
  );
}

function GoogleCard({ s, a }: { s: Session; a: AccountInfo }) {
  const t = useT();
  const unlink = async () => {
    try { await api.unlinkGoogle(); toast(msg().hub.settings.googleUnlinked); await s.refresh(); } catch (e) { toast.error(errorText(e)); }
  };
  return (
    <Card>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-bold">{t.hub.settings.google}</h2>
          <p className="text-muted-foreground mt-1 text-sm">{a.google ? t.hub.settings.googleOn : t.hub.settings.googleOff}</p>
        </div>
        {a.google
          ? a.hasPassword && <Button variant="ghost" size="sm" onClick={() => void unlink()}>{t.hub.settings.googleUnlink}</Button>
          : <Button variant="outline" size="sm" asChild><a href="/auth/google/start?intent=link">{t.hub.settings.googleLink}</a></Button>}
      </div>
    </Card>
  );
}

function DeleteAccount({ a }: { a: AccountInfo }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr('');
    try {
      await api.deleteAccount({ email: email.trim().toLowerCase(), password: a.hasPassword ? password : undefined });
      await forgetDevice();
      resetCare();
      location.replace('/');
    } catch (ex) { setErr(errorText(ex)); }
  };
  return (
    <>
      <Button variant="ghost" className="text-destructive justify-self-start" onClick={() => setOpen(true)}><Trash2Icon /> {t.hub.settings.deleteAccount}</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>{t.hub.settings.deleteAccountTitle}</DialogTitle><DialogDescription>{t.hub.settings.deleteAccountBody}</DialogDescription></DialogHeader>
          <form onSubmit={submit} className="grid gap-3">
            <Field label={t.hub.settings.typeEmail} htmlFor="de"><Input id="de" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={a.email} autoComplete="off" required /></Field>
            {a.hasPassword && <Field label={t.hub.auth.password} htmlFor="dp"><PasswordInput id="dp" value={password} onChange={setPassword} autoComplete="current-password" /></Field>}
            {err && <Alert variant="destructive"><AlertDescription>{err}</AlertDescription></Alert>}
            <Button type="submit" variant="destructive" disabled={email.trim().toLowerCase() !== a.email}>{t.hub.settings.deleteAccount}</Button>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

// ---------- family & security ----------
const DAYS: SessionDays[] = [1, 7, 30, 90];
const GUEST: GuestMinutes[] = [15, 60, 480, 1440];

function FamilyPage({ s }: { s: Session }) {
  const t = useT();
  const settings = s.me.settings;
  const me = s.identity.id;
  const parents = s.devices.filter((d) => d.role === 'parent').sort((a, b) => (a.id === me ? -1 : b.id === me ? 1 : (b.lastSeen ?? 0) - (a.lastSeen ?? 0)));
  const screens = s.devices.filter((d) => d.role === 'baby');
  const guests = s.devices.filter((d) => d.role === 'guest');

  const saveSettings = async (patch: Partial<FamilySettings>) => {
    if (!settings) return;
    try { await api.saveSettings({ ...settings, ...patch }); await s.refresh(); toast.success(msg().hub.settings.saved); } catch (e) { toast.error(errorText(e)); }
  };
  const endOthers = async () => {
    try { const r = await api.endOthers(); toast(msg().hub.settings.endedN(r.ended)); await s.refresh(); } catch (e) { toast.error(errorText(e)); }
  };

  return (
    <div className="grid gap-6">
      <Back />
      <PageTitle title={t.hub.settings.family} sub={t.hub.settings.sessionsBody} />

      <section className="grid gap-3">
        <SectionTitle>{t.hub.settings.sessions}</SectionTitle>
        <ul className="bg-card shadow-soft divide-y rounded-2xl border">
          {parents.map((d) => <SessionRow key={d.id} s={s} d={d} />)}
          {guests.map((d) => <SessionRow key={d.id} s={s} d={d} />)}
        </ul>
        <Confirm title={t.hub.settings.endOthersTitle} body={t.hub.settings.endOthersBody} action={t.hub.settings.endOthers} onConfirm={endOthers}>
          <Button variant="outline" className="justify-self-start"><LogOutIcon /> {t.hub.settings.endOthers}</Button>
        </Confirm>
      </section>

      {settings && (
        <Card>
          <Field label={t.hub.settings.sessionLength} help={t.hub.settings.sessionLengthHelp}>
            <Segmented label={t.hub.settings.sessionLength} value={settings.sessionDays} onChange={(v) => void saveSettings({ sessionDays: v })}
              options={DAYS.map((d) => ({ value: d, label: digits(t.hub.settings.days[d]!) }))} />
          </Field>
          <Field label={t.hub.settings.guestDefault}>
            <Segmented label={t.hub.settings.guestDefault} value={settings.guestMinutes} onChange={(v) => void saveSettings({ guestMinutes: v })}
              options={GUEST.map((m) => ({ value: m, label: digits(t.hub.monitor.minutes[m]!) }))} />
          </Field>
        </Card>
      )}

      <section className="grid gap-3">
        <SectionTitle action={<Button size="sm" variant="ghost" asChild><a href="#add-screen"><PlusIcon /> {t.hub.settings.addScreen}</a></Button>}>{t.hub.settings.screens}</SectionTitle>
        {screens.length ? (
          <ul className="bg-card shadow-soft divide-y rounded-2xl border">{screens.map((d) => <SessionRow key={d.id} s={s} d={d} />)}</ul>
        ) : <p className="text-muted-foreground text-sm">{t.hub.monitor.addScreenBody}</p>}
      </section>

      <Button variant="outline" size="lg" className="justify-self-start" asChild><a href="#invite"><UserPlusIcon /> {t.hub.settings.invite}</a></Button>
    </div>
  );
}

function SessionRow({ s, d }: { s: Session; d: FamilyDevice }) {
  const t = useT();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(d.name);
  const isMe = d.id === s.identity.id;
  const online = isMe || s.online.has(d.id);
  const signedOut = d.role === 'parent' && d.expiresAt !== null && d.expiresAt < Date.now();
  const Icon = d.role === 'baby' ? TabletIcon : d.role === 'guest' ? UsersIcon : /Windows|Mac|Linux|computer/i.test(d.agent ?? '') ? LaptopIcon : SmartphoneIcon;

  const rename = async (e: FormEvent) => {
    e.preventDefault();
    try { await api.rename(d.id, name.trim()); await s.refresh(); setEditing(false); } catch (ex) { toast.error(errorText(ex)); }
  };
  const end = async () => {
    try {
      if (d.role === 'baby') await api.remove(d.id);
      else if (d.role === 'guest') await api.revokeShare(d.id);
      else await api.signOutDevice(d.id);
      await s.refresh();
      toast(msg().settings.removed(d.name));
    } catch (e) { toast.error(errorText(e)); }
  };

  const meta = [
    d.role === 'guest' ? t.hub.settings.guests : d.role === 'baby' ? t.settings.roleBaby : d.accountName ?? t.hub.settings.noAccount,
    d.agent,
    isMe ? t.hub.settings.thisDevice : online ? t.hub.settings.activeNow : t.hub.settings.lastActive(timeAgo(d.lastSeen)),
    d.expiresAt && !signedOut ? t.hub.settings.expires(shortDate(new Date(d.expiresAt))) : null,
    !d.trusted && d.role !== 'guest' ? t.settings.notVerified : null,
  ].filter(Boolean).join(' · ');

  return (
    <li className={cn('flex flex-wrap items-center gap-3 px-4 py-3', signedOut && 'opacity-60')}>
      <span className="relative">
        <span className="bg-secondary text-secondary-foreground grid size-10 place-items-center rounded-xl"><Icon className="size-5" /></span>
        {online && !signedOut && <span className="bg-success ring-card absolute -end-0.5 -bottom-0.5 size-3 rounded-full ring-2" />}
      </span>
      {editing ? (
        <form onSubmit={rename} className="flex min-w-0 flex-1 gap-2">
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} aria-label={t.common.newName} autoFocus />
          <Button type="submit" size="lg">{t.common.save}</Button>
        </form>
      ) : (
        <div className="min-w-0 flex-1">
          <div className="truncate font-semibold">{d.name}</div>
          <div className="text-muted-foreground text-xs">{meta}</div>
        </div>
      )}
      {!editing && (
        <div className="flex gap-1">
          {d.role !== 'guest' && <Button variant="ghost" size="sm" onClick={() => setEditing(true)} aria-label={t.common.rename}><PencilIcon /></Button>}
          {!isMe && !signedOut && (
            <Confirm
              title={d.role === 'parent' ? t.hub.settings.endTitle(d.name) : t.hub.settings.removeTitle(d.name)}
              body={d.role === 'parent' ? t.hub.settings.endBody : t.hub.settings.removeBody}
              action={d.role === 'parent' ? t.hub.settings.end : t.hub.settings.remove} onConfirm={end}
            >
              <Button variant="ghost" size="sm" className="text-destructive">{d.role === 'parent' ? t.hub.settings.end : t.hub.settings.remove}</Button>
            </Confirm>
          )}
        </div>
      )}
    </li>
  );
}

// ---------- babies ----------
function BabiesPage() {
  const t = useT();
  const { babies } = useBabies();
  const [editing, setEditing] = useState<Baby | 'new' | null>(null);
  const save = async (b: Parameters<typeof api.addBaby>[0]) => {
    if (editing === 'new') await api.addBaby(b);
    else if (editing) await api.updateBaby(editing.id, b);
    await loadBabies();
    setEditing(null);
    toast.success(msg().hub.settings.saved);
  };
  const remove = async (b: Baby) => {
    try { await api.deleteBaby(b.id); await loadBabies(); setEditing(null); } catch (e) { toast.error(errorText(e)); }
  };
  return (
    <div className="grid gap-6">
      <Back />
      <PageTitle title={t.hub.settings.babies} sub={t.hub.settings.babiesBody} action={<Button onClick={() => setEditing('new')}><PlusIcon /> {t.hub.settings.addBaby}</Button>} />
      <ul className="bg-card shadow-soft divide-y rounded-2xl border">
        {(babies ?? []).map((b) => (
          <li key={b.id}>
            <button type="button" onClick={() => setEditing(b)} className="hover:bg-accent/60 flex w-full items-center gap-3 px-4 py-3.5 text-start first:rounded-t-2xl last:rounded-b-2xl">
              <BabyAvatar baby={b} />
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{b.name}</span>
                <span className="text-muted-foreground text-sm">
                  {isPet(b) ? `${t.hub.pets.species[b.pet?.species ?? 'other']}${b.pet?.breed ? ` · ${b.pet.breed}` : ''} · ` : ''}{t.age(ageOf(b.birthDate).months)} · {shortDate(new Date(b.birthDate + 'T12:00'))}
                </span>
              </span>
              <PencilIcon className="text-muted-foreground size-4" />
            </button>
          </li>
        ))}
      </ul>
      <Dialog open={!!editing} onOpenChange={(o) => { if (!o) setEditing(null); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>{editing === 'new' ? t.hub.settings.addBaby : editing?.name}</DialogTitle><DialogDescription className="sr-only">{t.hub.settings.babies}</DialogDescription></DialogHeader>
          {editing && <MemberForm key={editing === 'new' ? 'new' : editing.id} initial={editing === 'new' ? undefined : editing} submitLabel={t.common.save} onSubmit={save} />}
          {editing && editing !== 'new' && (babies?.length ?? 0) > 1 && (
            <Confirm title={t.hub.settings.deleteBabyTitle(editing.name)} body={t.hub.settings.deleteBabyBody} action={t.hub.settings.deleteBaby} onConfirm={() => remove(editing)}>
              <Button variant="ghost" className="text-destructive"><Trash2Icon /> {t.hub.settings.deleteBaby}</Button>
            </Confirm>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

const AVATAR = ['bg-feed', 'bg-sleep', 'bg-diaper', 'bg-growth', 'bg-pump', 'bg-milestone'];
export function BabyAvatar({ baby, className }: { baby: Baby; className?: string }) {
  let h = 0;
  for (const c of baby.id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const mark = isPet(baby) ? { dog: '🐶', cat: '🐱', other: '🐾' }[baby.pet?.species ?? 'other'] : baby.name.slice(0, 1).toUpperCase();
  return <span className={cn('grid size-10 shrink-0 place-items-center rounded-full font-bold text-white', AVATAR[h % AVATAR.length], className)}>{mark}</span>;
}

// ---------- smart insights ----------
function SmartPage({ s, features }: { s: Session; features: ServerFeatures }) {
  const t = useT();
  const { babies } = useBabies();
  const settings = s.me.settings;
  const toggle = async (on: boolean) => {
    if (!settings) return;
    try { await api.saveSettings({ ...settings, ai: on }); await s.refresh(); } catch (e) { toast.error(errorText(e)); }
  };
  return (
    <div className="grid gap-6">
      <Back />
      <PageTitle title={t.hub.settings.smart} sub={t.hub.settings.smartBody} />
      <Card>
        {settings?.ai ? (
          <>
            <label className="flex items-center justify-between gap-3 font-semibold">
              {t.hub.settings.smartOn}
              <Switch checked onCheckedChange={(v) => void toggle(v)} />
            </label>
            {features.aiProvider && <p className="text-muted-foreground text-sm">{t.hub.settings.smartProvider(features.aiProvider)}</p>}
            <ul className="text-muted-foreground grid list-disc gap-1.5 ps-5 text-sm">{t.hub.insights.consent.map((c) => <li key={c}>{c}</li>)}{babies?.some(isPet) && <li>{t.hub.pets.insights.consentPets}</li>}</ul>
          </>
        ) : <InsightOffer s={s} features={features} />}
      </Card>
    </div>
  );
}

// ---------- data ----------
function DataPage(_: { s: Session }) {
  const t = useT();
  const nuke = async () => {
    try { await api.deleteFamily(); await forgetDevice(); resetCare(); location.href = '/'; } catch (e) { toast.error(errorText(e)); }
  };
  return (
    <div className="grid gap-6">
      <Back />
      <PageTitle title={t.hub.settings.data} />
      <Card>
        <div>
          <h2 className="font-bold">{t.hub.settings.export}</h2>
          <p className="text-muted-foreground mt-1 text-sm">{t.hub.settings.exportBody}</p>
        </div>
        <Button variant="outline" className="justify-self-start" asChild><a href="/api/export" download><DownloadIcon /> {t.hub.settings.export}</a></Button>
      </Card>
      <Card className="border-destructive/30">
        <h2 className="font-bold">{t.hub.settings.deleteFamily}</h2>
        <p className="text-muted-foreground text-sm">{t.hub.settings.deleteFamilyBody}</p>
        <Confirm title={t.hub.settings.deleteFamilyTitle} body={t.hub.settings.deleteFamilyBody} action={t.hub.settings.deleteFamilyAction} onConfirm={nuke}>
          <Button variant="destructive" className="justify-self-start"><Trash2Icon /> {t.hub.settings.deleteFamily}</Button>
        </Confirm>
      </Card>
    </div>
  );
}
