// Accounts: the welcome screen, signing up and in, two-step codes, recovery, and the first baby.
import {
  ArrowLeftIcon, CarIcon, CheckIcon, ChevronRightIcon, CopyIcon, DownloadIcon, LockIcon, MilkIcon, RulerIcon, SyringeIcon,
  TabletIcon, UserPlusIcon, VideoIcon,
} from 'lucide-react';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { PROVINCES, type BabyProfile, type Province, type Sex } from '../../shared/care';
import { PROVINCE_NAMES } from '../../shared/care-content';
import { CodeInput, Field, PasswordInput, Segmented } from '@/components/kit';
import { LanguageSwitch } from '@/components/language';
import { Logo } from '@/components/logo';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/select';
import { Checkbox } from '@/components/ui/checkbox';
import { Rich, useLang, useT } from '@/i18n';
import { api, ApiError, type Ticket } from '@/lib/api';
import { errorText, guessDeviceName } from '@/lib/device';
import { freshIdentity, loadIdentity } from '@/lib/identity';
import { cn } from '@/lib/utils';

/** Spends the sign-in ticket on this device. Reuses this device's key when it can (signing back in). */
export async function completeSignIn(baby?: BabyProfile): Promise<void> {
  const name = guessDeviceName('parent');
  let id = await loadIdentity();
  if (!id) id = await freshIdentity();
  try {
    await api.complete({ pub: id.pub, name, baby });
  } catch (e) {
    // The key here belongs to another device record (another account, or a baby screen): start fresh.
    if (!(e instanceof ApiError && e.status === 409)) throw e;
    id = await freshIdentity();
    await api.complete({ pub: id.pub, name, baby });
  }
}

export type AuthStep = 'welcome' | 'signup' | 'signin' | 'two-step' | 'recover' | 'baby' | 'finishing';

/**
 * Everything before the app: welcome, sign up or in, two-step, recovery code, first baby.
 * `onBabyScreen` and `onJoin` lead to the older flows (a baby screen; joining with a code).
 */
