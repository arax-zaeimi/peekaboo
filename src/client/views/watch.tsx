import {
  BellIcon, CameraIcon, DownloadIcon, ExpandIcon, ImageIcon, Loader2Icon, MicIcon, MoonIcon, MusicIcon, PlayIcon, Share2Icon,
  SunMediumIcon, Volume2Icon, VolumeXIcon, VideoIcon, VideoOffIcon, ArrowLeftIcon, MonitorIcon, XIcon, SwitchCameraIcon, MoonStarIcon, LampIcon,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Ambient, BabyStatus, GuestPermission, Mode } from '../../shared/protocol';
import { AlertWatcher, type AlertKind } from '@/lib/alerts';
import { ALL_SCENES } from '@/baby/scenes';
import { AgeSetting } from '@/components/age-picker';
import { LightControl } from '@/components/night-light';
import { Songs } from '@/components/songs';
import { START_LIGHT } from '@/lib/light';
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
import { clock, dateTime, digits, Rich, t as msg, timeOfDay, useT } from '@/i18n';
import { useKeepPlaying, useNow } from '@/lib/hooks';
import { prefs } from '@/lib/prefs';
import type { Session } from '@/lib/session';
import { cn } from '@/lib/utils';

const AMBIENT: Ambient[] = ['noise', 'heart', 'lullaby'];

/** Night view on the watching phone: a brighter, higher-contrast grey picture that shows more in a dark room. */
export const NIGHT_VIEW = 'brightness-200 contrast-125 grayscale';

/** Alerts are kept by kind, so the log follows a change of language. */
const alertText = (k: AlertKind) => {
  const a = msg().watch.alert;
  return { title: a[`${k}Title`], body: a[`${k}Body`] };
};

interface Photo { url: string; blob: Blob; at: Date }
interface LogEntry { at: Date; kind: AlertKind; urgent: boolean }

/**
 * `guest`: a shared view. It never changes the age or the camera; talking, Show me, photos and
 * changing the screen only if the parent's link allows (the baby screen checks too).
 */
