// Car mode: one phone on the car seat watches the baby; the other phone watches it.
// The two connect straight to each other over a hotspot or shared Wi-Fi, with no internet,
// no account and no server (see lib/direct.ts). The page itself is kept on the phone by the
// service worker, so it opens without internet too.
import {
  ArrowLeftIcon, CameraIcon, ExpandIcon, EyeIcon, LampIcon, Loader2Icon, MicIcon, MoonStarIcon, QrCodeIcon, RefreshCwIcon,
  ScanLineIcon, SettingsIcon, SquareIcon, SwitchCameraIcon, VideoIcon, VideoOffIcon, Volume2Icon, VolumeXIcon, WifiIcon, XIcon,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Centered } from '@/components/page';
import { QrCode } from '@/components/qr-code';
import { Scanner } from '@/components/scanner';
import { Logo } from '@/components/logo';
import { LightControl } from '@/components/night-light';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Rich, digits, t as msg, useT } from '@/i18n';
import { countCameras, facingOf, openCamera, setLowLight, type Facing } from '@/lib/camera';
import { lightColor, nextLight, START_LIGHT } from '@/lib/light';
import {
  carCertificate, forgetPhones, fpTag, newCredentials, ownFp, rememberedParent, rememberedSeat, rememberParent, rememberSeat, remembersAny,
} from '@/lib/car-memory';
import { deviceKind } from '@/lib/device';
import { codeFromCarQr, DirectLink, NoNetworkError, offerLink, QuickRefusedError, remoteFingerprint, unpack, type LinkState, type SeatStatus } from '@/lib/direct';
import { b64u } from '../../shared/crypto';
import { toast } from '@/components/toaster';
import { prefs } from '@/lib/prefs';
import { cn } from '@/lib/utils';
import { useKeepPlaying } from '@/lib/hooks';
import { openWithSpeaker } from '@/lib/speaker';
import { FamilyCar, useFamily } from './car-family';
import { NIGHT_VIEW } from './watch';

const HOLD_MS = 1500;
/** How long the parent's phone tries the quick way before it suggests two codes. */
const QUICK_MS = 15_000;

/** The other phone's kind (iPhone, Android phone…) in this phone's language. */
function phoneName(kind: unknown): string {
  const kinds = msg().device.kinds as Record<string, string>;
  return (typeof kind === 'string' && Object.hasOwn(kinds, kind) ? kinds[kind] : undefined) ?? kinds.other!;
}


/** `code`: the car seat phone's code, when a phone's camera app opened its link. */
export function CarMode({ code }: { code?: string }) {
  const [role, setRole] = useState<'seat' | 'parent' | null>(code ? 'parent' : null);
  if (role === 'seat') return <CarSeat back={() => setRole(null)} />;
  if (role === 'parent') return <CarParent initial={code} back={() => setRole(null)} />;
  return <Choose pick={setRole} />;
}

function Choose({ pick }: { pick: (r: 'seat' | 'parent') => void }) {
  const t = useT();
  const family = useFamily();
  const [remembers, setRemembers] = useState(false);
  useEffect(() => { void remembersAny().then(setRemembers); }, []);
  return (
    <Centered>
      <Button variant="ghost" size="sm" className="self-start" asChild><a href="/"><ArrowLeftIcon className="flip-rtl" /> {t.common.back}</a></Button>
      <div className="grid gap-2">
        <Logo className="size-14" />
        <h1 className="text-3xl font-extrabold tracking-tight">{t.car.title}</h1>
        <p className="text-muted-foreground">{t.car.intro}</p>
      </div>
      <FamilyCar s={family} />
      {family && <h2 className="-mb-2 text-lg font-bold">{t.car.family.direct}</h2>}
      <Alert variant="info">
        <WifiIcon />
        <AlertDescription>
          <p className="font-bold">{t.car.wifiTitle}</p>
          <p><Rich text={t.car.wifiBody} /></p>
        </AlertDescription>
      </Alert>
      <div className="grid gap-3">
        <Choice icon={<CameraIcon />} title={t.car.seat} text={t.car.seatHint} onClick={() => pick('seat')} />
        <Choice icon={<EyeIcon />} title={t.car.parent} text={t.car.parentHint} onClick={() => pick('parent')} />
      </div>
      {remembers && (
        <Button
          variant="ghost" className="text-muted-foreground"
          onClick={() => void forgetPhones().then(() => { setRemembers(false); toast.success(msg().car.remember.forgotten); })}
        ><XIcon /> {t.car.remember.forget}</Button>
      )}
    </Centered>
  );
}