export function AuthFlow({ initial = 'welcome', notice, onBabyScreen, onJoin, google, exit }: {
  initial?: AuthStep; notice?: string; onBabyScreen?: () => void; onJoin?: () => void; google: boolean;
  /** Leaving from the first step (creating an account from inside the app). */
  exit?: () => void;
}) {
  const [step, setStep] = useState<AuthStep>(initial);
  const [recoveryCode, setRecoveryCode] = useState<string | null>(null);
  const [err, setErr] = useState('');

  /** After the password (and code), decide what's next from the ticket. */
  const next = async () => {
    setErr('');
    let tk: Ticket;
    try { tk = await api.ticket(); } catch (e) { setErr(errorText(e)); setStep('signin'); return; }
    if (tk.twoStep) { setStep('two-step'); return; }
    if (!tk.hasFamily) { setStep('baby'); return; }
    await finish();
  };

  const finish = async (baby?: BabyProfile) => {
    setStep('finishing');
    try {
      await completeSignIn(baby);
      location.replace('/');
    } catch (e) {
      setErr(errorText(e));
      setStep(baby ? 'baby' : 'signin');
    }
  };

  useEffect(() => { if (initial === 'finishing') void next(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (recoveryCode) return <RecoveryCodeScreen code={recoveryCode} onDone={() => { setRecoveryCode(null); void next(); }} />;
  switch (step) {
    case 'welcome': return <AuthWelcome notice={notice} google={google} go={setStep} onBabyScreen={onBabyScreen} onJoin={onJoin} />;
    case 'signup': return <SignUp google={google} back={exit ?? (() => setStep('welcome'))} signIn={() => setStep('signin')} onDone={setRecoveryCode} />;
    case 'signin': return <SignIn google={google} error={err} notice={notice} back={() => setStep('welcome')} signUp={() => setStep('signup')} recover={() => setStep('recover')} onDone={() => void next()} />;
    case 'two-step': return <TwoStep back={() => setStep('signin')} recover={() => setStep('recover')} onDone={() => void next()} />;
    case 'recover': return <Recover back={() => setStep('signin')} onDone={setRecoveryCode} />;
    case 'baby': return <FirstBaby error={err} onDone={(b) => void finish(b)} />;
    case 'finishing': return <Finishing error={err} retry={() => void next()} />;
  }
}

// ---------- layout ----------
const FEATURES = [
  { key: 'monitor', icon: VideoIcon, tone: 'text-primary bg-primary/10' },
  { key: 'log', icon: MilkIcon, tone: 'text-feed bg-feed/12' },
  { key: 'growth', icon: RulerIcon, tone: 'text-growth bg-growth/12' },
  { key: 'vaccines', icon: SyringeIcon, tone: 'text-health bg-health/12' },
] as const;

/** Two columns on large screens (a calm brand panel and the form), one on phones. */
function AuthShell({ children, back }: { children: ReactNode; back?: () => void }) {
  const t = useT();
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden overflow-hidden bg-[oklch(0.25_0.06_275)] p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div aria-hidden className="pointer-events-none absolute -top-40 -end-40 size-[32rem] rounded-full bg-[oklch(0.55_0.2_285/0.35)] blur-3xl" />
        <div aria-hidden className="pointer-events-none absolute -bottom-48 -start-24 size-[28rem] rounded-full bg-[oklch(0.7_0.15_25/0.25)] blur-3xl" />
        <span className="relative inline-flex items-center gap-3 text-xl font-extrabold"><Logo className="size-10" /> {t.brand}</span>
        <div className="relative grid max-w-md gap-6">
          <h2 className="text-4xl leading-[1.1] font-extrabold tracking-tight">{t.hub.auth.headline}</h2>
          <ul className="grid gap-3">
            {FEATURES.map(({ key, icon: Icon }) => (
              <li key={key} className="flex items-center gap-3 text-lg font-semibold text-white/90">
                <span className="grid size-9 place-items-center rounded-xl bg-white/10"><Icon className="size-5" /></span>
                {t.hub.auth.features[key]}
              </li>
            ))}
          </ul>
        </div>
        <p className="relative flex max-w-md items-start gap-2 text-sm text-white/70"><LockIcon className="mt-0.5 size-4 shrink-0" /> {t.hub.auth.privacy}</p>
      </aside>
      <main className="mx-auto flex w-full max-w-md flex-col justify-center gap-7 px-5 py-10 pt-[max(2.5rem,env(safe-area-inset-top))]">
        {back && <Button variant="ghost" size="sm" className="-ms-2 self-start" onClick={back}><ArrowLeftIcon className="flip-rtl" /> {t.common.back}</Button>}
        {children}
      </main>
    </div>
  );
}

function Heading({ title, sub }: { title: string; sub?: string }) {
  return (
    <div className="grid gap-2">
      <h1 className="text-3xl leading-tight font-extrabold tracking-tight">{title}</h1>
      {sub && <p className="text-muted-foreground text-base">{sub}</p>}
    </div>
  );
}

function GoogleButton() {
  const t = useT();
  return (
    <Button variant="outline" size="lg" className="w-full" asChild>
      <a href="/auth/google/start?intent=signin">
        <svg viewBox="0 0 24 24" className="size-5" aria-hidden>
          <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.2-2.1 3.5-5.1 3.5-8.7Z" />
          <path fill="#34A853" d="M12 24c3.2 0 6-1.1 7.9-2.9l-3.9-3c-1 .7-2.4 1.1-4 1.1-3.1 0-5.7-2.1-6.6-4.9h-4v3.1A12 12 0 0 0 12 24Z" />
          <path fill="#FBBC05" d="M5.4 14.3a7.2 7.2 0 0 1 0-4.6V6.6h-4a12 12 0 0 0 0 10.8l4-3.1Z" />
          <path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.4 6.6l4 3.1C6.3 6.9 8.9 4.8 12 4.8Z" />
        </svg>
        {t.hub.auth.google}
      </a>
    </Button>
  );
}

function Or() {
  const t = useT();
  return (
    <div className="text-muted-foreground flex items-center gap-3 text-xs font-semibold uppercase">
      <span className="bg-border h-px flex-1" /> {t.hub.auth.or} <span className="bg-border h-px flex-1" />
    </div>
  );
}

function ErrorBox({ text }: { text: string }) {
  return text ? <Alert variant="destructive"><AlertDescription>{text}</AlertDescription></Alert> : null;
}

// ---------- welcome ----------
function AuthWelcome({ notice, google, go, onBabyScreen, onJoin }: {
  notice?: string; google: boolean; go: (s: AuthStep) => void; onBabyScreen?: () => void; onJoin?: () => void;
}) {
  const t = useT();
  return (
    <AuthShell>
      <div className="grid gap-5">
        <Logo className="size-14 lg:hidden" />
        <h1 className="text-[2.1rem] leading-[1.1] font-extrabold tracking-tight lg:hidden">{t.hub.auth.headline}</h1>
        <h1 className="hidden text-3xl font-extrabold tracking-tight lg:block">{t.brand}</h1>
        <p className="text-muted-foreground text-lg">{t.hub.auth.sub}</p>
        <div className="flex flex-wrap gap-2 lg:hidden">
          {FEATURES.map(({ key, icon: Icon, tone }) => (
            <span key={key} className="bg-card shadow-soft inline-flex items-center gap-2 rounded-full border py-1.5 ps-1.5 pe-3 text-sm font-semibold">
              <span className={cn('grid size-6 place-items-center rounded-full', tone)}><Icon className="size-3.5" /></span>
              {t.hub.auth.features[key]}
            </span>
          ))}
        </div>
      </div>
      {notice && <Alert variant="info"><AlertDescription>{notice}</AlertDescription></Alert>}
      <div className="grid gap-3">
        <Button size="xl" onClick={() => go('signup')}>{t.hub.auth.createAccount}</Button>
        <Button size="xl" variant="outline" onClick={() => go('signin')}>{t.hub.auth.signIn}</Button>
        {google && <GoogleButton />}
      </div>
      <Or />
      <div className="grid gap-2">
        {onBabyScreen && (
          <Row icon={<TabletIcon />} title={t.hub.auth.babyScreen} text={t.hub.auth.babyScreenHint} onClick={onBabyScreen} />
        )}
        {onJoin && <Row icon={<UserPlusIcon />} title={t.hub.auth.haveCode} onClick={onJoin} />}
        <Row icon={<CarIcon />} title={t.car.entry} text={t.car.entryHint} onClick={() => location.assign('/car')} />
      </div>
      <LanguageSwitch className="mx-auto w-full max-w-xs" />
    </AuthShell>
  );
}

function Row({ icon, title, text, onClick }: { icon: ReactNode; title: string; text?: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="hover:bg-accent focus-visible:ring-ring/50 flex w-full items-center gap-3 rounded-2xl p-3 text-start transition-colors outline-none focus-visible:ring-[3px]">
      <span className="bg-secondary text-secondary-foreground grid size-11 shrink-0 place-items-center rounded-xl [&_svg]:size-5">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block font-bold">{title}</span>
        {text && <span className="text-muted-foreground block text-sm">{text}</span>}
      </span>
      <ChevronRightIcon className="flip-rtl text-muted-foreground size-5" />
    </button>
  );
}

// ---------- sign up / in ----------
function SignUp({ google, back, signIn, onDone }: { google: boolean; back: () => void; signIn: () => void; onDone: (code: string) => void }) {
  const t = useT();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try { onDone((await api.signup({ name: name.trim(), email: email.trim(), password })).recoveryCode); }
    catch (ex) { setErr(errorText(ex)); setBusy(false); }
  };
  return (
    <AuthShell back={back}>
      <Heading title={t.hub.auth.signupTitle} sub={t.hub.auth.signupSub} />
      {google && <><GoogleButton /><Or /></>}
      <form onSubmit={submit} className="grid gap-4">
        <Field label={t.hub.auth.name} htmlFor="name">
          <Input id="name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="given-name" placeholder={t.hub.auth.namePlaceholder} maxLength={40} required autoFocus />
        </Field>
        <Field label={t.hub.auth.email} htmlFor="email">
          <Input id="email" type="email" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" maxLength={254} required spellCheck={false} />
        </Field>
        <Field label={t.hub.auth.password} htmlFor="password" help={t.hub.auth.passwordHint}>
          <PasswordInput id="password" value={password} onChange={setPassword} autoComplete="new-password" />
        </Field>
        <ErrorBox text={err} />
        <Button size="xl" type="submit" disabled={busy}>{busy ? t.hub.auth.creating : t.hub.auth.create}</Button>
      </form>
      <p className="text-muted-foreground text-center">
        {t.hub.auth.haveAccount} <button type="button" className="text-primary font-bold hover:underline" onClick={signIn}>{t.hub.auth.signIn}</button>
      </p>
    </AuthShell>
  );
}

function SignIn({ google, error, notice, back, signUp, recover, onDone }: {
  google: boolean; error?: string; notice?: string; back: () => void; signUp: () => void; recover: () => void; onDone: () => void;
}) {
  const t = useT();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(error ?? '');
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try { await api.login({ email: email.trim(), password }); onDone(); }
    catch (ex) { setErr(errorText(ex)); setBusy(false); }
  };
  return (
    <AuthShell back={back}>
      <Heading title={t.hub.auth.signinTitle} sub={t.hub.auth.signinSub} />
      {notice && <Alert variant="info"><AlertDescription>{notice}</AlertDescription></Alert>}
      {google && <><GoogleButton /><Or /></>}
      <form onSubmit={submit} className="grid gap-4">
        <Field label={t.hub.auth.email} htmlFor="email">
          <Input id="email" type="email" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" maxLength={254} required autoFocus spellCheck={false} />
        </Field>
        <Field label={t.hub.auth.password} htmlFor="password">
          <PasswordInput id="password" value={password} onChange={setPassword} autoComplete="current-password" />
        </Field>
        <button type="button" className="text-primary -mt-1 justify-self-start text-sm font-bold hover:underline" onClick={recover}>{t.hub.auth.forgot}</button>
        <ErrorBox text={err} />
        <Button size="xl" type="submit" disabled={busy}>{busy ? t.hub.auth.signingIn : t.hub.auth.signIn}</Button>
      </form>
      <p className="text-muted-foreground text-center">
        {t.hub.auth.noAccount} <button type="button" className="text-primary font-bold hover:underline" onClick={signUp}>{t.hub.auth.createAccount}</button>
      </p>
    </AuthShell>
  );
}

