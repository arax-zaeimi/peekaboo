import { ArrowLeftIcon, CheckCircle2Icon, KeyboardIcon, Loader2Icon, ShieldCheckIcon, TabletIcon, UserPlusIcon } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { formatCode, inviteKeys, normalizeCode } from '../../shared/crypto';
import type { MeResponse } from '../../shared/protocol';
import { Centered } from '@/components/page';
import { Scanner } from '@/components/scanner';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Rich, t as msg, useT } from '@/i18n';
import { api } from '@/lib/api';
import { errorText, guessDeviceName } from '@/lib/device';
import { adoptionCode, approveClaim, canAdopt, createInvite, joinFamily, moveToFamily, openInvite, reviewClaims, vouch, type OpenedInvite } from '@/lib/identity';
import { prefs } from '@/lib/prefs';
import type { Session } from '@/lib/session';
import { Waiting } from './notices';

type Step =
  | { k: 'scan'; error?: string }
  | { k: 'checking' }
  | { k: 'join'; inv: OpenedInvite }
  | { k: 'waiting'; inv: OpenedInvite }
  | { k: 'adopt'; inv: OpenedInvite }
  | { k: 'move'; inv: OpenedInvite }
  | { k: 'adopting'; inv: OpenedInvite }
  | { k: 'adopted'; name: string }
  | { k: 'same' }
  | { k: 'other' };

/**
 * Connects this device using a code: scanned from the baby screen, typed, or from an invite link.
 * `me`/`session` are set when this device is already in a family (a parent adding a baby screen).
 */
