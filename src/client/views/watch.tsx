import {
  BellIcon, CameraIcon, DownloadIcon, ExpandIcon, ImageIcon, Loader2Icon, MicIcon, MoonIcon, MusicIcon, PlayIcon, Share2Icon,
  SunMediumIcon, Volume2Icon, VolumeXIcon, VideoIcon, VideoOffIcon, ArrowLeftIcon, MonitorIcon, XIcon,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ageLabel, STAGES, stageFor, type Ambient, type BabyStatus, type Mode } from '../../shared/protocol';
import { ALL_SCENES } from '@/baby/scenes';
import { toast } from '@/components/toaster';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { ParentCall, type CallState } from '@/lib/call';
import { clock } from '@/lib/device';
import { prefs } from '@/lib/prefs';
import type { Session } from '@/lib/session';
import { cn } from '@/lib/utils';

const STATE_TEXT: Record<CallState, string> = {
  connecting: 'Connecting…',
  live: 'Live',
  reconnecting: 'Reconnecting…',
  'not-started': 'Baby screen isn’t started',
  offline: 'Baby screen is off',
  security: 'Couldn’t verify the baby screen',
};

interface Photo { url: string; blob: Blob; at: Date }
interface LogEntry { at: Date; title: string; body: string; urgent: boolean }