export function Watch({ session: s, babyId, approvals, guest }: {
  session: Session; babyId: string; approvals?: ReactNode; guest?: { endsAt: number; back?: ReactNode; allow: GuestPermission[] };
}) {
  const t = useT();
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
  const [needsTap, setNeedsTap] = useState(false); // the browser blocked sound until a tap
  const [talking, setTalking] = useState(false);
  const [showing, setShowing] = useState(false);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [viewing, setViewing] = useState<Photo | null>(null);
  /** Parents can do everything; a guest only what its link allows. */
  const may = (k: GuestPermission) => !guest || guest.allow.includes(k);
  const [snapping, setSnapping] = useState(false);
  /** Night view: this phone brightens the picture; a parent's baby screen also opens up its camera. */
  const [night, setNight] = useState(false);
  const [flash, setFlash] = useState(false);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [th, setTh] = useState(() => prefs.get('thresholds', { sound: 60, motion: 25 }));
  const [age, setAge] = useState<number | null>(null);
  const [notifyAsk, setNotifyAsk] = useState(() => 'Notification' in window && Notification.permission === 'default');
  const samples = useRef<{ sound: number; motion: number }[]>([]);
  const watcher = useRef(new AlertWatcher());
  const showSince = useRef(0);
  const thRef = useRef(th);
  thRef.current = th;
  const audioCtx = useRef<AudioContext | null>(null);

  useEffect(() => { if (!guest) prefs.set('lastWatch', babyId); }, [babyId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { prefs.set('thresholds', th); }, [th]);

  // ---------- alerts ----------
  const beep = () => {
    try {
      audioCtx.current ??= new AudioContext();
      const a = audioCtx.current;
      [880, 660].forEach((f, i) => {
        const o = a.createOscillator(), g = a.createGain();
        const at = a.currentTime + i * 0.25;
        o.frequency.value = f;
        g.gain.setValueAtTime(0.2, at);
        g.gain.exponentialRampToValueAtTime(0.0001, at + 0.22);
        o.connect(g).connect(a.destination);
        o.start(at); o.stop(at + 0.25);
      });
    } catch { /* audio not allowed yet */ }
  };
  const alertNow = (kind: AlertKind, quiet = false) => {
    setLog((l) => [{ at: new Date(), kind, urgent: !quiet }, ...l].slice(0, 30));
    if (quiet) return;
    beep();
    if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
      const { title, body } = alertText(kind);
      new Notification(msg().watch.notification(title), { body, tag: `peekaboo-${kind}` });
    }
  };
  const alertRef = useRef(alertNow);
  alertRef.current = alertNow;

  /**
   * Full screen for the video and its controls. iPhones only let a video itself go full screen,
   * in the system player, so that is the fallback (also for older Safari's prefixed version).
   */
  const fullScreen = () => {
    const box = videoBox.current as (HTMLDivElement & { webkitRequestFullscreen?: () => void }) | null;
    const v = feed.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
    const own = () => { try { v?.webkitEnterFullscreen?.(); } catch { /* not ready yet */ } };
    if (document.fullscreenElement) { void document.exitFullscreen().catch(() => {}); return; }
    if (box?.requestFullscreen && document.fullscreenEnabled) { box.requestFullscreen().catch(own); return; }
    if (box?.webkitRequestFullscreen) { box.webkitRequestFullscreen(); return; }
    own();
  };

  /** Turns sound on from a tap, which browsers accept as permission to play it. */
  const unmute = () => {
    const v = feed.current;
    setMuted(false);
    setNeedsTap(false);
    if (v) { v.muted = false; v.play().catch(() => {}); }
  };

  // Leaving full screen on an iPhone pauses the video: start it again straight away.
  useKeepPlaying([feed, screenView, selfView], () => { setMuted(true); setNeedsTap(true); });

  // ---------- the call ----------
  useEffect(() => {
    if (!baby || !info || baby.role !== 'baby') { location.hash = ''; return; }
    const c = new ParentCall(s.identity, baby, s.sig, () => s.ice(), {
      state(x) {
        setState(x);
        if (x === 'security') alertRef.current('security');
      },
      stream(stream) {
        const v = feed.current!;
        if (v.srcObject !== stream) v.srcObject = stream;
        v.play().catch(() => {
          // Browsers block sound until the person has tapped the page (a guest opening a link
          // hasn't). Start the picture silently, which is always allowed, and offer sound.
          v.muted = true;
          setMuted(true);
          setNeedsTap(true);
          v.play().catch(() => {});
        });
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
      if (watcher.current.silent()) alertRef.current('noSignal');
    }, 2000);
    return () => {
      clearInterval(watchdog);
      unsub();
      c.hangup();
      call.current = null;
      setTalking(false);
      void audioCtx.current?.close();
    };
  }, [babyId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => photos.forEach((p) => URL.revokeObjectURL(p.url)), []); // eslint-disable-line react-hooks/exhaustive-deps

  const nameOf = (id: string) => s.device(id)?.name ?? msg().watch.someone;

  function onStatus(x: BabyStatus) {
    setSt(x);
    samples.current.push({ sound: x.sound, motion: x.motion });
    if (samples.current.length > 120) samples.current.shift();
    drawSpark();
    // Another parent tapped Show me after us: the baby now sees them, so turn our camera off.
    const shownBy = x.showingParentId && x.showingParentId !== s.identity.id ? nameOf(x.showingParentId) : '';
    if (call.current?.showing && shownBy && Date.now() - showSince.current > 4000) {
      toast(msg().watch.takenOver(shownBy));
      void setShow(false);
    }
    for (const a of watcher.current.status(x, thRef.current)) alertRef.current(a.kind, a.quiet);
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
    call.current?.setTalk(on).catch(() => { setTalking(false); toast.error(msg().watch.micError); });
  };

  async function setShow(on: boolean) {
    try {
      const cam = await call.current!.setShowMe(on);
      if (cam) showSince.current = Date.now();
      if (selfView.current) selfView.current.srcObject = cam;
      setShowing(!!cam);
    } catch {
      toast.error(msg().watch.cameraError);
    }
  }

  const takePhoto = async () => {
    if (snapping) return;
    setSnapping(true);
    setFlash(true);
    setTimeout(() => setFlash(false), 180);
    // Full quality from the baby screen's own camera; if that doesn't arrive, a still of the video here.
    const bytes = await call.current?.requestPhoto(10_000);
    let blob: Blob | null | undefined = bytes && new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'image/jpeg' });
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
    if (!blob) { toast.error(msg().watch.photoFailed); return; }
    const p = { url: URL.createObjectURL(blob), blob, at: new Date() };
    setPhotos((list) => [p, ...list].slice(0, 30));
    toast.success(msg().watch.photoTaken);
  };

  if (!baby || !info) return null;
  const live = state === 'live';
  // A phone app as the baby screen only watches: no scenes or sounds, movement reading or night view.
  const basic = !!st?.basic;
  // Scenes, sounds and screen time: every web baby screen, and the phone app while it is open in front.
  const scenes = !basic || !!st?.scenes;
  const also = (st?.watching ?? []).filter((id) => id !== s.identity.id).map(nameOf);
  const shownBy = st?.showingParentId && st.showingParentId !== s.identity.id ? nameOf(st.showingParentId) : '';
  const stageId = st?.stage;
  const sceneList = ALL_SCENES.filter((x) => stageId && (x.stages as string[]).includes(stageId));
  const months = age ?? st?.months ?? 2;
  const light = live ? st?.light ?? 0 : 0;

  return (
    <div className="min-h-dvh">
      <header className="bg-background/85 sticky top-0 z-40 border-b backdrop-blur pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-2 px-4">
          {guest ? guest.back ?? <span className="w-16" /> : <Button variant="ghost" size="sm" asChild><a href="#monitor"><ArrowLeftIcon className="flip-rtl" /> {t.hub.nav.monitor}</a></Button>}
          <div className="min-w-0 flex-1 text-center">
            <h1 className="truncate font-extrabold">{info.name}</h1>
            {guest && <GuestClock endsAt={guest.endsAt} />}
          </div>
          <Badge variant={live ? 'success' : state === 'security' || state === 'offline' ? 'warning' : 'secondary'}>
            {live && <span className="live-dot bg-success size-1.5 rounded-full" />}{t.watch.states[state]}
          </Badge>
        </div>
      </header>

      <main className="mx-auto grid max-w-6xl gap-5 px-4 py-5 pb-[max(2rem,env(safe-area-inset-bottom))] lg:grid-cols-[1fr_380px]">
        <section className="grid content-start gap-4">
          {approvals}
          <div ref={videoBox} className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-black shadow-lg sm:aspect-video">
            <video ref={feed} playsInline autoPlay muted={muted} className={cn('size-full object-contain', night && NIGHT_VIEW)} />
            {!live && (
              <div className="absolute inset-0 grid place-items-center text-center text-white">
                <div className="grid justify-items-center gap-3 px-6">
                  {state === 'connecting' || state === 'reconnecting' ? <Loader2Icon className="size-10 animate-spin opacity-80" /> : <VideoOffIcon className="size-10 opacity-70" />}
                  <p className="text-lg font-bold">{state === 'connecting' ? t.watch.connectingSecurely : t.watch.states[state]}</p>
                  {state === 'not-started' && <p className="text-sm opacity-80">{t.watch.tapStart}</p>}
                  {state === 'stopped' && (
                    <>
                      <p className="text-sm opacity-80">{t.watch.stoppedHint}</p>
                      <Button onClick={() => void call.current?.start()}><VideoIcon /> {t.watch.tools.startCamera}</Button>
                    </>
                  )}
                </div>
              </div>
            )}
            {needsTap && live && (
              <button type="button" onClick={unmute} className="absolute inset-x-0 top-1/2 mx-auto flex w-fit -translate-y-1/2 items-center gap-2 rounded-full bg-black/65 px-5 py-3 font-bold text-white shadow-lg backdrop-blur">
                <Volume2Icon className="size-5" /> {t.watch.tapForSound}
              </button>
            )}
            <ScreenMirror screenRef={screenView} selfRef={selfView} hasScreen={hasScreen && live} showingMe={showing} shownBy={shownBy} />
            {flash && <div className="absolute inset-0 bg-white/70" />}
            <div className="absolute start-3 top-3 grid justify-items-start gap-2">
              {showing && <Badge className="bg-primary/90"><VideoIcon /> {t.watch.canSeeYou}</Badge>}
              {(also.length > 0 || shownBy) && (
                <Badge variant="secondary" className="bg-black/55 text-white">
                  {[also.length ? t.watch.alsoWatching(also.join(t.watch.listJoin)) : '', shownBy ? t.watch.onScreen(shownBy) : ''].filter(Boolean).join(' · ')}
                </Badge>
              )}
            </div>
            <div className="absolute inset-x-0 bottom-0 flex justify-center-safe gap-1.5 overflow-x-auto bg-gradient-to-t from-black/70 to-transparent p-2 pt-10 [scrollbar-width:none] sm:gap-2 sm:p-3">
              <Tool on={!muted} onClick={() => { if (muted) unmute(); else setMuted(true); }} icon={muted ? <VolumeXIcon /> : <Volume2Icon />} label={muted ? t.watch.tools.muted : t.watch.tools.sound} />
              {may('talk') && (
              <Tool
                on={talking} icon={<MicIcon />} label={talking ? t.watch.tools.stopTalking : t.watch.tools.talk}
                onClick={() => talk(!talking)}
              />
              )}
              {may('show') && <Tool on={showing} onClick={() => void setShow(!showing)} icon={<VideoIcon />} label={showing ? t.watch.tools.stopShowing : t.watch.tools.showMe} />}
              {!guest && (st?.cameras ?? 0) > 1 && (
                <Tool
                  onClick={() => send({ type: 'camera', facing: st?.facing === 'environment' ? 'user' : 'environment' })} disabled={!live}
                  icon={<SwitchCameraIcon />} label={t.watch.tools.switchCamera}
                />
              )}
              {basic && <Tool disabled={!live} onClick={() => send({ type: 'stop' })} icon={<VideoOffIcon />} label={t.watch.tools.stopCamera} />}
              {!basic && <Tool on={night} onClick={() => { const on = !night; setNight(on); if (!guest) send({ type: 'night', on }); }} icon={<MoonStarIcon />} label={t.watch.tools.night} />}
              {may('screen') && (
                <Tool on={light > 0} disabled={!live} onClick={() => send({ type: 'light', level: light ? 0 : START_LIGHT })} icon={<LampIcon />} label={t.watch.tools.light} />
              )}
              {may('photo') && <Tool onClick={() => void takePhoto()} disabled={!live || snapping} icon={snapping ? <Loader2Icon className="animate-spin" /> : <CameraIcon />} label={t.watch.tools.photo} />}
              <Tool onClick={fullScreen} icon={<ExpandIcon />} label={t.watch.tools.fullScreen} />
            </div>
          </div>

          {may('screen') && light > 0 && (
            <Card className="py-4">
              <CardContent><LightControl level={light} send={(level) => send({ type: 'light', level })} /></CardContent>
            </Card>
          )}

          {photos.length > 0 && (
            <Card className="gap-3 py-4">
              <CardHeader><CardTitle className="flex items-center gap-2 text-base"><ImageIcon className="size-4" /> {t.watch.photos}</CardTitle></CardHeader>
              <CardContent>
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {photos.map((p) => (
                    <button key={p.url} type="button" onClick={() => setViewing(p)} className="shrink-0 overflow-hidden rounded-lg border focus-visible:ring-ring/50 focus-visible:ring-[3px] outline-none">
                      <img src={p.url} alt={t.watch.photoAlt(timeOfDay(p.at))} className="h-20 w-auto" />
                    </button>
                  ))}
                </div>
                <p className="text-muted-foreground mt-2 text-xs">{t.watch.photosNote}</p>
              </CardContent>
            </Card>
          )}

          <Card className="gap-3 py-4">
            <CardContent className="grid gap-3">
              <Meter label={t.watch.sound} value={st?.sound} mark={th.sound} className="bg-primary" />
              {!basic && <Meter label={t.watch.movement} value={st?.motion} mark={th.motion} className="bg-accent-foreground" />}
              <canvas ref={spark} className="h-16 w-full" aria-label={t.watch.sparkAria} />
            </CardContent>
          </Card>
        </section>

        <aside className="grid content-start gap-5">
          {guest && <p className="text-muted-foreground bg-card shadow-soft rounded-2xl border p-4 text-sm">{guest.allow.length ? t.hub.guest.chosen : t.hub.guest.viewOnly}</p>}
          {may('screen') && <Card>
            <CardHeader><CardTitle>{t.watch.screen}</CardTitle></CardHeader>
            <CardContent className="grid gap-5">
              <ToggleGroup type="single" value={st?.mode ?? ''} onValueChange={(v) => v && send({ type: 'mode', mode: v as Mode })} aria-label={t.baby.modeAria} disabled={!st}>
                {scenes && <ToggleGroupItem value="play"><PlayIcon /> {t.modes.play}</ToggleGroupItem>}
                <ToggleGroupItem value="rest"><SunMediumIcon /> {t.modes.rest}</ToggleGroupItem>
                <ToggleGroupItem value="sleep"><MoonIcon /> {t.modes.sleep}</ToggleGroupItem>
              </ToggleGroup>
              <p className="text-muted-foreground -mt-2 text-sm">
                {!st ? t.watch.waiting
                  : !scenes ? `${st.mode === 'rest' ? t.watch.restNote : t.watch.sleepNote} ${t.hub.phoneBaby.scenesNote}`
                  : st.mode === 'play' ? (st.left == null ? t.watch.playing : t.watch.playingLeft(clock(st.left)))
                    : st.mode === 'rest' ? t.watch.restNote : t.watch.sleepNote}
                {st?.battery && t.watch.battery(st.battery.level, st.battery.charging)}
              </p>
              {st && scenes && (st.mode === 'rest' || (st.mode === 'play' && st.left != null && st.left < 120)) && (
                <Button variant="outline" size="sm" className="-mt-2 justify-self-start" onClick={() => send({ type: 'extend' })}>{t.watch.tenMore}</Button>
              )}
              {!guest && scenes && (
                <AgeSetting months={months} disabled={!st} onSave={(m) => { setAge(m); send({ type: 'age', months: m }); setTimeout(() => setAge(null), 1500); }} />
              )}
              {scenes && <div className="grid gap-2">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-extrabold">{t.watch.scenes} <span className="text-muted-foreground text-sm font-medium">{t.watch.scenesFor(sceneList.length, (stageId && t.stages[stageId]?.label) || t.watch.thisAge)}</span></h3>
                  <label className="flex items-center gap-2 text-sm font-bold">
                    <Switch checked={st?.auto ?? true} onCheckedChange={(v) => send({ type: 'auto', on: v })} disabled={!st} /> {t.watch.auto}
                  </label>
                </div>
                <div className="flex flex-wrap gap-2">
                  {sceneList.map((x) => (
                    <Chip key={x.id} on={st?.mode === 'play' && st.scene === x.id} onClick={() => send({ type: 'scene', scene: x.id })}>{t.scenes[x.id] ?? x.name}</Chip>
                  ))}
                </div>
                <p className="text-muted-foreground text-xs">{t.watch.autoNote}</p>
              </div>}
              {scenes && <div className="grid gap-2">
                <h3 className="flex items-center gap-2 font-extrabold"><MusicIcon className="size-4" /> {t.watch.soundsTitle}</h3>
                <div className="flex flex-wrap gap-2">
                  {AMBIENT.map((k) => (
                    <Chip key={k} on={!!st?.ambient.includes(k)} onClick={() => send({ type: 'ambient', sound: k, on: !st?.ambient.includes(k) })}>{t.watch.ambient[k]}</Chip>
                  ))}
                </div>
                <Label className="mt-2">{t.watch.volume}</Label>
                <Slider min={0} max={1} step={0.05} value={[st?.volume ?? 0.5]} disabled={!st} onValueChange={(v) => send({ type: 'volume', value: v[0]! })} aria-label={t.watch.volume} />
              </div>}
            </CardContent>
          </Card>}

          {may('songs') && <Card>
            <CardContent>
              <Songs session={s} playing={st?.song} ready={!!st} phone={basic && !st?.songs} readOnly={!!guest} onPlay={(id, loop) => send({ type: 'song', id, loop })} />
            </CardContent>
          </Card>}

          <Card>
            <CardHeader>
              <CardTitle>{t.watch.alerts}</CardTitle>
              {notifyAsk && (
                <CardAction>
                  <Button variant="outline" size="sm" onClick={() => void Notification.requestPermission().then(() => setNotifyAsk(false))}><BellIcon /> {t.watch.notifyMe}</Button>
                </CardAction>
              )}
            </CardHeader>
            <CardContent className="grid gap-4">
              <div className="grid gap-2">
                <Label className="block"><Rich text={t.watch.soundLevel(th.sound)} /></Label>
                <Slider min={20} max={95} step={5} value={[th.sound]} onValueChange={(v) => setTh({ ...th, sound: v[0]! })} aria-label={t.watch.soundAria} />
              </div>
              {!basic && <div className="grid gap-2">
                <Label className="block"><Rich text={t.watch.motionLevel(th.motion)} /></Label>
                <Slider min={5} max={80} step={5} value={[th.motion]} onValueChange={(v) => setTh({ ...th, motion: v[0]! })} aria-label={t.watch.motionAria} />
              </div>}
              <ol className="grid max-h-72 gap-2 overflow-y-auto">
                {log.length === 0 && <li className="text-muted-foreground text-sm">{t.watch.noAlerts}</li>}
                {log.map((e, i) => { const a = { title: t.watch.alert[`${e.kind}Title`], body: t.watch.alert[`${e.kind}Body`] }; return (
                  <li key={i} className={cn('rounded-lg border px-3 py-2 text-sm', e.urgent && 'border-primary/40 bg-primary/5')}>
                    <div className="flex justify-between gap-2"><strong>{a.title}</strong><time className="text-muted-foreground">{timeOfDay(e.at)}</time></div>
                    <p className="text-muted-foreground">{a.body}</p>
                  </li>
                ); })}
              </ol>
            </CardContent>
          </Card>
        </aside>
      </main>

      <PhotoDialog photo={viewing} name={info.name} onClose={() => setViewing(null)} />
    </div>
  );
}