function TwoStep({ back, recover, onDone }: { back: () => void; recover: () => void; onDone: () => void }) {
  const t = useT();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (code.length !== 6 || busy) return;
    setBusy(true);
    setErr('');
    try { await api.twoStep(code); onDone(); }
    catch (ex) { setErr(errorText(ex)); setCode(''); setBusy(false); }
  };
  useEffect(() => { if (code.length === 6) void submit(); }, [code]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <AuthShell back={back}>
      <Heading title={t.hub.auth.twoStepTitle} sub={t.hub.auth.twoStepBody} />
      <form onSubmit={submit} className="grid gap-4">
        <Field label={t.hub.auth.code} htmlFor="code"><CodeInput id="code" value={code} onChange={setCode} autoFocus /></Field>
        <ErrorBox text={err} />
        <Button size="xl" type="submit" disabled={busy || code.length !== 6}>{t.hub.auth.verify}</Button>
      </form>
      <button type="button" className="text-primary text-center text-sm font-bold hover:underline" onClick={recover}>{t.hub.auth.lostPhone}</button>
    </AuthShell>
  );
}

function Recover({ back, onDone }: { back: () => void; onDone: (code: string) => void }) {
  const t = useT();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try { onDone((await api.recover({ email: email.trim(), recoveryCode: code.trim(), password })).recoveryCode); }
    catch (ex) { setErr(errorText(ex)); setBusy(false); }
  };
  return (
    <AuthShell back={back}>
      <Heading title={t.hub.auth.recoverTitle} sub={t.hub.auth.recoverBody} />
      <form onSubmit={submit} className="grid gap-4">
        <Field label={t.hub.auth.email} htmlFor="email">
          <Input id="email" type="email" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" required spellCheck={false} />
        </Field>
        <Field label={t.hub.auth.recoveryCode} htmlFor="rc">
          <Input id="rc" dir="ltr" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} autoComplete="off" spellCheck={false} className="font-mono tracking-wider" placeholder="XXXXX-XXXXX-XXXXX-XXXXX" required maxLength={40} />
        </Field>
        <Field label={t.hub.auth.newPassword} htmlFor="password" help={t.hub.auth.passwordHint}>
          <PasswordInput id="password" value={password} onChange={setPassword} autoComplete="new-password" />
        </Field>
        <ErrorBox text={err} />
        <Button size="xl" type="submit" disabled={busy}>{t.hub.auth.reset}</Button>
      </form>
    </AuthShell>
  );
}