export function Connect({ code, me, session, back }: { code?: string; me: MeResponse | null; session?: Session; back?: () => void }) {
  const t = useT();
  const [step, setStep] = useState<Step>(code ? { k: 'checking' } : { k: 'scan' });
  const failed = useRef(new Set<string>());
  const busy = useRef(false);

  const check = async (raw: string) => {
    const c = normalizeCode(raw);
    if (!c) { setStep({ k: 'scan', error: msg().connect.badCode }); return; }
    if (busy.current || failed.current.has(c)) return;
    busy.current = true;
    setStep({ k: 'checking' });
    try {
      const inv = await openInvite(c);
      if (!me) setStep({ k: 'join', inv });
      else if (inv.info.familyId === me.device.familyId) {
        // A parent phone the baby screen doesn't know yet (signed in with an account): the code
        // proves it's in the room, and the baby screen vouches for it in turn.
        if (session && me.device.role === 'parent' && inv.info.inviterRole === 'baby' && inv.info.role === 'parent') {
          await vouch(inv, session.identity).catch(() => {});
          void session.refresh();
        }
        setStep({ k: 'same' });
      }
      else if (me.device.role === 'parent' && session && canAdopt(inv)) setStep({ k: 'adopt', inv });
      // A parent of another family was invited as a parent: offer to move into that family.
      else if (me.device.role === 'parent' && me.device.approved && session && inv.info.role === 'parent') setStep({ k: 'move', inv });
      else setStep({ k: 'other' });
    } catch (e) {
      failed.current.add(c);
      setStep({ k: 'scan', error: errorText(e) });
    } finally {
      busy.current = false;
    }
  };

  useEffect(() => { if (code) void check(code); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  switch (step.k) {
    case 'checking':
      return <Centered className="items-center text-center"><Loader2Icon className="text-primary size-12 animate-spin" /><p className="text-lg font-bold">{t.connect.checking}</p></Centered>;
    case 'join': return <JoinForm inv={step.inv} onJoined={() => setStep({ k: 'waiting', inv: step.inv })} cancel={() => setStep({ k: 'scan' })} />;
    case 'waiting': return <Waiting who={{ name: step.inv.info.inviterName, role: step.inv.info.inviterRole }} />;
    case 'adopt': return <AdoptForm inv={step.inv} session={session!} onStart={() => setStep({ k: 'adopting', inv: step.inv })} onDone={(name) => setStep({ k: 'adopted', name })} onError={(error) => setStep({ k: 'scan', error })} />;
    case 'move': return <MoveForm inv={step.inv} me={me!} session={session!} onMoved={() => setStep({ k: 'waiting', inv: step.inv })} />;
    case 'adopting':
      return (
        <Centered className="items-center text-center">
          <Loader2Icon className="text-primary size-12 animate-spin" />
          <h1 className="text-2xl font-extrabold">{t.connect.adding(step.inv.info.inviterName)}</h1>
          <p className="text-muted-foreground">{t.connect.keepOpen}</p>
        </Centered>
      );
    case 'adopted':
      return (
        <Centered className="items-center text-center">
          <CheckCircle2Icon className="text-success size-14" />
          <h1 className="text-2xl font-extrabold">{t.connect.adopted(step.name)}</h1>
          {/* The address is already "/", so changing only the hash would not reload into the app. */}
          <Button size="lg" onClick={() => { location.replace('/#home'); location.reload(); }}>{t.common.done}</Button>
        </Centered>
      );
    case 'same':
      return (
        <Centered className="text-center">
          <CheckCircle2Icon className="text-success mx-auto size-14" />
          <h1 className="text-2xl font-extrabold">{t.connect.sameTitle}</h1>
          <p className="text-muted-foreground">{t.connect.sameBody}</p>
          <Button size="lg" onClick={() => { location.replace('/#monitor'); location.reload(); }}>{t.common.openApp}</Button>
        </Centered>
      );
    case 'other':
      return (
        <Centered className="text-center">
          <h1 className="text-2xl font-extrabold">{t.connect.otherTitle}</h1>
          <p className="text-muted-foreground">
            {me?.device.role === 'baby' ? t.connect.otherBaby : t.connect.otherParent}
          </p>
          <Button size="lg" asChild><a href="/">{t.common.openApp}</a></Button>
        </Centered>
      );
    case 'scan':
      return <ScanStep error={step.error} onCode={(c) => void check(c)} back={back} adding={!!session} ignore={failed.current} />;
  }
}

function ScanStep({ error, onCode, back, adding, ignore }: { error?: string; onCode: (c: string) => void; back?: () => void; adding: boolean; ignore: Set<string> }) {
  const t = useT();
  const [typed, setTyped] = useState('');
  const [typing, setTyping] = useState(false);
  const submit = (e: FormEvent) => { e.preventDefault(); onCode(typed); };
  return (
    <Centered className="justify-start">
      {back && <Button variant="ghost" size="sm" className="self-start" onClick={back}><ArrowLeftIcon className="flip-rtl" /> {t.common.back}</Button>}
      <div>
        <h1 className="text-3xl font-extrabold tracking-tight">{adding ? t.connect.scanNewTitle : t.connect.scanTitle}</h1>
        <ol className="text-muted-foreground mt-3 grid list-decimal gap-1.5 ps-5">
          <li><Rich text={t.connect.step1(location.host, adding)} /></li>
          <li><Rich text={t.connect.step2} /></li>
          <li>{t.connect.step3}</li>
        </ol>
      </div>
      <Scanner onCode={onCode} ignore={ignore} />
      {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
      {typing ? (
        <form onSubmit={submit} className="grid gap-2">
          <Label htmlFor="code">{t.connect.codeLabel}</Label>
          <div className="flex gap-2">
            <Input
              id="code" dir="ltr" value={typed} placeholder="XXXX-XXXX-XXXX" autoCapitalize="characters" autoComplete="one-time-code" spellCheck={false}
              className="font-mono text-lg tracking-widest uppercase"
              onChange={(e) => { const r = e.target.value.toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 12); setTyped(r.match(/.{1,4}/g)?.join('-') ?? ''); }}
            />
            <Button type="submit">{t.common.continue}</Button>
          </div>
        </form>
      ) : (
        <Button variant="outline" onClick={() => setTyping(true)}><KeyboardIcon /> {t.connect.typeInstead}</Button>
      )}
      {!adding && <p className="text-muted-foreground text-center text-sm">{t.connect.linkHint}</p>}
    </Centered>
  );
}

function JoinForm({ inv, onJoined, cancel }: { inv: OpenedInvite; onJoined: () => void; cancel: () => void }) {
  const t = useT();
  const role = inv.info.role;
  const [name, setName] = useState(guessDeviceName(role));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const fromBaby = inv.info.inviterRole === 'baby';
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      await joinFamily(inv, name.trim() || guessDeviceName(role));
      prefs.set('justJoined', true);
      onJoined();
    } catch (ex) { setErr(errorText(ex)); setBusy(false); }
  };
  return (
    <Centered>
      <div className="text-success flex items-center gap-2 font-bold"><ShieldCheckIcon className="size-5" /> {t.connect.verified}</div>
      <div>
        <h1 className="text-3xl font-extrabold tracking-tight">
          {role === 'baby' ? t.connect.joinBabyTitle : fromBaby ? t.connect.watchTitle(inv.info.inviterName) : t.connect.invitedTitle(inv.info.inviterName)}
        </h1>
        <p className="text-muted-foreground mt-2">
          {role === 'baby' ? t.connect.joinBabyBody : t.connect.joinParentBody}
        </p>
      </div>
      <form onSubmit={submit} className="grid gap-4">
        <div className="grid gap-2">
          <Label htmlFor="devname">{t.connect.nameDevice}</Label>
          <Input id="devname" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoComplete="off" required />
          <p className="text-muted-foreground text-sm">{t.connect.nameHelp}</p>
        </div>
        {err && <Alert variant="destructive"><AlertDescription>{err}</AlertDescription></Alert>}
        <Button size="xl" type="submit" disabled={busy}>{busy ? t.connect.connectingButton : t.connect.connect}</Button>
        <Button variant="ghost" type="button" onClick={cancel}>{t.common.cancel}</Button>
      </form>
    </Centered>
  );
}