function GuestClock({ endsAt }: { endsAt: number }) {
  const t = useT();
  const now = useNow(1000);
  return <p className="text-muted-foreground tnum text-xs font-semibold">{t.hub.guest.endsIn(clock(Math.max(0, (endsAt - now) / 1000)))}</p>;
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
  const t = useT();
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
  const caption = showingMe ? t.watch.mirror.seesYou : shownBy ? t.watch.mirror.sees(shownBy) : t.watch.mirror.screen;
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
          <div className="absolute inset-0 grid place-items-center bg-black/60 p-2 text-center text-[11px] font-bold text-white">{t.watch.mirror.onScreen(shownBy)}</div>
        )}
        <span className="absolute inset-x-0 bottom-0 truncate bg-black/55 px-2 py-0.5 text-[11px] font-bold text-white">{caption}</span>
        <button type="button" onClick={() => toggle(false)} aria-label={t.watch.mirror.hide}
          className="absolute end-1 top-1 grid size-6 place-items-center rounded-full bg-black/55 text-white hover:bg-black/75 [&_svg]:size-3.5">
          <XIcon />
        </button>
      </div>
      {visible && !open && (
        <button type="button" onClick={() => toggle(true)}
          className={cn('absolute z-10 flex items-center gap-1.5 rounded-full bg-black/55 px-3 py-1.5 text-xs font-bold text-white backdrop-blur hover:bg-black/75 [&_svg]:size-4', CORNERS[corner])}>
          <MonitorIcon /> {t.watch.mirror.screen}
        </button>
      )}
    </>
  );
}