function Choice({ icon, title, text, onClick }: { icon: ReactNode; title: string; text: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="bg-card shadow-soft hover:bg-accent focus-visible:ring-ring/50 flex items-center gap-4 rounded-2xl border p-4 text-start transition-colors outline-none focus-visible:ring-[3px]">
      <span className="bg-primary/10 text-primary grid size-12 shrink-0 place-items-center rounded-xl [&_svg]:size-6">{icon}</span>
      <span className="min-w-0">
        <span className="block text-lg font-bold">{title}</span>
        <span className="text-muted-foreground block text-sm">{text}</span>
      </span>
    </button>
  );
}

/** Keeps the screen on while `on` (phones would otherwise lock and pause the call). */
function useWakeLock(on: boolean) {
  useEffect(() => {
    if (!on) return;
    let lock: WakeLockSentinel | null = null;
    let dead = false;
    const take = async () => {
      try { const l = await navigator.wakeLock?.request('screen'); if (dead) void l?.release(); else lock = l ?? null; } catch { /* unsupported */ }
    };
    const onVis = () => { if (document.visibilityState === 'visible') void take(); };
    void take();
    document.addEventListener('visibilitychange', onVis);
    return () => { dead = true; document.removeEventListener('visibilitychange', onVis); void lock?.release().catch(() => {}); };
  }, [on]);
}

function Step({ n, of }: { n: number; of: number }) {
  const t = useT();
  return <p className="text-primary text-sm font-bold">{t.car.step(n, of)}</p>;
}

/** Plays a stream in an element that may mount later (the live screen replaces the setup screen). */
function attach(el: HTMLMediaElement | null, stream: MediaStream | null, onBlocked?: () => void): void {
  if (!el || !stream) return;
  if (el.srcObject !== stream) el.srcObject = stream;
  el.play().catch(() => onBlocked?.());
}

// ======================= the car seat phone =======================
type SeatStep = 'intro' | 'code' | 'scan' | 'connecting' | 'live' | 'lost';