/** Shows a new recovery code once. The person must say they saved it before going on. */
export function RecoveryCodeScreen({ code, onDone, inline }: { code: string; onDone: () => void; inline?: boolean }) {
  const t = useT();
  const [saved, setSaved] = useState(false);
  const body = (
    <div className="grid gap-6">
      <Heading title={t.hub.auth.codeTitle} sub={t.hub.auth.codeBody} />
      <RecoveryCodeBox code={code} />
      <label className="flex cursor-pointer items-start gap-3 text-base font-semibold">
        <Checkbox checked={saved} onCheckedChange={(v) => setSaved(v === true)} className="mt-0.5" />
        {t.hub.auth.savedIt}
      </label>
      <Button size="xl" disabled={!saved} onClick={onDone}>{t.common.continue}</Button>
    </div>
  );
  return inline ? body : <AuthShell>{body}</AuthShell>;
}

export function RecoveryCodeBox({ code }: { code: string }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(code); setCopied(true); setTimeout(() => setCopied(false), 2500); } catch { /* the code is on screen */ }
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob([t.hub.auth.codeFile(code)], { type: 'text/plain' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'peekaboo-recovery-code.txt';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <div className="bg-muted grid gap-3 rounded-2xl border border-dashed p-5">
      <p className="text-center font-mono text-xl font-bold tracking-wider break-all select-all" dir="ltr">{code}</p>
      <div className="grid grid-cols-2 gap-2">
        <Button variant="outline" onClick={() => void copy()}>{copied ? <CheckIcon /> : <CopyIcon />} {copied ? t.hub.auth.copied : t.hub.auth.copy}</Button>
        <Button variant="outline" onClick={download}><DownloadIcon /> {t.hub.auth.saveFile}</Button>
      </div>
    </div>
  );
}

