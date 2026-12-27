import { CarIcon, CheckCircle2Icon, EyeIcon, Loader2Icon, MoonIcon, PlayIcon, QrCodeIcon, SmartphoneIcon, SquareIcon, SunMediumIcon, UnplugIcon, Volume2Icon, XIcon } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { formatCode } from '../../shared/crypto';
import type { Mode } from '../../shared/protocol';
import { moving } from '@/app';
import { BabyEngine, prepareFromTap } from '@/baby/engine';
import { LanguageSwitch } from '@/components/language';
import { AgeSetting, AgeStepper } from '@/components/age-picker';
import { Brand } from '@/components/logo';
import { QrCode } from '@/components/qr-code';
import { toast } from '@/components/toaster';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/select';
import { Slider } from '@/components/ui/slider';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Rich, t as msg, useT } from '@/i18n';
import { api } from '@/lib/api';
import { mayWatch } from '@/lib/call';
import { clock, errorText } from '@/lib/device';
import { useNow, useSession } from '@/lib/hooks';
import { adoptionCode, approveClaim, cancelInvite, createInvite, forgetDevice, joinFamily, openInvite, reviewClaims } from '@/lib/identity';
import { prefs } from '@/lib/prefs';
import type { Session } from '@/lib/session';
import { cn } from '@/lib/utils';
import { SCREEN_TIME } from './welcome';

const HOLD_MS = 1800;

export function BabyScreen({ session }: { session: Session }) {
  const s = useSession(session);
  const [running, setRunning] = useState(() => prefs.get('running', false));
  const [startError, setStartError] = useState('');
  useAutoApprove(s);

  if (!running) {
    return <StartPage s={s} error={startError} onStart={() => { prepareFromTap(); setStartError(''); prefs.set('running', true); setRunning(true); }} />;
  }
  return (
    <Running
      s={s}
      onStop={(err) => { prefs.set('running', false); prefs.set('carStandby', undefined); setStartError(err ?? ''); setRunning(false); }}
    />
  );
}

/** The baby screen approves parents who used one of its codes (they had to be in the room to scan it). */
function useAutoApprove(s: Session) {
  useEffect(() => {
    const run = async () => {
      for (const r of await reviewClaims().catch(() => [])) {
        if (r.verified && r.auto) {
          await approveClaim(s.identity, s.familyId, r.claim)
            .then(() => toast.success(msg().approvals.connected(r.claim.device.name)))
            .catch(() => {});
          void s.refresh();
        }
      }
    };
    void run();
    return s.sig.on((m) => { if (m.t === 'invite-claimed') void run(); });
  }, [s]);
}

// ---------- start page (stopped, or the camera was blocked) ----------
function StartPage({ s, error, onStart }: { s: Session; error: string; onStart: () => void }) {
  const t = useT();
  const [months, setMonths] = useState(prefs.get('months', 2));
  const [limit, setLimit] = useState(String(prefs.get('limit', 20)));
  const parents = s.devices.filter((d) => d.role === 'parent' && d.trusted && s.online.has(d.id)).length;

  // Until Start is tapped there is no camera: tell a calling parent, so they see a clear message.
  useEffect(() => s.sig.on((m) => {
    if (m.t === 'signal' && m.data.k === 'offer' && mayWatch(s.trustedPeer(m.from))) {
      s.sig.send(m.from, { k: 'busy', session: m.data.session, reason: 'not-started' });
    }
  }), [s]);

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-6 px-5 py-10">
      <Brand />
      <div>
        <h1 className="text-3xl font-extrabold tracking-tight">{s.me.device.name}</h1>
        <p className="text-muted-foreground mt-2">{t.baby.placeIntro}</p>
      </div>
      <div className="grid gap-2">
        <Label>{t.babySetup.ageTitle}</Label>
        <AgeStepper months={months} onChange={(m) => { setMonths(m); prefs.set('months', m); }} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="limit">{t.babySetup.screenTime}</Label>
        <NativeSelect id="limit" value={limit} onChange={(e) => { setLimit(e.target.value); prefs.set('limit', Number(e.target.value)); }}>
          {SCREEN_TIME.map((v) => <option key={v} value={v}>{t.screenTime(v)}</option>)}
        </NativeSelect>
      </div>
      {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
      <Button size="xl" onClick={onStart}><PlayIcon /> {t.baby.start}</Button>
      <p className="text-muted-foreground text-center text-sm">
        {s.sig.up ? t.baby.parentsOnline(parents) : t.common.connecting}
      </p>
      <Button variant="ghost" className="text-muted-foreground" asChild><a href="/car"><CarIcon /> {t.car.entry}</a></Button>
      <DisconnectButton s={s} />
      <LanguageSwitch className="self-center" />
    </main>
  );
}