function CarSeat({ back }: { back: () => void }) {
  const t = useT();
  const [step, setStep] = useState<SeatStep>('intro');
  const [code, setCode] = useState('');
  /** The remembered parent's phone this code is for (no code back), if any. */
  const [quickFor, setQuickFor] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [options, setOptions] = useState(false);
  // The text fades almost away after a moment, so the screen gives off next to no light.
  const [dim, setDim] = useState(false);
  useEffect(() => {
    if (step !== 'live' || options) { setDim(false); return; }
    const id = setTimeout(() => setDim(true), 15_000);
    return () => clearTimeout(id);
  }, [step, options]);
  const link = useRef<DirectLink | null>(null);
  const mic = useRef<MediaStream | null>(null);
  const media = useRef<{ stream: MediaStream; cam: RTCRtpSender | null } | null>(null);
  const voice = useRef<HTMLAudioElement>(null);
  const voiceStream = useRef<MediaStream | null>(null);
  const audio = useRef<{ ctx: AudioContext; analyser: AnalyserNode } | null>(null);
  const st = useRef<SeatStatus>({ sound: 0, battery: null, facing: prefs.get<Facing>('carFacing', 'user'), cameras: 0, night: false, light: 0 });
  const [, bump] = useState(0);
  useWakeLock(step !== 'intro');
  // The night light: the screen glows a dim warm white at the level the parent's phone sets.
  const glow = useRef<HTMLDivElement>(null);
  const light = st.current.light;
  useEffect(() => { if (glow.current) glow.current.style.backgroundColor = lightColor(light); }, [light, step]);

  const stopCamera = () => {
    media.current?.stream.getVideoTracks().forEach((tr) => tr.stop());
    media.current = null;
  };

  const end = useCallback(() => {
    link.current?.close();
    link.current = null;
    stopCamera();
  }, []);

  // A fresh connection and its code. Called on Start and on "Connect again". `twoCodes`: don't
  // connect to the remembered parent's phone; pair from the start, with a code back.
  const newCode = useCallback(async (twoCodes = false) => {
    end();
    setErr('');
    setBusy(true);
    const cert = await carCertificate();
    const parent = twoCodes ? null : await rememberedParent();
    const l = new DirectLink('seat', {
      state: (s: LinkState) => {
        if (link.current !== l) return;
        if (s === 'live') void goLive(l);
        else if (s === 'lost') { stopCamera(); setOptions(false); setStep('lost'); }
      },
      message: (m) => {
        if (link.current !== l) return;
        if (m.type === 'remember') void remember(l, m);
        else onCommand(m);
      },
      stream: (rs) => { voiceStream.current = rs; attach(voice.current, rs); },
    }, cert);
    link.current = l;
    try {
      const c = await l.offer(parent ? { ...parent, tag: fpTag(parent.fp) } : undefined);
      if (link.current !== l) return;
      setQuickFor(parent ? phoneName(parent.kind) : null);
      setCode(c);
      setStep('code');
    } catch (e) {
      if (link.current === l) { setErr(e instanceof NoNetworkError ? msg().car.noNetwork : msg().errors.generic); setStep('intro'); }
    } finally { setBusy(false); }
  }, [end]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Start: the microphone first (it also lets the browser use this phone's real Wi-Fi address). */
  const start = async () => {
    setErr('');
    try {
      mic.current ??= await openWithSpeaker(() => navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: false } }));
      if (!audio.current) {
        const ctx = new AudioContext();
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 1024;
        ctx.createMediaStreamSource(mic.current).connect(analyser);
        audio.current = { ctx, analyser };
      }
      void audio.current.ctx.resume();
    } catch {
      setErr(msg().car.micBlocked);
      return;
    }
    await newCode();
  };

  const accept = async (answer: string) => {
    const l = link.current;
    if (!l) return;
    setStep('connecting');
    try { await l.accept(answer); } catch { setErr(msg().car.failed); setStep('code'); return; }
    // No answer from the other phone in time: almost always not on the same Wi-Fi or hotspot.
    setTimeout(() => { if (link.current === l && l.state === 'connecting') { setErr(msg().car.failed); end(); setStep('lost'); } }, 25_000);
  };

  // Connected: the camera turns on, and camera and microphone go to the parent's phone.
  const goLive = async (l: DirectLink) => {
    setStep('live');
    setErr('');
    let cam: MediaStreamTrack;
    try {
      cam = await openCamera(st.current.facing);
    } catch {
      setErr(msg().car.cameraBlocked);
      return;
    }
    if (link.current !== l) { cam.stop(); return; }
    st.current.facing = facingOf(cam, st.current.facing);
    // Counted only now: until the camera is allowed, browsers list at most one.
    void countCameras().then((n) => { st.current.cameras = n; });
    const micTrack = mic.current!.getAudioTracks()[0]!;
    const stream = new MediaStream([cam, micTrack]);
    media.current = { stream, cam: l.addTrack(cam, stream) };
    l.addTrack(micTrack, stream);
    if (st.current.night) await setLowLight(cam, true);
    bump((n) => n + 1);
  };

  const setCamera = async (facing: Facing) => {
    const m = media.current;
    if (!m || facing === st.current.facing) return;
    const old = m.stream.getVideoTracks()[0];
    old?.stop(); // many phones open one camera at a time
    let next = await openCamera(facing).catch(() => null);
    if (!next) { facing = st.current.facing; next = await openCamera(facing).catch(() => null); }
    if (!next || media.current !== m) { next?.stop(); return; }
    if (old) m.stream.removeTrack(old);
    m.stream.addTrack(next);
    await m.cam?.replaceTrack(next);
    st.current.facing = facingOf(next, facing);
    prefs.set('carFacing', st.current.facing);
    if (st.current.night) await setLowLight(next, true);
    bump((n) => n + 1);
  };

  /** The parent's phone asks to be remembered, with the ICE username and password it will use next time. */
  async function remember(l: DirectLink, m: Record<string, unknown>) {
    const fp = remoteFingerprint(l.pc);
    const ok = (x: unknown) => typeof x === 'string' && /^[A-Za-z0-9]{16,64}$/.test(x);
    if (!fp || !ok(m.ufrag) || !ok(m.pwd)) return;
    await rememberParent({ kind: String(m.kind ?? 'other'), ...fp, ufrag: m.ufrag as string, pwd: m.pwd as string, at: Date.now() });
    l.send({ type: 'remembered', kind: deviceKind() });
  }

  function onCommand(m: Record<string, unknown>) {
    if (m.type === 'camera' && (m.facing === 'user' || m.facing === 'environment')) void setCamera(m.facing);
    else if (m.type === 'night') {
      st.current.night = !!m.on;
      void setLowLight(media.current?.stream.getVideoTracks()[0], st.current.night);
    } else if (m.type === 'light') {
      const was = st.current.light;
      st.current.light = nextLight(was, m.level);
      // The screen lights the baby only from the front.
      if (!was && st.current.light && st.current.facing !== 'user') void setCamera('user');
      bump((n) => n + 1);
    }
  }

  // Sound level and battery, once a second, over the encrypted channel.
  useEffect(() => {
    if (step !== 'live') return;
    attach(voice.current, voiceStream.current);
    const buf = new Float32Array(1024);
    let peak = 0;
    const measure = setInterval(() => {
      const a = audio.current?.analyser;
      if (!a) return;
      a.getFloatTimeDomainData(buf);
      let sum = 0;
      for (const v of buf) sum += v * v;
      const db = 20 * Math.log10(Math.sqrt(sum / buf.length) + 1e-8);
      peak = Math.max(peak, Math.max(0, Math.min(100, ((db + 60) / 50) * 100)));
    }, 100);
    const report = setInterval(() => {
      st.current.sound = Math.round(peak);
      peak = 0;
      link.current?.send({ type: 'status', ...st.current });
    }, 1000);
    (navigator as Navigator & { getBattery?: () => Promise<{ level: number; charging: boolean }> }).getBattery?.()
      .then((b) => { st.current.battery = { level: Math.round(b.level * 100), charging: b.charging }; }).catch(() => {});
    return () => { clearInterval(measure); clearInterval(report); };
  }, [step]);

  // Leaving car mode turns everything off.
  useEffect(() => () => {
    end();
    mic.current?.getTracks().forEach((tr) => tr.stop());
    void audio.current?.ctx.close().catch(() => {});
  }, [end]);

  const leave = () => {
    end();
    mic.current?.getTracks().forEach((tr) => tr.stop());
    mic.current = null;
    void audio.current?.ctx.close().catch(() => {});
    audio.current = null;
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    back();
  };

  if (step === 'live') {
    return (
      <div
        className="fixed inset-0 bg-black text-white select-none"
        onPointerDown={() => { if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {}); void voice.current?.play().catch(() => {}); }}
      >
        <audio ref={voice} autoPlay />
        <div ref={glow} className="absolute inset-0 transition-colors duration-500" />
        <div className={cn('relative grid h-full place-items-center p-8 text-center', light > 0 && 'invisible')}>
          <div className={cn('grid max-w-sm justify-items-center gap-3 transition-opacity duration-[3s]', dim ? 'opacity-10' : 'opacity-40')}>
            <span className="live-dot bg-success size-2.5 rounded-full" />
            <p className="font-bold">{err || t.car.live}</p>
            <p className="text-sm">{t.car.liveHint}</p>
          </div>
        </div>
        <HoldButton onOpen={() => setOptions(true)} />
        {options && (
          <div className="fixed inset-0 z-50 grid place-items-center bg-black/85 p-6" role="dialog" aria-modal="true">
            <div className="grid w-full max-w-xs gap-3">
              {st.current.cameras > 1 && (
                <Button size="xl" variant="secondary" onClick={() => void setCamera(st.current.facing === 'user' ? 'environment' : 'user')}>
                  <SwitchCameraIcon /> {t.car.switchCamera}
                </Button>
              )}
              <Button size="xl" variant="destructive" onClick={leave}><SquareIcon /> {t.car.stop}</Button>
              <Button size="xl" variant="ghost" className="text-white" onClick={() => setOptions(false)}><XIcon /> {t.common.close}</Button>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <Centered>
      <audio ref={voice} autoPlay hidden />
      <Button variant="ghost" size="sm" className="self-start" onClick={leave}><ArrowLeftIcon className="flip-rtl" /> {t.common.back}</Button>
      <h1 className="text-3xl font-extrabold tracking-tight">{t.car.seatTitle}</h1>

      {step === 'intro' && (
        <>
          <p className="text-muted-foreground">{t.car.seatIntro}</p>
          {err && <Alert variant="destructive"><AlertDescription>{err}</AlertDescription></Alert>}
          <Button size="xl" disabled={busy} onClick={() => void start()}>{busy ? <Loader2Icon className="animate-spin" /> : <QrCodeIcon />} {busy ? t.car.starting : t.car.start}</Button>
        </>
      )}

      {step === 'code' && (
        <>
          {quickFor ? <p className="text-lg"><Rich text={t.car.remember.seatShow(quickFor)} /></p> : <><Step n={1} of={2} /><p className="text-lg"><Rich text={t.car.showCode} /></p></>}
          <QrCode text={offerLink(code)} size={320} className="mx-auto w-full max-w-[320px]" />
          {err && <Alert variant="destructive"><AlertDescription>{err}</AlertDescription></Alert>}
          {quickFor ? (
            <>
              <p className="text-muted-foreground flex items-center justify-center gap-2 text-sm"><Loader2Icon className="size-4 animate-spin" /> {t.car.remember.seatWaiting}</p>
              <Button variant="outline" disabled={busy} onClick={() => void newCode(true)}><QrCodeIcon /> {t.car.remember.twoCodes}</Button>
            </>
          ) : (
            <>
              <Button size="xl" onClick={() => { setErr(''); setStep('scan'); }}><ScanLineIcon /> {t.car.scanNext}</Button>
              <Button variant="ghost" disabled={busy} onClick={() => void newCode()}><RefreshCwIcon /> {t.car.newCode}</Button>
            </>
          )}
        </>
      )}

      {step === 'scan' && (
        <>
          <Step n={2} of={2} />
          <p className="text-lg">{t.car.scanBack}</p>
          <Scanner read={(x) => codeFromCarQr(x, 'answer')} wrong={t.car.notAnswerCode} onCode={(c) => void accept(c)} />
          <Button variant="ghost" onClick={() => setStep('code')}><ArrowLeftIcon className="flip-rtl" /> {t.car.backToCode}</Button>
        </>
      )}

      {step === 'connecting' && (
        <div className="grid justify-items-center gap-3 py-8 text-center">
          <Loader2Icon className="text-primary size-12 animate-spin" />
          <p className="text-lg font-bold">{t.car.connecting}</p>
        </div>
      )}

      {step === 'lost' && (
        <>
          <Alert variant="warning">
            <AlertDescription>
              <p className="font-bold">{err ? t.car.failedTitle : t.car.lostTitle}</p>
              <p>{err || t.car.lostBody}</p>
            </AlertDescription>
          </Alert>
          <Button size="xl" disabled={busy} onClick={() => void newCode()}><RefreshCwIcon /> {t.car.connectAgain}</Button>
        </>
      )}
    </Centered>
  );
}

/** A small button grown-ups press and hold; a baby's quick taps do nothing. */
function HoldButton({ onOpen }: { onOpen: () => void }) {
  const t = useT();
  const [holding, setHolding] = useState(false);
  const timer = useRef(0);
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => { ref.current?.style.setProperty('--hold-ms', `${HOLD_MS}ms`); }, []);
  const up = () => { clearTimeout(timer.current); setHolding(false); };
  return (
    <button
      ref={ref} type="button" aria-label={t.car.holdAria}
      className={cn('absolute end-3 top-3 mt-[env(safe-area-inset-top)] grid size-12 place-items-center rounded-full bg-white/10 text-white/50', holding && 'holding bg-white/25')}
      onPointerDown={(e) => { e.preventDefault(); setHolding(true); timer.current = window.setTimeout(() => { setHolding(false); onOpen(); }, HOLD_MS); }}
      onPointerUp={up} onPointerLeave={up} onPointerCancel={up}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(); } }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <SettingsIcon className="size-5" />
      <svg viewBox="0 0 40 40" className="absolute inset-0 size-full -rotate-90" aria-hidden>
        <circle cx="20" cy="20" r="18" fill="none" stroke="white" strokeWidth="3" className="hold-ring" strokeLinecap="round" />
      </svg>
    </button>
  );
}