export function Watch({ session: s, babyId, approvals }: { session: Session; babyId: string; approvals: ReactNode }) {
  const baby = s.trustedPeer(babyId);
  const info = s.device(babyId);
  const feed = useRef<HTMLVideoElement>(null);
  const selfView = useRef<HTMLVideoElement>(null);
  const screenView = useRef<HTMLVideoElement>(null);
  const [hasScreen, setHasScreen] = useState(false);
  const videoBox = useRef<HTMLDivElement>(null);
  const spark = useRef<HTMLCanvasElement>(null);
  const call = useRef<ParentCall | null>(null);
  const [state, setState] = useState<CallState>('connecting');
  const [st, setSt] = useState<BabyStatus | null>(null);
  const [muted, setMuted] = useState(false);
  const [talking, setTalking] = useState(false);
  const [showing, setShowing] = useState(false);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [viewing, setViewing] = useState<Photo | null>(null);
  const [snapping, setSnapping] = useState(false);
  const [flash, setFlash] = useState(false);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [th, setTh] = useState(() => prefs.get('thresholds', { sound: 60, motion: 25 }));
  const [age, setAge] = useState<number | null>(null);
  const [notifyAsk, setNotifyAsk] = useState(() => 'Notification' in window && Notification.permission === 'default');
  const samples = useRef<{ sound: number; motion: number }[]>([]);
  const alertState = useRef({ loudFor: 0, moveFor: 0, lastMode: null as Mode | null, cameraLost: false, cooldown: { sound: 0, motion: 0 }, showSince: 0, lastStatusAt: 0 });
  const thRef = useRef(th);
  thRef.current = th;
  const audioCtx = useRef<AudioContext | null>(null);

  useEffect(() => { prefs.set('lastWatch', babyId); }, [babyId]);
  useEffect(() => { prefs.set('thresholds', th); }, [th]);

  // ---------- alerts ----------
  const beep = () => {
    try {
      audioCtx.current ??= new AudioContext();
      const a = audioCtx.current;
      [880, 660].forEach((f, i) => {
        const o = a.createOscillator(), g = a.createGain();
        const t = a.currentTime + i * 0.25;
        o.frequency.value = f;
        g.gain.setValueAtTime(0.2, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
        o.connect(g).connect(a.destination);
        o.start(t); o.stop(t + 0.25);
      });
    } catch { /* audio not allowed yet */ }
  };
  const alertNow = (title: string, body: string, quiet = false) => {
    setLog((l) => [{ at: new Date(), title, body, urgent: !quiet }, ...l].slice(0, 30));
    if (quiet) return;
    beep();
    if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
      new Notification(`Peekaboo: ${title}`, { body, tag: `peekaboo-${title}` });
    }
  };
  const alertRef = useRef(alertNow);
  alertRef.current = alertNow;

  // ---------- the call ----------
  useEffect(() => {
    if (!baby || !info || baby.role !== 'baby') { location.hash = ''; return; }
    const c = new ParentCall(s.identity, baby, s.sig, () => s.ice(), {
      state(x) {
        setState(x);
        if (x === 'security') alertRef.current('Security check failed', 'The baby screen’s identity could not be verified, so the video was not opened. Check both devices show the correct time, then try again.');
      },
      stream(stream) {
        const v = feed.current!;
        if (v.srcObject !== stream) v.srcObject = stream;
        v.play().catch(() => {});
      },
      screen(stream) {
        const v = screenView.current;
        if (!v) return;
        v.srcObject = stream;
        v.play().catch(() => {});
        setHasScreen(true);
      },
      status: (x) => onStatus(x),
    });
    call.current = c;
    void c.start();
    const unsub = s.subscribe(() => { if (s.online.has(babyId)) c.kick(); });
    const watchdog = window.setInterval(() => {
      const a = alertState.current;
      if (a.lastStatusAt && Date.now() - a.lastStatusAt > 8000) {
        a.lastStatusAt = 0;
        alertRef.current('No signal', 'The baby screen stopped responding. Check its battery and Wi-Fi.');
      }
    }, 2000);
    return () => {
      clearInterval(watchdog);
      unsub();
      c.hangup();
      call.current = null;
      void audioCtx.current?.close();
    };
  }, [babyId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => photos.forEach((p) => URL.revokeObjectURL(p.url)), []); // eslint-disable-line react-hooks/exhaustive-deps

  const nameOf = (id: string) => s.device(id)?.name ?? 'Another parent';

  function onStatus(x: BabyStatus) {
    const a = alertState.current;
    a.lastStatusAt = Date.now();
    setSt(x);
    samples.current.push({ sound: x.sound, motion: x.motion });
    if (samples.current.length > 120) samples.current.shift();
    drawSpark();
    // Another parent tapped Show me after us: the baby now sees them, so turn our camera off.
    const shownBy = x.showingParentId && x.showingParentId !== s.identity.id ? nameOf(x.showingParentId) : '';
    if (call.current?.showing && shownBy && Date.now() - a.showSince > 4000) {
      toast(`${shownBy} is on the baby screen now, so your camera was turned off.`);
      void setShow(false);
    }
    const t = thRef.current, now = Date.now();
    a.loudFor = x.sound >= t.sound ? a.loudFor + 1 : 0;
    a.moveFor = x.mode === 'sleep' && x.motion >= t.motion ? a.moveFor + 1 : 0;
    if (a.loudFor >= 3 && now > a.cooldown.sound) { a.cooldown.sound = now + 60_000; alertRef.current('Loud sound', 'Sound has stayed high for 3 seconds. Your baby may be crying.'); }
    if (a.moveFor >= 3 && now > a.cooldown.motion) { a.cooldown.motion = now + 60_000; alertRef.current('Movement', 'Your baby is moving during Sleep.'); }
    if (!x.camera && !a.cameraLost) alertRef.current('Camera stopped', 'The baby screen lost its camera. Sound alerts still work.');
    a.cameraLost = !x.camera;
    if (a.lastMode === 'play' && x.mode === 'rest') alertRef.current('Screen time over', 'The baby screen switched to the rest screen.', true);
    a.lastMode = x.mode;
  }

  function drawSpark() {
    const el = spark.current;
    if (!el) return;
    const dpr = window.devicePixelRatio || 1;
    const w = el.clientWidth, h = el.clientHeight;
    if (!w) return;
    el.width = w * dpr; el.height = h * dpr;
    const c = el.getContext('2d')!;
    c.scale(dpr, dpr);
    const css = getComputedStyle(el);
    const line = (key: 'sound' | 'motion', color: string) => {
      c.beginPath();
      samples.current.forEach((p, i) => {
        const x = w - (samples.current.length - 1 - i) * (w / 119);
        const y = h - (p[key] / 100) * (h - 4) - 2;
        if (i) c.lineTo(x, y); else c.moveTo(x, y);
      });
      c.strokeStyle = color; c.lineWidth = 2; c.stroke();
    };
    line('motion', css.getPropertyValue('--accent-foreground').trim() || '#2bb3a3');
    line('sound', css.getPropertyValue('--primary').trim() || '#ff6b5b');
  }

  // ---------- controls ----------
  const send = (cmd: Parameters<ParentCall['send']>[0]) => call.current?.send(cmd);

  const talk = (on: boolean) => {
    setTalking(on);
    call.current?.setTalk(on).catch(() => { setTalking(false); toast.error('Allow the microphone to talk to your baby.'); });
  };

  async function setShow(on: boolean) {
    try {
      const cam = await call.current!.setShowMe(on);
      if (cam) alertState.current.showSince = Date.now();
      if (selfView.current) selfView.current.srcObject = cam;
      setShowing(!!cam);
    } catch {
      toast.error('Allow the camera and microphone so your baby can see you.');
    }
  }

  const takePhoto = async () => {
    if (snapping) return;
    setSnapping(true);
    setFlash(true);
    setTimeout(() => setFlash(false), 180);
    // Full quality from the baby screen's own camera; if that doesn't arrive, a still of the video here.
    let blob = await call.current?.requestPhoto(10_000);
    if (!blob) {
      const v = feed.current;
      if (v && v.videoWidth >= 16) {
        const c = document.createElement('canvas');
        c.width = v.videoWidth; c.height = v.videoHeight;
        c.getContext('2d')!.drawImage(v, 0, 0);
        blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', 0.92));
      }
    }
    setSnapping(false);
    if (!blob) { toast.error('Couldn’t take a photo. Wait for the video to start.'); return; }
    const p = { url: URL.createObjectURL(blob), blob, at: new Date() };
    setPhotos((list) => [p, ...list].slice(0, 30));
    toast.success('Photo taken. Tap it to save.');
  };

  if (!baby || !info) return null;
  const live = state === 'live';
  const also = (st?.watching ?? []).filter((id) => id !== s.identity.id).map(nameOf);
  const shownBy = st?.showingParentId && st.showingParentId !== s.identity.id ? nameOf(st.showingParentId) : '';
  const stageId = st?.stage;
  const sceneList = ALL_SCENES.filter((x) => stageId && (x.stages as string[]).includes(stageId));
  const months = age ?? st?.months ?? 2;

  return (
    <div className="min-h-dvh">
      <header className="bg-background/85 sticky top-0 z-40 border-b backdrop-blur pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-2 px-4">
          <Button variant="ghost" size="sm" asChild><a href="#" onClick={() => prefs.set('lastWatch', undefined)}><ArrowLeftIcon /> Home</a></Button>
          <h1 className="min-w-0 flex-1 truncate text-center font-extrabold">{info.name}</h1>
          <Badge variant={live ? 'success' : state === 'security' || state === 'offline' ? 'warning' : 'secondary'}>
            {live && <span className="live-dot bg-success size-1.5 rounded-full" />}{STATE_TEXT[state]}
          </Badge>
        </div>
      </header>

      <main className="mx-auto grid max-w-6xl gap-5 px-4 py-5 pb-[max(2rem,env(safe-area-inset-bottom))] lg:grid-cols-[1fr_380px]">
        <section className="grid content-start gap-4">
          {approvals}
          <div ref={videoBox} className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-black shadow-lg sm:aspect-video">
            <video ref={feed} playsInline autoPlay muted={muted} className="size-full object-contain" />
            {!live && (
              <div className="absolute inset-0 grid place-items-center text-center text-white">
                <div className="grid justify-items-center gap-3 px-6">
                  {state === 'connecting' || state === 'reconnecting' ? <Loader2Icon className="size-10 animate-spin opacity-80" /> : <VideoOffIcon className="size-10 opacity-70" />}
                  <p className="text-lg font-bold">{state === 'connecting' ? 'Connecting securely…' : STATE_TEXT[state]}</p>
                  {state === 'not-started' && <p className="text-sm opacity-80">Tap Start on the baby screen.</p>}
                </div>
              </div>
            )}
            <ScreenMirror screenRef={screenView} selfRef={selfView} hasScreen={hasScreen && live} showingMe={showing} shownBy={shownBy} />
            {flash && <div className="absolute inset-0 bg-white/70" />}
            <div className="absolute top-3 left-3 grid gap-2">
              {showing && <Badge className="bg-primary/90"><VideoIcon /> Your baby can see and hear you</Badge>}
              {(also.length > 0 || shownBy) && (
                <Badge variant="secondary" className="bg-black/55 text-white">
                  {[also.length ? `Also watching: ${also.join(', ')}` : '', shownBy ? `${shownBy} is on the baby screen` : ''].filter(Boolean).join(' · ')}
                </Badge>
              )}
            </div>
            <div className="absolute inset-x-0 bottom-0 flex justify-center gap-1.5 bg-gradient-to-t from-black/70 to-transparent p-2 pt-10 sm:gap-2 sm:p-3">
              <Tool on={!muted} onClick={() => setMuted((m) => !m)} icon={muted ? <VolumeXIcon /> : <Volume2Icon />} label={muted ? 'Muted' : 'Sound'} />
              <Tool
                on={talking} icon={<MicIcon />} label={talking ? 'Talking…' : 'Hold to talk'}
                onPointerDown={(e) => { e.preventDefault(); talk(true); }}
                onPointerUp={() => talking && talk(false)} onPointerLeave={() => talking && talk(false)} onPointerCancel={() => talking && talk(false)}
              />
              <Tool on={showing} onClick={() => void setShow(!showing)} icon={<VideoIcon />} label={showing ? 'Stop showing me' : 'Show me'} />
              <Tool onClick={() => void takePhoto()} disabled={!live || snapping} icon={snapping ? <Loader2Icon className="animate-spin" /> : <CameraIcon />} label="Photo" />
              <Tool onClick={() => { videoBox.current?.requestFullscreen?.().catch(() => {}); }} icon={<ExpandIcon />} label="Full screen" />
            </div>
          </div>

          {photos.length > 0 && (
            <Card className="gap-3 py-4">
              <CardHeader><CardTitle className="flex items-center gap-2 text-base"><ImageIcon className="size-4" /> Photos</CardTitle></CardHeader>
              <CardContent>
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {photos.map((p) => (
                    <button key={p.url} type="button" onClick={() => setViewing(p)} className="shrink-0 overflow-hidden rounded-lg border focus-visible:ring-ring/50 focus-visible:ring-[3px] outline-none">
                      <img src={p.url} alt={`Photo from ${p.at.toLocaleTimeString()}`} className="h-20 w-auto" />
                    </button>
                  ))}
                </div>
                <p className="text-muted-foreground mt-2 text-xs">Photos stay on this device until you close the page. Save the ones you want to keep.</p>
              </CardContent>
            </Card>
          )}

          <Card className="gap-3 py-4">
            <CardContent className="grid gap-3">
              <Meter label="Sound" value={st?.sound} mark={th.sound} className="bg-primary" />
              <Meter label="Movement" value={st?.motion} mark={th.motion} className="bg-accent-foreground" />
              <canvas ref={spark} className="h-16 w-full" aria-label="Sound and movement over the last two minutes" />
            </CardContent>
          </Card>
        </section>

        <aside className="grid content-start gap-5">
          <Card>
            <CardHeader><CardTitle>Baby screen</CardTitle></CardHeader>
            <CardContent className="grid gap-5">
              <ToggleGroup type="single" value={st?.mode ?? ''} onValueChange={(v) => v && send({ type: 'mode', mode: v as Mode })} aria-label="Screen mode" disabled={!st}>
                <ToggleGroupItem value="play"><PlayIcon /> Play</ToggleGroupItem>
                <ToggleGroupItem value="rest"><SunMediumIcon /> Rest</ToggleGroupItem>
                <ToggleGroupItem value="sleep"><MoonIcon /> Sleep</ToggleGroupItem>
              </ToggleGroup>
              <p className="text-muted-foreground -mt-2 text-sm">
                {!st ? 'Waiting for the baby screen…'
                  : st.mode === 'play' ? (st.left == null ? 'Playing.' : `Playing. ${clock(st.left)} of screen time left.`)
                    : st.mode === 'rest' ? 'Rest screen: a dim moon, no scenes.' : 'Sleep: screen dark, still watching.'}
                {st?.battery && ` Battery ${st.battery.level}%${st.battery.charging ? ', charging' : ''}.`}
              </p>
              {st && (st.mode === 'rest' || (st.mode === 'play' && st.left != null && st.left < 120)) && (
                <Button variant="outline" size="sm" className="-mt-2 justify-self-start" onClick={() => send({ type: 'extend' })}>10 more minutes</Button>
              )}
              <div className="grid gap-2">
                <Label>Age: <span className="text-primary">{ageLabel(months)}</span></Label>
                <Slider
                  min={0} max={36} step={1} value={[months]} disabled={!st} aria-label="Baby’s age in months"
                  onValueChange={(v) => setAge(v[0]!)} onValueCommit={(v) => { send({ type: 'age', months: v[0]! }); setTimeout(() => setAge(null), 1500); }}
                />
                <p className="text-muted-foreground text-sm">{stageFor(months).note}</p>
              </div>
              <div className="grid gap-2">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-extrabold">Scenes <span className="text-muted-foreground text-sm font-medium">({sceneList.length} for {STAGES.find((x) => x.id === stageId)?.label ?? 'this age'})</span></h3>
                  <label className="flex items-center gap-2 text-sm font-bold">
                    <Switch checked={st?.auto ?? true} onCheckedChange={(v) => send({ type: 'auto', on: v })} disabled={!st} /> Auto
                  </label>
                </div>
                <div className="flex flex-wrap gap-2">
                  {sceneList.map((x) => (
                    <Chip key={x.id} on={st?.mode === 'play' && st.scene === x.id} onClick={() => send({ type: 'scene', scene: x.id })}>{x.name}</Chip>
                  ))}
                </div>
                <p className="text-muted-foreground text-xs">With Auto on, the scene changes every 3 minutes.</p>
              </div>
              <div className="grid gap-2">
                <h3 className="flex items-center gap-2 font-extrabold"><MusicIcon className="size-4" /> Sounds</h3>
                <div className="flex flex-wrap gap-2">
                  {([['noise', 'White noise'], ['heart', 'Heartbeat'], ['lullaby', 'Lullaby']] as [Ambient, string][]).map(([k, l]) => (
                    <Chip key={k} on={!!st?.ambient.includes(k)} onClick={() => send({ type: 'ambient', sound: k, on: !st?.ambient.includes(k) })}>{l}</Chip>
                  ))}
                </div>
                <Label className="mt-2">Volume on the baby screen</Label>
                <Slider min={0} max={1} step={0.05} value={[st?.volume ?? 0.5]} disabled={!st} onValueChange={(v) => send({ type: 'volume', value: v[0]! })} aria-label="Volume" />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Alerts</CardTitle>
              {notifyAsk && (
                <CardAction>
                  <Button variant="outline" size="sm" onClick={() => void Notification.requestPermission().then(() => setNotifyAsk(false))}><BellIcon /> Notify me</Button>
                </CardAction>
              )}
            </CardHeader>
            <CardContent className="grid gap-4">
              <div className="grid gap-2">
                <Label>Alert when sound stays above <span className="text-primary">{th.sound}</span></Label>
                <Slider min={20} max={95} step={5} value={[th.sound]} onValueChange={(v) => setTh({ ...th, sound: v[0]! })} aria-label="Sound alert level" />
              </div>
              <div className="grid gap-2">
                <Label>Alert on movement during Sleep above <span className="text-primary">{th.motion}</span></Label>
                <Slider min={5} max={80} step={5} value={[th.motion]} onValueChange={(v) => setTh({ ...th, motion: v[0]! })} aria-label="Movement alert level" />
              </div>
              <ol className="grid max-h-72 gap-2 overflow-y-auto">
                {log.length === 0 && <li className="text-muted-foreground text-sm">No alerts yet.</li>}
                {log.map((e, i) => (
                  <li key={i} className={cn('rounded-lg border px-3 py-2 text-sm', e.urgent && 'border-primary/40 bg-primary/5')}>
                    <div className="flex justify-between gap-2"><strong>{e.title}</strong><time className="text-muted-foreground">{e.at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time></div>
                    <p className="text-muted-foreground">{e.body}</p>
                  </li>
                ))}
              </ol>
            </CardContent>
          </Card>
        </aside>
      </main>

      <PhotoDialog photo={viewing} name={info.name} onClose={() => setViewing(null)} />
    </div>
  );
}

type Corner = 'tl' | 'tr' | 'bl' | 'br';
// Bottom corners sit above the toolbar.
const CORNERS: Record<Corner, string> = { tl: 'top-3 left-3', tr: 'top-3 right-3', bl: 'bottom-24 left-3', br: 'bottom-24 right-3' };

/**
 * A small box over the video showing what is on the baby screen right now. Drag it to any
 * corner; it remembers where. While this parent uses Show me, the baby sees them, so the box
 * shows this parent's own camera instead.
 */
function ScreenMirror({ screenRef, selfRef, hasScreen, showingMe, shownBy }: {
  screenRef: React.RefObject<HTMLVideoElement | null>; selfRef: React.RefObject<HTMLVideoElement | null>;
  hasScreen: boolean; showingMe: boolean; shownBy: string;
}) {
  const [corner, setCorner] = useState<Corner>(() => prefs.get<Corner>('mirrorCorner', 'tr'));
  const [open, setOpen] = useState(() => prefs.get('mirrorOpen', true));
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const [dragging, setDragging] = useState(false);

  // The box takes the baby screen's shape (landscape tablet, portrait phone...).
  const fit = (v: HTMLVideoElement) => {
    if (v.videoWidth && v.videoHeight && box.current) box.current.style.aspectRatio = `${v.videoWidth} / ${v.videoHeight}`;
  };

  const down = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('button')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, moved: false };
    setDragging(true);
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || !box.current) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) d.moved = true;
    box.current.style.transform = `translate(${dx}px, ${dy}px)`;
  };
  const up = () => {
    const el = box.current, parent = el?.parentElement;
    drag.current = null;
    setDragging(false);
    if (!el || !parent) return;
    // Snap to the corner nearest to where it was dropped.
    const r = el.getBoundingClientRect(), p = parent.getBoundingClientRect();
    const right = r.left + r.width / 2 > p.left + p.width / 2;
    const bottom = r.top + r.height / 2 > p.top + p.height / 2;
    el.style.transform = '';
    const c: Corner = `${bottom ? 'b' : 't'}${right ? 'r' : 'l'}`;
    setCorner(c);
    prefs.set('mirrorCorner', c);
  };
  const toggle = (on: boolean) => { setOpen(on); prefs.set('mirrorOpen', on); };

  const visible = hasScreen || showingMe;
  const caption = showingMe ? 'Baby sees you' : shownBy ? `Baby sees ${shownBy}` : 'Baby’s screen';
  return (
    <>
      <div
        ref={box}
        className={cn('absolute z-10 w-[30%] max-w-56 min-w-28 touch-none overflow-hidden rounded-xl border-2 border-white/80 bg-black shadow-lg select-none aspect-video',
          CORNERS[corner], dragging ? 'cursor-grabbing' : 'cursor-grab transition-[top,left,right,bottom]', (!visible || !open) && 'hidden')}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        aria-label={caption}
      >
        <video ref={screenRef} playsInline autoPlay muted onResize={(e) => fit(e.currentTarget)} onLoadedMetadata={(e) => fit(e.currentTarget)}
          className={cn('pointer-events-none size-full object-contain', showingMe && 'hidden')} />
        <video ref={selfRef} playsInline autoPlay muted className={cn('mirror pointer-events-none size-full object-cover', !showingMe && 'hidden')} />
        {shownBy && !showingMe && (
          <div className="absolute inset-0 grid place-items-center bg-black/60 p-2 text-center text-[11px] font-bold text-white">{shownBy} is on the screen</div>
        )}
        <span className="absolute inset-x-0 bottom-0 truncate bg-black/55 px-2 py-0.5 text-[11px] font-bold text-white">{caption}</span>
        <button type="button" onClick={() => toggle(false)} aria-label="Hide the baby’s screen"
          className="absolute top-1 right-1 grid size-6 place-items-center rounded-full bg-black/55 text-white hover:bg-black/75 [&_svg]:size-3.5">
          <XIcon />
        </button>
      </div>
      {visible && !open && (
        <button type="button" onClick={() => toggle(true)}
          className={cn('absolute z-10 flex items-center gap-1.5 rounded-full bg-black/55 px-3 py-1.5 text-xs font-bold text-white backdrop-blur hover:bg-black/75 [&_svg]:size-4', CORNERS[corner])}>
          <MonitorIcon /> Baby’s screen
        </button>
      )}
    </>
  );
}