function DisconnectButton({ s, className }: { s: Session; className?: string }) {
  const t = useT();
  const remove = async () => {
    try {
      const alone = s.devices.every((d) => d.id === s.identity.id);
      if (alone) await api.deleteFamily(); else await api.remove(s.identity.id);
    } catch { /* removed anyway below */ }
    prefs.set('running', false);
    await forgetDevice();
    location.href = '/';
  };
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button variant="ghost" className={cn('text-muted-foreground', className)}><UnplugIcon /> {t.baby.disconnect}</Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t.baby.disconnectTitle}</AlertDialogTitle>
          <AlertDialogDescription>{t.baby.disconnectBody}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t.common.cancel}</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={() => void remove()}>{t.baby.disconnectAction}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

// ---------- running ----------
function Running({ s, onStop }: { s: Session; onStop: (error?: string) => void }) {
  const t = useT();
  const canvas = useRef<HTMLCanvasElement>(null);
  const selfVideo = useRef<HTMLVideoElement>(null);
  const parentVideo = useRef<HTMLVideoElement>(null);
  const voices = useRef<HTMLDivElement>(null);
  const engine = useRef<BabyEngine | null>(null);
  const [watching, setWatching] = useState<string[]>([]);
  const [, bump] = useState(0);
  const parents = s.devices.filter((d) => d.role === 'parent' && d.trusted);
  // With no parents yet, show the code straight away: that's how the first parent connects.
  const [panel, setPanel] = useState(() => parents.length === 0);
  const standby = prefs.get('carStandby', false);

  useEffect(() => {
    const e = new BabyEngine(s, { canvas: canvas.current!, selfVideo: selfVideo.current!, parentVideo: parentVideo.current!, voices: voices.current! }, {
      watchers: setWatching,
      changed: () => bump((n) => n + 1),
    });
    engine.current = e;
    let dead = false;
    e.start().catch((err: Error) => {
      if (dead) return;
      e.stop();
      onStop(window.isSecureContext
        ? msg().baby.cameraBlocked(err.message)
        : msg().baby.httpsOnly);
    });
    return () => { dead = true; e.stop(); engine.current = null; };
  }, [s]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { engine.current?.setPaused(panel); }, [panel]);

  // After an automatic restart there was no tap, so the browser keeps sound off until one.
  const [needsTap, setNeedsTap] = useState(false);
  useEffect(() => {
    const id = setInterval(() => setNeedsTap(engine.current?.sounds.ctx?.state === 'suspended'), 1000);
    return () => clearInterval(id);
  }, []);

  return (
    <div className="fixed inset-0 overflow-hidden bg-black select-none">
      <canvas ref={canvas} className="block size-full touch-none" />
      <video ref={parentVideo} playsInline autoPlay hidden className="absolute inset-0 size-full bg-black object-cover" />
      <video ref={selfVideo} playsInline autoPlay muted className="pointer-events-none absolute -left-[9999px] size-px opacity-0" />
      <div ref={voices} className="hidden" />
      {standby && !panel && (
        <p className="pointer-events-none absolute inset-x-0 bottom-6 px-6 text-center text-sm font-bold text-white/25">
          <CarIcon className="me-1.5 inline size-4" />{t.car.family.standbyOn}
        </p>
      )}
      {watching.length > 0 && <span title={t.baby.watchingDot} className="bg-success absolute start-4 top-4 size-3 rounded-full shadow-[0_0_0_3px_rgba(0,0,0,0.35)]" />}
      {needsTap && !panel && (
        <button
          type="button" onClick={() => engine.current?.sounds.unlock()}
          className="absolute bottom-6 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full bg-black/60 px-5 py-3 font-bold text-white backdrop-blur"
        >
          <Volume2Icon className="size-5" /> {t.baby.tapForSound}
        </button>
      )}
      <HoldButton onOpen={() => setPanel(true)} hint={parents.length === 0} />
      {panel && engine.current && <GrownUpPanel s={s} engine={engine.current} watching={watching} close={() => setPanel(false)} stop={() => onStop()} />}
    </div>
  );
}