// ======================= the parent's phone =======================
type ParentStep = 'scan' | 'answering' | 'show' | 'quick' | 'quick-failed' | 'live' | 'lost';

function CarParent({ initial, back }: { initial?: string; back: () => void }) {
  const t = useT();
  const [step, setStep] = useState<ParentStep>(initial ? 'answering' : 'scan');
  const [answer, setAnswer] = useState('');
  const [seatName, setSeatName] = useState('');
  const [otherPhone, setOtherPhone] = useState(false);
  const [err, setErr] = useState('');
  const [st, setSt] = useState<SeatStatus | null>(null);
  const [muted, setMuted] = useState(false);
  const [talking, setTalking] = useState(false);
  const [night, setNight] = useState(false);
  const [loud, setLoud] = useState(false);
  const light = st?.light ?? 0;
  const link = useRef<DirectLink | null>(null);
  const feed = useRef<HTMLVideoElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const mic = useRef<MediaStream | null>(null);
  const loudFor = useRef(0);
  const remote = useRef<MediaStream | null>(null);
  // Browsers may block sound until a tap: then the picture starts silently, and Sound turns it on.
  const play = () => attach(feed.current, remote.current, () => {
    const v = feed.current;
    if (!v) return;
    v.muted = true;
    setMuted(true);
    void v.play().catch(() => {});
  });
  useEffect(() => { if (step === 'live') play(); }, [step]); // eslint-disable-line react-hooks/exhaustive-deps
  const beepCtx = useRef<AudioContext | null>(null);
  useWakeLock(step === 'live' || step === 'show');

  const end = () => {
    link.current?.close();
    link.current = null;
    mic.current?.getTracks().forEach((tr) => tr.stop());
    mic.current = null;
    setTalking(false);
  };

  const beep = () => {
    try {
      beepCtx.current ??= new AudioContext();
      const a = beepCtx.current;
      [880, 660].forEach((f, i) => {
        const o = a.createOscillator(), g = a.createGain();
        const at = a.currentTime + i * 0.25;
        o.frequency.value = f;
        g.gain.setValueAtTime(0.2, at);
        g.gain.exponentialRampToValueAtTime(0.0001, at + 0.22);
        o.connect(g).connect(a.destination);
        o.start(at); o.stop(at + 0.25);
      });
    } catch { /* sound not allowed yet */ }
  };

  const onStatus = (x: SeatStatus) => {
    setSt(x);
    const limit = prefs.get('thresholds', { sound: 60, motion: 25 }).sound;
    loudFor.current = x.sound >= limit ? loudFor.current + 1 : 0;
    if (loudFor.current === 3) { beep(); setLoud(true); setTimeout(() => setLoud(false), 8000); }
  };

  const answerCode = async (code: string) => {
    end();
    setErr('');
    setStep('answering');
    // A car seat phone that remembers this one says so in its code; then there's no code back.
    const cert = await carCertificate();
    const me = ownFp(cert);
    const offer = unpack(code);
    const seatFp = offer ? b64u(offer.fp) : '';
    const seat = offer?.expect && me && fpTag(me.fp) === offer.expect ? await rememberedSeat(seatFp) : null;
    // Once connected, both phones remember each other for next time (only with a lasting certificate).
    const next = newCredentials();
    const l = new DirectLink('parent', {
      state: (s) => {
        if (link.current !== l) return;
        if (s === 'live') {
          setStep('live');
          if (me && offer) l.send({ type: 'remember', kind: deviceKind(), ...next });
        }
        else if (s === 'lost') { mic.current?.getTracks().forEach((tr) => tr.stop()); mic.current = null; setTalking(false); setStep('lost'); }
      },
      message: (m) => {
        if (link.current !== l) return;
        if (m.type === 'status') onStatus(m as unknown as SeatStatus);
        else if (m.type === 'remembered' && offer) void rememberSeat({ kind: String(m.kind ?? 'other'), alg: offer.alg, fp: seatFp, ...next, at: Date.now() });
      },
      stream: (rs) => { remote.current = rs; play(); },
    }, cert);
    link.current = l;
    // It expects another phone: a code back would go unread, so say what to do on the car seat phone.
    if (offer?.expect && !seat) { setOtherPhone(true); setStep('quick-failed'); end(); return; }
    setOtherPhone(false);
    if (seat) {
      setSeatName(phoneName(seat.kind));
      setStep('quick');
      try {
        await l.answer(code, seat);
      } catch (e) {
        if (link.current !== l) return;
        if (e instanceof NoNetworkError) { setErr(msg().car.noNetwork); setStep('scan'); } else setStep('quick-failed');
        if (e instanceof QuickRefusedError) end();
        return;
      }
      // Usually connected within a second or two; if not, the car seat phone most likely forgot this one.
      setTimeout(() => { if (link.current === l && l.state !== 'live') { end(); setStep('quick-failed'); } }, QUICK_MS);
      return;
    }
    try {
      const a = await l.answer(code);
      if (link.current !== l) return;
      setAnswer(a);
      setStep('show');
    } catch (e) {
      if (link.current !== l) return;
      setErr(e instanceof NoNetworkError ? msg().car.noNetwork : msg().car.notCarCode);
      setStep('scan');
    }
  };

  useEffect(() => {
    if (initial) { history.replaceState(null, '', '/car'); void answerCode(initial); }
    return () => { end(); void beepCtx.current?.close().catch(() => {}); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const talk = async (on: boolean) => {
    const sender = link.current?.audioSender();
    if (!sender) return;
    try {
      if (on) {
        mic.current ??= await openWithSpeaker(() => navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }));
        await sender.replaceTrack(mic.current.getAudioTracks()[0] ?? null);
      }
      mic.current?.getAudioTracks().forEach((tr) => { tr.enabled = on; });
      setTalking(on);
    } catch {
      setTalking(false);
      setErr(msg().watch.micError);
    }
  };

  // Leaving full screen on an iPhone pauses the video: start it again straight away.
  useKeepPlaying([feed], () => setMuted(true));

  const fullScreen = () => {
    const el = box.current as (HTMLDivElement & { webkitRequestFullscreen?: () => void }) | null;
    const v = feed.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
    if (document.fullscreenElement) { void document.exitFullscreen().catch(() => {}); return; }
    if (el?.requestFullscreen && document.fullscreenEnabled) { el.requestFullscreen().catch(() => v?.webkitEnterFullscreen?.()); return; }
    if (el?.webkitRequestFullscreen) { el.webkitRequestFullscreen(); return; }
    try { v?.webkitEnterFullscreen?.(); } catch { /* not ready */ }
  };

  const leave = () => { end(); back(); };

  if (step === 'live') {
    return (
      <div className="min-h-dvh bg-black text-white">
        <div ref={box} className="relative h-dvh w-full">
          <video ref={feed} playsInline autoPlay muted={muted} className={cn('size-full object-contain', night && NIGHT_VIEW)} />
          {st?.camera === false && <div className="absolute inset-0 grid place-items-center bg-black p-6 text-center font-bold">{t.hub.carApp.cameraOffParent}</div>}
          <div className="absolute inset-x-0 top-0 flex items-center gap-2 bg-gradient-to-b from-black/70 to-transparent p-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
            <Button variant="ghost" size="sm" className="text-white hover:bg-white/15 hover:text-white" onClick={leave}><ArrowLeftIcon className="flip-rtl" /> {t.car.stop}</Button>
            <div className="min-w-0 flex-1 text-center">
              <p className="truncate text-sm font-bold"><span className="live-dot bg-success me-1.5 inline-block size-2 rounded-full" />{t.car.direct}</p>
              {st?.battery && <p className="text-xs font-semibold opacity-80">{t.car.battery(st.battery.level, st.battery.charging)}</p>}
            </div>
            <span className="w-16" />
          </div>
          {loud && <div className="bg-primary absolute inset-x-4 top-20 rounded-xl px-4 py-3 text-center font-bold shadow-lg">{t.car.loud}</div>}
          {err && <div className="absolute inset-x-4 top-20 rounded-xl bg-black/70 px-4 py-3 text-center text-sm">{err}</div>}
          <div className="absolute inset-x-0 bottom-0 grid gap-2 bg-gradient-to-t from-black/80 to-transparent p-3 pt-10 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            {light > 0 && <LightControl onDark level={light} send={(level) => link.current?.send({ type: 'light', level })} className="mx-auto w-full max-w-md rounded-xl bg-black/60 p-3" />}
            <SoundBar value={st?.sound ?? 0} label={t.watch.sound} />
            <div className="flex justify-center-safe gap-1.5 overflow-x-auto [scrollbar-width:none] sm:gap-2">
              <Tool on={!muted} onClick={() => { const v = feed.current; const m = !muted; setMuted(m); if (v && !m) { v.muted = false; void v.play().catch(() => {}); } }} icon={muted ? <VolumeXIcon /> : <Volume2Icon />} label={muted ? t.watch.tools.muted : t.watch.tools.sound} />
              <Tool on={talking} onClick={() => void talk(!talking)} icon={<MicIcon />} label={talking ? t.watch.tools.stopTalking : t.watch.tools.talk} />
              {(st?.cameras ?? 0) > 1 && (
                <Tool onClick={() => link.current?.send({ type: 'camera', facing: st?.facing === 'environment' ? 'user' : 'environment' })} icon={<SwitchCameraIcon />} label={t.watch.tools.switchCamera} />
              )}
              <Tool on={night} onClick={() => { const on = !night; setNight(on); link.current?.send({ type: 'night', on }); }} icon={<MoonStarIcon />} label={t.watch.tools.night} />
              {st && 'camera' in st && <Tool on={st.camera === false} onClick={() => link.current?.send({ type: 'cam', on: st.camera === false })} icon={st.camera === false ? <VideoIcon /> : <VideoOffIcon />} label={st.camera === false ? t.watch.tools.startCamera : t.watch.tools.stopCamera} />}
              {st && 'light' in st && <Tool on={light > 0} onClick={() => link.current?.send({ type: 'light', level: light ? 0 : START_LIGHT })} icon={<LampIcon />} label={t.watch.tools.light} />}
              <Tool onClick={fullScreen} icon={<ExpandIcon />} label={t.watch.tools.fullScreen} />
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <Centered>
      <video ref={feed} playsInline autoPlay muted hidden />
      <Button variant="ghost" size="sm" className="self-start" onClick={leave}><ArrowLeftIcon className="flip-rtl" /> {t.common.back}</Button>
      <h1 className="text-3xl font-extrabold tracking-tight">{t.car.parentTitle}</h1>
      {err && <Alert variant="destructive"><AlertDescription>{err}</AlertDescription></Alert>}

      {step === 'scan' && (
        <>
          <Step n={1} of={2} />
          <p className="text-lg">{t.car.scanSeat}</p>
          <Scanner read={(x) => codeFromCarQr(x, 'offer')} wrong={t.car.notCarCode} onCode={(c) => void answerCode(c)} />
        </>
      )}

      {step === 'answering' && <div className="grid justify-items-center py-8"><Loader2Icon className="text-primary size-12 animate-spin" /></div>}

      {step === 'quick' && (
        <div className="grid justify-items-center gap-3 py-8 text-center">
          <Loader2Icon className="text-primary size-12 animate-spin" />
          <p className="text-lg font-bold">{t.car.remember.quick(seatName)}</p>
        </div>
      )}

      {step === 'quick-failed' && (
        <>
          <Alert variant="warning">
            <AlertDescription>
              <p className="font-bold">{otherPhone ? t.car.remember.otherPhoneTitle : t.car.remember.quickFailedTitle}</p>
              <p><Rich text={t.car.remember.quickFailed} /></p>
            </AlertDescription>
          </Alert>
          <Button size="xl" onClick={() => { setErr(''); setStep('scan'); }}><ScanLineIcon /> {t.car.scanAgain}</Button>
        </>
      )}

      {step === 'show' && (
        <>
          <Step n={2} of={2} />
          <p className="text-lg">{t.car.showBack}</p>
          <QrCode text={answer} size={320} className="mx-auto w-full max-w-[320px]" />
          <p className="text-muted-foreground flex items-center justify-center gap-2 text-sm"><Loader2Icon className="size-4 animate-spin" /> {t.car.waiting}</p>
        </>
      )}

      {step === 'lost' && (
        <>
          <Alert variant="warning">
            <AlertDescription>
              <p className="font-bold">{t.car.lostTitle}</p>
              <p><Rich text={t.car.lostParent} /></p>
            </AlertDescription>
          </Alert>
          <Button size="xl" onClick={() => { setErr(''); setStep('scan'); }}><ScanLineIcon /> {t.car.scanAgain}</Button>
        </>
      )}
    </Centered>
  );
}

function SoundBar({ value, label }: { value: number; label: string }) {
  const bar = useRef<HTMLSpanElement>(null);
  // Set through the style object (CSSOM), which the strict CSP allows.
  useEffect(() => { if (bar.current) bar.current.style.width = `${value}%`; }, [value]);
  return (
    <div className="mx-auto flex w-full max-w-md items-center gap-2 text-xs font-bold">
      <span>{label}</span>
      <span className="relative h-2 flex-1 overflow-hidden rounded-full bg-white/20">
        <span ref={bar} className="bg-primary absolute inset-y-0 start-0 rounded-full transition-[width] duration-500" />
      </span>
      <span className="w-6 text-end">{digits(value)}</span>
    </div>
  );
}

function Tool({ on, icon, label, ...props }: { on?: boolean; icon: ReactNode; label: string } & React.ComponentProps<'button'>) {
  return (
    <button
      type="button" aria-pressed={on}
      className={cn('flex min-w-14 shrink-0 flex-col items-center gap-1 rounded-xl px-2 py-2 text-[11px] font-bold text-white backdrop-blur transition-colors select-none disabled:opacity-40 sm:min-w-16 sm:px-3 sm:text-xs [&_svg]:size-5',
        on ? 'bg-primary' : 'bg-white/15 hover:bg-white/25')}
      {...props}
    >
      {icon}<span>{label}</span>
    </button>
  );
}