function Tool({ on, icon, label, className, ...props }: { on?: boolean; icon: ReactNode; label: string } & React.ComponentProps<'button'>) {
  return (
    <button
      type="button" aria-pressed={on}
      className={cn('flex min-w-14 shrink-0 flex-col items-center gap-1 rounded-xl px-2 py-2 text-[11px] font-bold text-white backdrop-blur transition-colors select-none disabled:opacity-40 sm:min-w-16 sm:px-3 sm:text-xs [&_svg]:size-5',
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
  useEffect(() => { if (tick.current) tick.current.style.insetInlineStart = `${mark}%`; }, [mark]);
  return (
    <div className="grid gap-1">
      <div className="flex justify-between text-sm font-bold"><span>{label}</span><span>{value == null ? '–' : digits(value)}</span></div>
      <div className="bg-muted relative h-2.5 overflow-hidden rounded-full">
        <span ref={bar} className={cn('absolute inset-y-0 start-0 rounded-full transition-[width] duration-500', className)} />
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
  const t = useT();
  const canShare = !!file && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });
  return (
    <Dialog open={!!photo} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{name}</DialogTitle>
          <DialogDescription>{photo && dateTime(photo.at)}</DialogDescription>
        </DialogHeader>
        {photo && <img src={photo.url} alt={t.watch.photoOf(name)} className="w-full rounded-lg" />}
        <DialogFooter>
          {canShare && <Button variant="outline" onClick={() => void navigator.share({ files: [file!] }).catch(() => {})}><Share2Icon /> {t.watch.share}</Button>}
          {photo && file && <Button asChild><a href={photo.url} download={file.name}><DownloadIcon /> {t.watch.download}</a></Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