/** A small round button grown-ups press and hold. A quick tap (a baby's) does nothing. */
function HoldButton({ onOpen, hint }: { onOpen: () => void; hint: boolean }) {
  const t = useT();
  const [holding, setHolding] = useState(false);
  const timer = useRef(0);
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => { ref.current?.style.setProperty('--hold-ms', `${HOLD_MS}ms`); }, []);
  const down = (e: React.PointerEvent) => {
    e.preventDefault();
    setHolding(true);
    timer.current = window.setTimeout(() => { setHolding(false); onOpen(); }, HOLD_MS);
  };
  const up = () => { clearTimeout(timer.current); setHolding(false); };
  return (
    <div className="absolute end-3 top-3 flex flex-col items-end gap-1 pt-[env(safe-area-inset-top)]">
      <button
        ref={ref} type="button" aria-label={t.baby.holdAria}
        className={cn('relative grid size-14 place-items-center rounded-full bg-white/15 text-white/80 backdrop-blur transition-colors', holding && 'holding bg-white/30')}
        onPointerDown={down} onPointerUp={up} onPointerLeave={up} onPointerCancel={up}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(); } }}
        onContextMenu={(e) => e.preventDefault()}
      >
        <QrCodeIcon className="size-6" />
        <svg viewBox="0 0 40 40" className="absolute inset-0 size-full -rotate-90" aria-hidden>
          <circle cx="20" cy="20" r="18" fill="none" stroke="white" strokeWidth="3" className="hold-ring" strokeLinecap="round" />
        </svg>
      </button>
      {hint && <span className="rounded-full bg-black/40 px-2 py-0.5 text-xs font-bold text-white/80">{t.baby.holdHint}</span>}
    </div>
  );
}

// ---------- grown-up panel ----------
interface ShownCode { code: string; lookupId: string; expiresAt: number }