// ---------- the first baby ----------
function FirstBaby({ error, onDone }: { error?: string; onDone: (b: BabyProfile) => void }) {
  const t = useT();
  return (
    <AuthShell>
      <Heading title={t.hub.auth.babyTitle} sub={t.hub.auth.babySub} />
      <ErrorBox text={error ?? ''} />
      <BabyForm submitLabel={t.hub.auth.start} onSubmit={async (b) => onDone(b)} />
    </AuthShell>
  );
}

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** A baby's profile: used for the first baby, adding another, and editing. */
export function BabyForm({ initial, submitLabel, onSubmit }: { initial?: BabyProfile; submitLabel: string; onSubmit: (b: BabyProfile) => Promise<void> }) {
  const t = useT();
  const lang = useLang();
  const [name, setName] = useState(initial?.name ?? '');
  const [birthDate, setBirthDate] = useState(initial?.birthDate ?? '');
  const [sex, setSex] = useState<Sex | 'none'>(initial ? initial.sex ?? 'none' : 'none');
  const [province, setProvince] = useState<Province | ''>(initial ? initial.province ?? '' : '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try { await onSubmit({ name: name.trim(), birthDate, sex: sex === 'none' ? null : sex, province: province || null }); }
    catch (ex) { setErr(errorText(ex)); }
    setBusy(false);
  };
  return (
    <form onSubmit={submit} className="grid gap-5">
      <Field label={t.hub.auth.babyName} htmlFor="bname">
        <Input id="bname" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} required autoComplete="off" />
      </Field>
      <Field label={t.hub.auth.birthDate} htmlFor="bdate">
        <Input id="bdate" type="date" value={birthDate} onChange={(e) => setBirthDate(e.target.value)} min="2015-01-01" max={today()} required />
      </Field>
      <Field label={t.hub.auth.sex} help={t.hub.auth.sexHelp}>
        <Segmented label={t.hub.auth.sex} value={sex} onChange={setSex} options={[
          { value: 'girl', label: t.hub.auth.girl }, { value: 'boy', label: t.hub.auth.boy }, { value: 'none', label: t.hub.auth.notSay },
        ]} />
      </Field>
      <Field label={t.hub.auth.province} htmlFor="prov" help={t.hub.auth.provinceHelp}>
        <NativeSelect id="prov" value={province} onChange={(e) => setProvince(e.target.value as Province | '')}>
          <option value="">{t.hub.auth.noProvince}</option>
          {PROVINCES.map((p) => <option key={p} value={p}>{PROVINCE_NAMES[p][lang]}</option>)}
        </NativeSelect>
      </Field>
      <ErrorBox text={err} />
      <Button size="xl" type="submit" disabled={busy}>{submitLabel}</Button>
    </form>
  );
}

function Finishing({ error, retry }: { error: string; retry: () => void }) {
  const t = useT();
  return (
    <AuthShell>
      {error ? (
        <>
          <ErrorBox text={error} />
          <Button size="lg" onClick={retry}>{t.notices.tryAgain}</Button>
        </>
      ) : (
        <div className="grid justify-items-center gap-4 text-center">
          <div className="boot-spinner" aria-hidden />
          <p className="text-lg font-bold">{t.hub.auth.finishing}</p>
          <p className="text-muted-foreground"><Rich text={t.welcome.privacy} /></p>
        </div>
      )}
    </AuthShell>
  );
}
