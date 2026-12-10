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
import { api } from '@/lib/api';
import { errorText, guessDeviceName } from '@/lib/device';
import { adoptionCode, approveClaim, canAdopt, createInvite, joinFamily, openInvite, reviewClaims, type OpenedInvite } from '@/lib/identity';
import { prefs } from '@/lib/prefs';
import type { Session } from '@/lib/session';
import { Waiting } from './notices';

type Step =
  | { k: 'scan'; error?: string }
  | { k: 'checking' }
  | { k: 'join'; inv: OpenedInvite }
  | { k: 'waiting'; inv: OpenedInvite }
  | { k: 'adopt'; inv: OpenedInvite }
  | { k: 'adopting'; inv: OpenedInvite }
  | { k: 'adopted'; name: string }
  | { k: 'same' }
  | { k: 'other' };

/**
 * Connects this device using a code: scanned from the baby screen, typed, or from an invite link.
 * `me`/`session` are set when this device is already in a family (a parent adding a baby screen).
 */
export function Connect({ code, me, session, back }: { code?: string; me: MeResponse | null; session?: Session; back?: () => void }) {
  const [step, setStep] = useState<Step>(code ? { k: 'checking' } : { k: 'scan' });
  const failed = useRef(new Set<string>());
  const busy = useRef(false);

  const check = async (raw: string) => {
    const c = normalizeCode(raw);
    if (!c) { setStep({ k: 'scan', error: 'That code doesn’t look right. It has 12 letters and numbers.' }); return; }
    if (busy.current || failed.current.has(c)) return;
    busy.current = true;
    setStep({ k: 'checking' });
    try {
      const inv = await openInvite(c);
      if (!me) setStep({ k: 'join', inv });
      else if (inv.info.familyId === me.device.familyId) setStep({ k: 'same' });
      else if (me.device.role === 'parent' && session && canAdopt(inv)) setStep({ k: 'adopt', inv });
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
      return <Centered className="items-center text-center"><Loader2Icon className="text-primary size-12 animate-spin" /><p className="text-lg font-bold">Checking the code…</p></Centered>;
    case 'join': return <JoinForm inv={step.inv} onJoined={() => setStep({ k: 'waiting', inv: step.inv })} cancel={() => setStep({ k: 'scan' })} />;
    case 'waiting': return <Waiting who={{ name: step.inv.info.inviterName, role: step.inv.info.inviterRole }} />;
    case 'adopt': return <AdoptForm inv={step.inv} session={session!} onStart={() => setStep({ k: 'adopting', inv: step.inv })} onDone={(name) => setStep({ k: 'adopted', name })} onError={(error) => setStep({ k: 'scan', error })} />;
    case 'adopting':
      return (
        <Centered className="items-center text-center">
          <Loader2Icon className="text-primary size-12 animate-spin" />
          <h1 className="text-2xl font-extrabold">Adding {step.inv.info.inviterName}…</h1>
          <p className="text-muted-foreground">Keep both screens open for a moment.</p>
        </Centered>
      );
    case 'adopted':
      return (
        <Centered className="items-center text-center">
          <CheckCircle2Icon className="text-success size-14" />
          <h1 className="text-2xl font-extrabold">{step.name} is in your family</h1>
          {/* The address is already "/", so changing only the hash would not reload into the app. */}
          <Button size="lg" onClick={() => { location.replace('/#home'); location.reload(); }}>Done</Button>
        </Centered>
      );
    case 'same':
      return (
        <Centered className="text-center">
          <CheckCircle2Icon className="text-success mx-auto size-14" />
          <h1 className="text-2xl font-extrabold">Already connected</h1>
          <p className="text-muted-foreground">This device is already part of that family.</p>
          <Button size="lg" asChild><a href="/">Open Peekaboo</a></Button>
        </Centered>
      );
    case 'other':
      return (
        <Centered className="text-center">
          <h1 className="text-2xl font-extrabold">This device belongs to another family</h1>
          <p className="text-muted-foreground">
            {me?.device.role === 'baby'
              ? 'A baby screen can’t scan codes. Scan this code with a parent’s phone instead.'
              : 'That baby screen already has its own parents. Ask one of them to invite you, or remove this device in Settings and scan again.'}
          </p>
          <Button size="lg" asChild><a href="/">Open Peekaboo</a></Button>
        </Centered>
      );
    case 'scan':
      return <ScanStep error={step.error} onCode={(c) => void check(c)} back={back} adding={!!session} ignore={failed.current} />;
  }
}

function ScanStep({ error, onCode, back, adding, ignore }: { error?: string; onCode: (c: string) => void; back?: () => void; adding: boolean; ignore: Set<string> }) {
  const [typed, setTyped] = useState('');
  const [typing, setTyping] = useState(false);
  const submit = (e: FormEvent) => { e.preventDefault(); onCode(typed); };
  return (
    <Centered className="justify-start">
      {back && <Button variant="ghost" size="sm" className="self-start" onClick={back}><ArrowLeftIcon /> Back</Button>}
      <div>
        <h1 className="text-3xl font-extrabold tracking-tight">{adding ? 'Scan the new baby screen' : 'Scan the baby screen'}</h1>
        <ol className="text-muted-foreground mt-3 grid list-decimal gap-1.5 pl-5">
          <li>On the baby’s tablet, open <strong className="text-foreground">{location.host}</strong>{adding ? ', tap ' : ' and start it (tap '}<strong className="text-foreground">This is the baby’s screen</strong>{adding ? ' and Start.' : ').'}</li>
          <li>On the baby screen, <strong className="text-foreground">press and hold</strong> the round button in the top corner. Its code appears.</li>
          <li>Point this phone at the code.</li>
        </ol>
      </div>
      <Scanner onCode={onCode} ignore={ignore} />
      {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
      {typing ? (
        <form onSubmit={submit} className="grid gap-2">
          <Label htmlFor="code">Code shown under the picture</Label>
          <div className="flex gap-2">
            <Input
              id="code" value={typed} placeholder="XXXX-XXXX-XXXX" autoCapitalize="characters" autoComplete="one-time-code" spellCheck={false}
              className="font-mono text-lg tracking-widest uppercase"
              onChange={(e) => { const r = e.target.value.toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 12); setTyped(r.match(/.{1,4}/g)?.join('-') ?? ''); }}
            />
            <Button type="submit">Continue</Button>
          </div>
        </form>
      ) : (
        <Button variant="outline" onClick={() => setTyping(true)}><KeyboardIcon /> Type the code instead</Button>
      )}
      {!adding && <p className="text-muted-foreground text-center text-sm">Got an invite link from another parent? Just open it on this phone.</p>}
    </Centered>
  );
}

function JoinForm({ inv, onJoined, cancel }: { inv: OpenedInvite; onJoined: () => void; cancel: () => void }) {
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
      <div className="text-success flex items-center gap-2 font-bold"><ShieldCheckIcon className="size-5" /> Code verified</div>
      <div>
        <h1 className="text-3xl font-extrabold tracking-tight">
          {role === 'baby' ? 'Make this the baby screen' : fromBaby ? `Watch ${inv.info.inviterName}` : `${inv.info.inviterName} invited you`}
        </h1>
        <p className="text-muted-foreground mt-2">
          {role === 'baby'
            ? 'Your family’s parent devices will be able to see and hear this device’s camera and choose what it shows.'
            : 'You’ll be able to watch your baby, talk to them and choose what the baby screen shows, together with the other parents.'}
        </p>
      </div>
      <form onSubmit={submit} className="grid gap-4">
        <div className="grid gap-2">
          <Label htmlFor="devname">Name this device</Label>
          <Input id="devname" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoComplete="off" required />
          <p className="text-muted-foreground text-sm">For example “Dad’s phone”. The family sees this name.</p>
        </div>
        {err && <Alert variant="destructive"><AlertDescription>{err}</AlertDescription></Alert>}
        <Button size="xl" type="submit" disabled={busy}>{busy ? 'Connecting…' : 'Connect'}</Button>
        <Button variant="ghost" type="button" onClick={cancel}>Cancel</Button>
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
      onError('The baby screen didn’t answer. Keep its code on screen and try again.');
    } catch (e) {
      onError(errorText(e));
    }
  };
  return (
    <Centered>
      <Card>
        <CardContent className="grid gap-4 text-center">
          <span className="bg-secondary mx-auto grid size-16 place-items-center rounded-2xl"><TabletIcon className="size-8" /></span>
          <h1 className="text-2xl font-extrabold">Add “{inv.info.inviterName}” to your family?</h1>
          <p className="text-muted-foreground">Every parent in your family will be able to watch it and choose what it shows.</p>
          <Button size="xl" onClick={() => void go()}><UserPlusIcon /> Add baby screen</Button>
          <Button variant="ghost" asChild><a href="/">Cancel</a></Button>
        </CardContent>
      </Card>
      <p className="text-muted-foreground text-center text-sm">Code {formatCode(inv.code)}</p>
    </Centered>
  );
}