function GrownUpPanel({ s, engine, watching, close, stop }: { s: Session; engine: BabyEngine; watching: string[]; close: () => void; stop: () => void }) {
  const t = useT();
  const [code, setCode] = useState<ShownCode | null>(null);
  const [err, setErr] = useState('');
  const [joining, setJoining] = useState<string | null>(null);
  const [, bump] = useState(0);
  const now = useNow(1000);
  const codeRef = useRef<ShownCode | null>(null);
  const parents = s.devices.filter((d) => d.role === 'parent');
  const st = engine.st;

  // A fresh code while the panel is open, renewed before it expires; withdrawn a little after closing
  // (so a parent who is still typing their name can finish).
  const make = useCallback(async () => {
    try {
      const c = await createInvite(s.familyId, s.devices, 'parent', { ttl: 'short', auto: true });
      const old = codeRef.current;
      codeRef.current = c;
      setCode(c);
      setErr('');
      if (old) setTimeout(() => void cancelInvite(old.lookupId), 120_000);
    } catch (e) { setErr(errorText(e)); }
  }, [s]);
  useEffect(() => {
    void make();
    const id = setInterval(() => void make(), 8 * 60_000);
    return () => {
      clearInterval(id);
      const c = codeRef.current;
      if (c) setTimeout(() => void cancelInvite(c.lookupId), 120_000);
    };
  }, [make]);

  // Back to the baby after a few quiet minutes, once a parent is connected.
  useEffect(() => {
    if (!parents.length || joining) return;
    let id = window.setTimeout(close, 180_000);
    const reset = () => { clearTimeout(id); id = window.setTimeout(close, 180_000); };
    window.addEventListener('pointerdown', reset);
    return () => { clearTimeout(id); window.removeEventListener('pointerdown', reset); };
  }, [parents.length, joining, close]);

  // A parent of another family scanned this screen: move into their family.
  useEffect(() => s.sig.on((m) => {
    if (m.t !== 'adopt-offer' || !codeRef.current || m.lookupId !== codeRef.current.lookupId) return;
    void (async () => {
      try {
        const inv = await openInvite(adoptionCode(codeRef.current!.code)); // checks the family's keys with the code
        setJoining(inv.info.inviterName);
        moving.now = true;
        engine.stop();
        await api.deleteFamily(); // this screen was alone in its own family
        await joinFamily(inv, s.me.device.name);
        prefs.set('running', true);
        for (let i = 0; i < 60; i++) {
          await new Promise((r) => setTimeout(r, 1500));
          const me = await api.me().catch(() => null);
          if (me?.device.approved) break;
        }
        location.reload();
      } catch (e) {
        moving.now = false;
        setJoining(null);
        setErr(msg().baby.joinFailed(errorText(e)));
      }
    })();
  }), [s, engine]);

  const left = engine.left();
  const pairUrl = code ? `${location.origin}/pair#${code.code}` : '';
  const secs = code ? Math.max(0, Math.round((code.expiresAt - now) / 1000)) : 0;

  if (joining) {
    return (
      <div className="bg-background text-foreground fixed inset-0 z-50 grid place-items-center p-6 text-center">
        <div className="grid justify-items-center gap-4">
          <Loader2Icon className="text-primary size-12 animate-spin" />
          <h2 className="text-2xl font-extrabold">{t.baby.joining(joining)}</h2>
          <p className="text-muted-foreground">{t.baby.restarting}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-background text-foreground fixed inset-0 z-50 overflow-y-auto" role="dialog" aria-modal="true" aria-label={t.baby.panelAria}>
      <div className="mx-auto grid max-w-5xl gap-5 p-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <header className="flex items-center gap-3">
          <Brand />
          <span className="text-muted-foreground flex-1 truncate font-bold">· {s.me.device.name}</span>
          <Button size="lg" onClick={close}><XIcon /> {t.baby.backToBaby}</Button>
        </header>

        <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <Card>
            <CardHeader>
              <CardTitle className="text-2xl">{t.baby.watchFromPhone}</CardTitle>
              <p className="text-muted-foreground"><Rich text={t.baby.scanIntro} /></p>
            </CardHeader>
            <CardContent className="grid justify-items-center gap-3">
              {code ? <QrCode text={pairUrl} size={300} className="w-full max-w-[300px]" /> : <div className="grid aspect-square w-full max-w-[300px] place-items-center"><Loader2Icon className="size-10 animate-spin" /></div>}
              {code && (
                <p className="text-muted-foreground text-center text-sm">
                  <Rich text={t.baby.noCamera(location.host)} />
                  <span className="text-foreground mt-1 block font-mono text-xl font-bold tracking-widest" dir="ltr">{formatCode(code.code)}</span>
                  <span className="block">{t.baby.newCodeIn(clock(secs))}</span>
                </p>
              )}
              {err && <Alert variant="destructive"><AlertDescription>{err}</AlertDescription></Alert>}
            </CardContent>
          </Card>

          <div className="grid content-start gap-5">
            <Card>
              <CardHeader><CardTitle>{t.baby.parents}</CardTitle></CardHeader>
              <CardContent className="grid gap-2">
                {parents.length === 0 && <p className="text-muted-foreground">{t.baby.noParent}</p>}
                {parents.map((d) => (
                  <div key={d.id} className="flex items-center gap-3">
                    <SmartphoneIcon className="text-muted-foreground size-5" />
                    <span className="flex-1 font-bold">{d.name}</span>
                    {watching.includes(d.id)
                      ? <span className="text-success flex items-center gap-1 text-sm font-bold"><EyeIcon className="size-4" /> {t.baby.watching}</span>
                      : s.online.has(d.id) ? <span className="text-sm font-bold"><CheckCircle2Icon className="text-success inline size-4" /> {t.baby.connected}</span>
                        : <span className="text-muted-foreground text-sm">{t.baby.offline}</span>}
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader><CardTitle>{t.baby.screen}</CardTitle></CardHeader>
              <CardContent className="grid gap-5">
                <ToggleGroup type="single" value={st.mode} onValueChange={(v) => { if (v) { engine.setMode(v as Mode); bump((n) => n + 1); } }} aria-label={t.baby.modeAria}>
                  <ToggleGroupItem value="play"><PlayIcon /> {t.modes.play}</ToggleGroupItem>
                  <ToggleGroupItem value="rest"><SunMediumIcon /> {t.modes.rest}</ToggleGroupItem>
                  <ToggleGroupItem value="sleep"><MoonIcon /> {t.modes.sleep}</ToggleGroupItem>
                </ToggleGroup>
                <div className="grid gap-2">
                  <AgeSetting months={st.months} onSave={(m) => { engine.setAge(m); bump((n) => n + 1); }} />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="plimit">{t.babySetup.screenTime}</Label>
                  <NativeSelect id="plimit" value={String(st.limitMin)} onChange={(e) => { engine.setLimit(Number(e.target.value)); bump((n) => n + 1); }}>
                    {SCREEN_TIME.map((v) => <option key={v} value={v}>{t.screenTime(v)}</option>)}
                  </NativeSelect>
                  {left != null && st.mode === 'play' && <p className="text-muted-foreground text-sm">{t.baby.timeLeft(clock(left))}</p>}
                </div>
                <div className="grid gap-2">
                  <Button variant={st.loudspeaker ? 'default' : 'outline'} aria-pressed={st.loudspeaker} onClick={() => void engine.setLoudspeaker(!st.loudspeaker)}>
                    <Volume2Icon /> {st.loudspeaker ? t.baby.loudspeakerOn : t.baby.loudspeaker}
                  </Button>
                  <p className="text-muted-foreground text-sm">{t.baby.loudspeakerHint}</p>
                </div>
              </CardContent>
            </Card>

            <ListenCard engine={engine} />

            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={stop}><SquareIcon /> {t.baby.stop}</Button>
              <DisconnectButton s={s} />
              <LanguageSwitch className="ms-auto" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** "Listen for crying": alerts on the parents' phones even when nobody watches. Off until turned on here. */
function ListenCard({ engine }: { engine: BabyEngine }) {
  const t = useT();
  const L = t.hub.listen;
  const { on, limit, deaf } = engine.listening;
  const [offered, setOffered] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState('');
  const [, bump] = useState(0);
  useEffect(() => { api.features().then((x) => setOffered(x.push)).catch(() => {}); }, []);
  if (!offered && !on) return null;

  const test = async () => {
    setBusy(true);
    setResult('');
    try { setResult((await api.pushAlert()).sent ? L.testSent : L.testNone); } catch (e) { setResult(errorText(e)); }
    setBusy(false);
  };
  return (
    <Card>
      <CardHeader><CardTitle>{L.title}</CardTitle></CardHeader>
      <CardContent className="grid gap-4">
        <p className="text-muted-foreground text-sm">{L.hint}</p>
        <ToggleGroup type="single" value={on ? 'on' : 'off'} onValueChange={(v) => { if (v) { engine.listening.set(v === 'on'); bump((n) => n + 1); } }} aria-label={L.title}>
          <ToggleGroupItem value="off">{L.off}</ToggleGroupItem>
          <ToggleGroupItem value="on">{L.on}</ToggleGroupItem>
        </ToggleGroup>
        {on && (
          <>
            {deaf && <p role="alert" className="text-destructive text-sm font-bold">{L.deaf}</p>}
            <div className="grid gap-2">
              <Label>{L.limit}</Label>
              <Slider min={20} max={95} step={5} value={[limit]} onValueChange={(v) => { engine.listening.setLimit(v[0]!); bump((n) => n + 1); }} aria-label={L.limit} />
            </div>
            <Button variant="outline" disabled={busy} onClick={() => void test()}>{L.test}</Button>
            {result && <p role="status" className="text-sm font-bold">{result}</p>}
          </>
        )}
      </CardContent>
    </Card>
  );
}