function Tool({ on, icon, label, className, ...props }: { on?: boolean; icon: ReactNode; label: string } & React.ComponentProps<'button'>) {
  return (
    <button
      type="button" aria-pressed={on}
      className={cn('flex min-w-14 flex-col items-center gap-1 rounded-xl px-2 py-2 text-[11px] font-bold text-white backdrop-blur transition-colors select-none disabled:opacity-40 sm:min-w-16 sm:px-3 sm:text-xs [&_svg]:size-5',
        on ? 'bg-primary' : 'bg-white/15 hover:bg-white/25', className)}
      {...props}
    >
      {icon}<span>{label}</span>
    </button>
  );
}

function Chip({ on, children, onClick }: { on: boolean; children: ReactNode; onClick: () => void }) {
  return (
    <button
      type="button" onClick={onClick} aria-pressed={on}
      className={cn('rounded-full border px-3 py-1.5 text-sm font-bold transition-colors outline-none focus-visible:ring-ring/50 focus-visible:ring-[3px]',
        on ? 'bg-primary text-primary-foreground border-transparent' : 'bg-card hover:bg-accent')}
    >
      {children}
    </button>
  );
}

function Meter({ label, value, mark, className }: { label: string; value?: number; mark: number; className: string }) {
  const bar = useRef<HTMLSpanElement>(null);
  const tick = useRef<HTMLSpanElement>(null);
  // Widths are set through the style object (CSSOM), which the strict CSP allows.
  useEffect(() => { if (bar.current) bar.current.style.width = `${value ?? 0}%`; }, [value]);
  useEffect(() => { if (tick.current) tick.current.style.left = `${mark}%`; }, [mark]);
  return (
    <div className="grid gap-1">
      <div className="flex justify-between text-sm font-bold"><span>{label}</span><span>{value ?? '–'}</span></div>
      <div className="bg-muted relative h-2.5 overflow-hidden rounded-full">
        <span ref={bar} className={cn('absolute inset-y-0 left-0 rounded-full transition-[width] duration-500', className)} />
        <span ref={tick} className="bg-foreground/60 absolute inset-y-0 w-0.5" />
      </div>
    </div>
  );
}

function PhotoDialog({ photo, name, onClose }: { photo: Photo | null; name: string; onClose: () => void }) {
  const file = useMemo(() => {
    if (!photo) return null;
    const d = photo.at, p = (n: number) => String(n).padStart(2, '0');
    const fname = `peekaboo-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.jpg`;
    return new File([photo.blob], fname, { type: 'image/jpeg' });
  }, [photo]);
  const canShare = !!file && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });
  return (
    <Dialog open={!!photo} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{name}</DialogTitle>
          <DialogDescription>{photo?.at.toLocaleString()}</DialogDescription>
        </DialogHeader>
        {photo && <img src={photo.url} alt={`Photo of ${name}`} className="w-full rounded-lg" />}
        <DialogFooter>
          {canShare && <Button variant="outline" onClick={() => void navigator.share({ files: [file!] }).catch(() => {})}><Share2Icon /> Share</Button>}
          {photo && file && <Button asChild><a href={photo.url} download={file.name}><DownloadIcon /> Download</a></Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