/**
 * A parent scanned a new baby screen that has no parents yet: bring it into this family.
 * This device makes an invite from a code derived from the one the baby screen shows, so only
 * the baby screen (which knows its own code) can use it, and this device approves it at once.
 */
function AdoptForm({ inv, session, onStart, onDone, onError }: {
  inv: OpenedInvite; session: Session; onStart: () => void; onDone: (name: string) => void; onError: (e: string) => void;
}) {
  const t = useT();
  const go = async () => {
    onStart();
    try {
      const before = new Set(session.devices.map((d) => d.id));
      const mine = await createInvite(session.familyId, session.devices, 'baby', { code: adoptionCode(inv.code), auto: true });
      await api.adopt((await inviteKeys(inv.code)).lookupId);
      // Approve the baby screen when it claims the invite (another part of the app may get there
      // first), and finish once it shows up in the family as a trusted device.
      for (const until = Date.now() + 60_000; Date.now() < until;) {
        await new Promise((r) => setTimeout(r, 1500));
        for (const r of await reviewClaims().catch(() => [])) {
          if (r.claim.lookupId === mine.lookupId && r.verified) await approveClaim(session.identity, session.familyId, r.claim).catch(() => {});
        }
        await session.refresh();
        const added = session.devices.find((d) => !before.has(d.id) && d.role === 'baby' && d.trusted);
        if (added) { onDone(added.name); return; }
      }
      onError(msg().connect.adoptTimeout);
    } catch (e) {
      onError(errorText(e));
    }
  };
  return (
    <Centered>
      <Card>
        <CardContent className="grid gap-4 text-center">
          <span className="bg-secondary mx-auto grid size-16 place-items-center rounded-2xl"><TabletIcon className="size-8" /></span>
          <h1 className="text-2xl font-extrabold">{t.connect.adoptTitle(inv.info.inviterName)}</h1>
          <p className="text-muted-foreground">{t.connect.adoptBody}</p>
          <Button size="xl" onClick={() => void go()}><UserPlusIcon /> {t.connect.adoptButton}</Button>
          <Button variant="ghost" asChild><a href="/">{t.common.cancel}</a></Button>
        </CardContent>
      </Card>
      <p className="text-muted-foreground text-center text-sm">{t.connect.codeLine(formatCode(inv.code))}</p>
    </Centered>
  );
}

/**
 * A parent who already has a family of their own opened another family's invite. Say plainly
 * what joining means before anything happens: their account moves, and what comes along.
 */
function MoveForm({ inv, me, session, onMoved }: { inv: OpenedInvite; me: MeResponse; session: Session; onMoved: () => void }) {
  const t = useT();
  const [plan, setPlan] = useState<{ alone: boolean; babies: string[]; screens: string[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const who = inv.info.inviterName;
  useEffect(() => { api.leavePreview().then(setPlan).catch((e) => setErr(errorText(e))); }, []);
  const go = async () => {
    setBusy(true);
    setErr('');
    try {
      await moveToFamily(inv, me.device.name);
      // The old device goes away once the move is approved; its session must not react to that
      // (it would wipe the new key).
      session.close();
      prefs.set('justJoined', true);
      onMoved();
    } catch (e) { setErr(errorText(e)); setBusy(false); }
  };
  const list = (xs: string[]) => xs.join(msg().watch.listJoin);
  return (
    <Centered>
      <div className="text-success flex items-center gap-2 font-bold"><ShieldCheckIcon className="size-5" /> {t.connect.verified}</div>
      <div>
        <h1 className="text-3xl font-extrabold tracking-tight">{t.connect.moveTitle}</h1>
        <p className="text-muted-foreground mt-2"><Rich text={t.connect.moveBody(who)} /></p>
      </div>
      {plan && (
        <ul className="bg-card shadow-soft grid list-disc gap-2 rounded-2xl border p-5 ps-9 text-sm">
          {plan.alone && plan.babies.length > 0 && <li>{t.connect.moveBabies(list(plan.babies))}</li>}
          {!plan.alone && <li>{t.connect.moveStays}</li>}
          {plan.alone && plan.screens.length > 0 && <li>{t.connect.moveScreens(list(plan.screens))}</li>}
          <li><Rich text={t.connect.moveApproval(who)} /></li>
        </ul>
      )}
      {err && <Alert variant="destructive"><AlertDescription>{err}</AlertDescription></Alert>}
      <Button size="xl" onClick={() => void go()} disabled={busy || !plan}>{busy ? t.connect.connectingButton : <><UserPlusIcon /> {t.connect.moveButton}</>}</Button>
      <Button variant="ghost" asChild><a href="/">{t.connect.moveStay}</a></Button>
    </Centered>
  );
}
