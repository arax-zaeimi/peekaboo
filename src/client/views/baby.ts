import { ageLabel, stageFor, type BabyCommand, type BabyStatus, type Mode } from '../../shared/protocol.js';
import { sceneById, scenesFor, type Scene } from '../baby/scenes.js';
import { Sounds } from '../baby/sounds.js';
import { api } from '../lib/api.js';
import { BabyHost } from '../lib/call.js';
import { confirmDialog, h, mount, prefs, toast } from '../lib/dom.js';
import { forgetDevice } from '../lib/identity.js';
import type { Session } from '../lib/session.js';

const ROTATE_SEC = 180;

/** Baby screen: a start page, then a full-screen canvas the parents control. */
export function showBaby(s: Session): void {
  const age = h('input', { id: 'age', type: 'range', min: 0, max: 36, step: 1, value: prefs.get('months', 2) });
  const ageOut = h('strong');
  const note = h('p', { class: 'hint' });
  const showAge = () => { ageOut.textContent = ageLabel(Number(age.value)); note.textContent = stageFor(Number(age.value)).note; };
  age.oninput = showAge;
  const limit = h('select', { id: 'limit' },
    ...[['10', '10 minutes, then a rest screen'], ['20', '20 minutes, then a rest screen'], ['30', '30 minutes, then a rest screen'], ['0', 'Watch only: keep the screen dark']]
      .map(([v, t]) => h('option', { value: v }, t)));
  limit.value = String(prefs.get('limit', 20));
  const err = h('p', { class: 'error', role: 'alert' });
  const start = h('button', { class: 'btn primary wide huge', type: 'button' }, 'Start');
  const statusLine = h('p', { class: 'hint center' });
  const updateStatus = () => {
    const parents = s.devices.filter((d) => d.role === 'parent' && d.trusted && s.online.has(d.id)).length;
    statusLine.textContent = s.sig.up ? `Connected. ${parents ? `${parents} parent device${parents > 1 ? 's' : ''} online.` : 'No parent device online right now.'}` : 'Connecting…';
  };
  const unsubStatus = s.subscribe(updateStatus);
  // Until Start is tapped there is no camera: tell a calling parent so they see a clear message.
  const offBusy = s.sig.on((m) => {
    if (m.t === 'signal' && m.data.k === 'offer' && s.trustedPeer(m.from)?.role === 'parent') {
      s.sig.send(m.from, { k: 'busy', session: m.data.session, reason: 'not-started' });
    }
  });

  const removeSelf = async () => {
    if (!(await confirmDialog({ title: 'Disconnect this baby screen?', body: 'Parents will no longer be able to watch through this device. You can connect it again with a new code.', confirm: 'Disconnect', danger: true }))) return;
    try { await api.remove(s.identity.id); } catch { /* removed anyway below */ }
    await forgetDevice();
    location.href = '/';
  };

  mount(h('main', { class: 'screen narrow baby-start' },
    h('div', { class: 'logo', 'aria-hidden': 'true' }, h('span'), h('span'), h('span')),
    h('h1', {}, s.me.device.name),
    h('p', { class: 'lede' }, 'Place this device where your baby can see it, with the front camera facing them. Plug it in to charge.'),
    h('label', { for: 'age' }, 'Baby’s age: ', ageOut), age, note,
    h('label', { for: 'limit' }, 'Screen time'), limit,
    start, err, statusLine,
    h('p', { class: 'hint center' }, 'To leave the baby screen later, hold the top-left corner for 3 seconds.'),
    h('button', { class: 'btn link small center', type: 'button', onclick: () => void removeSelf() }, 'Disconnect this device'),
  ));
  showAge();
  updateStatus();

  start.onclick = async () => {
    err.textContent = '';
    prefs.set('months', Number(age.value));
    prefs.set('limit', Number(limit.value));
    try {
      start.disabled = true;
      await runBabyScreen(s, Number(age.value), Number(limit.value), () => showBaby(s));
      unsubStatus();
      offBusy();
    } catch (e) {
      start.disabled = false;
      err.textContent = window.isSecureContext
        ? `The camera or microphone is blocked (${(e as Error).message}). Allow them in the browser settings, then tap Start again.`
        : 'Cameras only work on a secure (https) page.';
    }
  };
}

async function runBabyScreen(s: Session, startMonths: number, limitMin: number, onExit: () => void): Promise<void> {
  const sounds = new Sounds();
  sounds.unlock(); // inside the Start tap, so audio is allowed
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
    audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: false },
  });

  const canvas = h('canvas', { class: 'stage' });
  const ctx = canvas.getContext('2d')!;
  const selfVideo = h('video', { class: 'offscreen', muted: true, playsinline: true, autoplay: true });
  selfVideo.setAttribute('playsinline', '');
  selfVideo.srcObject = stream;
  const parentVideo = h('video', { class: 'parent-video', playsinline: true, autoplay: true, hidden: true });
  parentVideo.setAttribute('playsinline', '');
  const voices = h('div', { class: 'offscreen' });
  const dot = h('span', { class: 'watch-dot', title: 'A parent is watching' });
  const ring = h('div', { class: 'exit-ring' });
  mount(h('div', { class: 'baby-run' }, canvas, parentVideo, selfVideo, voices, dot, ring));
  document.documentElement.requestFullscreen?.().catch(() => {});

  let wakeLock: WakeLockSentinel | null = null;
  const lock = async () => { try { wakeLock = await navigator.wakeLock?.request('screen'); } catch { /* unsupported */ } };
  void lock();
  const onVis = () => { if (document.visibilityState === 'visible') void lock(); };
  document.addEventListener('visibilitychange', onVis);

  // ---------- state ----------
  const st = {
    months: startMonths,
    limitMin,
    extraMin: 0,
    mode: (limitMin === 0 ? 'sleep' : 'play') as Mode,
    auto: true,
    playedSec: 0,
    sceneStart: 0,
    showing: null as string | null, // session id whose camera is shown full screen
  };
  let scene: Scene | null = null;
  const stage = () => stageFor(st.months);

  function setScene(id?: string) {
    const list = scenesFor(stage().id);
    const want = id ? sceneById(id) : undefined;
    scene = want && list.includes(want) ? want : list[Math.floor(Math.random() * list.length)]!;
    st.sceneStart = performance.now() / 1000;
    scene.start?.({ sounds });
  }
  function nextScene() {
    const list = scenesFor(stage().id);
    const i = scene ? list.indexOf(scene) : -1;
    setScene(list[(i + 1) % list.length]!.id);
  }
  function setMode(m: Mode) {
    st.mode = m;
    if (m === 'play' && (!scene || !scenesFor(stage().id).includes(scene))) setScene();
    if ('speechSynthesis' in window) speechSynthesis.cancel();
  }
  setMode(st.mode);

  // ---------- calls from parents ----------
  const remoteStreams = new Map<string, MediaStream>();
  const host = new BabyHost(s.identity, s.sig, () => s.ice(), (id) => s.trustedPeer(id), () => stream, {
    command: (cmd, session) => { onCommand(cmd, session); sendStatus(); },
    watchers: (n) => { dot.classList.toggle('on', n > 0); },
    remote: (session, rs) => {
      voices.querySelector(`[data-session="${CSS.escape(session)}"]`)?.remove();
      if (!rs) {
        remoteStreams.delete(session);
        if (st.showing === session) showParent(null);
        return;
      }
      remoteStreams.set(session, rs);
      // Each parent's voice plays here (they only send sound while talking).
      const a = h('audio', { autoplay: true, dataset: { session } });
      a.srcObject = rs;
      voices.append(a);
      void a.play().catch(() => {});
      if (st.showing === session) showParent(session);
    },
  });

  function showParent(session: string | null) {
    st.showing = session;
    const rs = session ? remoteStreams.get(session) : undefined;
    if (session && rs) {
      parentVideo.srcObject = rs;
      parentVideo.muted = true; // sound already plays through the voice element
      parentVideo.hidden = false;
      void parentVideo.play().catch(() => {});
      sounds.stopAll();
    } else {
      parentVideo.hidden = true;
      parentVideo.srcObject = null;
    }
  }

  function onCommand(cmd: BabyCommand, session: string) {
    switch (cmd.type) {
      case 'mode':
        if (cmd.mode === 'play') { st.playedSec = 0; st.extraMin = 0; if (st.limitMin === 0) st.limitMin = 20; }
        if (['play', 'rest', 'sleep'].includes(cmd.mode)) setMode(cmd.mode);
        break;
      case 'scene': st.auto = false; setScene(String(cmd.scene)); if (st.mode !== 'play') setMode('play'); break;
      case 'auto': st.auto = !!cmd.on; break;
      case 'age': st.months = Math.max(0, Math.min(36, Math.round(Number(cmd.months) || 0))); prefs.set('months', st.months); setScene(); break;
      case 'extend': st.extraMin += 10; if (st.mode === 'rest') setMode('play'); break;
      case 'ambient':
        if (!['noise', 'heart', 'lullaby'].includes(cmd.sound)) break;
        if (cmd.on) sounds.start(cmd.sound); else sounds.stop(cmd.sound);
        break;
      case 'volume': sounds.setVolume(Number(cmd.value)); break;
      case 'show-parent': showParent(cmd.on ? session : st.showing === session ? null : st.showing); break;
    }
  }

  // ---------- monitoring (measured here; only levels are sent, over the encrypted channel) ----------
  let soundPeak = 0, motionPeak = 0;
  const analyser = sounds.ctx!.createAnalyser();
  analyser.fftSize = 1024;
  sounds.ctx!.createMediaStreamSource(stream).connect(analyser);
  const buf = new Float32Array(analyser.fftSize);
  const small = h('canvas', { width: 80, height: 60 });
  const sctx = small.getContext('2d', { willReadFrequently: true })!;
  let prev: Uint8Array | null = null;
  const timers = [
    window.setInterval(() => {
      analyser.getFloatTimeDomainData(buf);
      let sum = 0;
      for (const v of buf) sum += v * v;
      const db = 20 * Math.log10(Math.sqrt(sum / buf.length) + 1e-8);
      soundPeak = Math.max(soundPeak, Math.max(0, Math.min(100, ((db + 60) / 50) * 100)));
    }, 100),
    window.setInterval(() => {
      if (selfVideo.readyState < 2) return;
      sctx.drawImage(selfVideo, 0, 0, 80, 60);
      const px = sctx.getImageData(0, 0, 80, 60).data;
      const gray = new Uint8Array(80 * 60);
      for (let i = 0; i < gray.length; i++) gray[i] = (px[i * 4]! + px[i * 4 + 1]! + px[i * 4 + 2]!) / 3;
      if (prev) {
        let changed = 0;
        for (let i = 0; i < gray.length; i++) if (Math.abs(gray[i]! - prev[i]!) > 25) changed++;
        motionPeak = Math.max(motionPeak, Math.min(100, (changed / gray.length) * 400));
      }
      prev = gray;
    }, 500),
    window.setInterval(() => sendStatus(), 1000),
  ];

  let battery: BabyStatus['battery'] = null;
  (navigator as Navigator & { getBattery?: () => Promise<{ level: number; charging: boolean; onlevelchange: unknown; onchargingchange: unknown }> })
    .getBattery?.().then((b) => {
      const upd = () => { battery = { level: Math.round(b.level * 100), charging: b.charging }; };
      upd(); b.onlevelchange = upd; b.onchargingchange = upd;
    }).catch(() => {});

  function sendStatus() {
    const limit = (st.limitMin + st.extraMin) * 60;
    host.broadcast({
      type: 'status',
      sound: Math.round(soundPeak),
      motion: Math.round(motionPeak),
      mode: st.mode,
      months: st.months,
      stage: stage().id,
      scene: scene?.id ?? null,
      auto: st.auto,
      ambient: sounds.playing(),
      volume: sounds.volume,
      left: st.limitMin > 0 ? Math.max(0, Math.round(limit - st.playedSec)) : null,
      battery,
      camera: stream.getVideoTracks()[0]?.readyState === 'live',
      showingParent: !!st.showing,
      showingParentId: st.showing ? host.parentOf(st.showing) : null,
      watching: host.watchingParents(),
    });
    soundPeak = 0;
    motionPeak = 0;
  }

  // ---------- drawing ----------
  let running = true;
  let last = performance.now() / 1000;
  const stars = Array.from({ length: 40 }, () => [Math.random(), Math.random(), Math.random()] as const);
  function drawNight(w: number, ht: number, t: number, moon: boolean) {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, w, ht);
    if (!moon) return;
    for (const [x, y, p] of stars) {
      ctx.globalAlpha = 0.15 + 0.15 * Math.sin(t * 0.5 + p * 6);
      ctx.fillStyle = '#fff';
      ctx.fillRect(x * w, y * ht, 2, 2);
    }
    ctx.globalAlpha = 0.35;
    const r = Math.min(w, ht) * 0.12;
    ctx.beginPath(); ctx.arc(w / 2, ht / 2, r, 0, Math.PI * 2); ctx.fillStyle = '#f6e7b0'; ctx.fill();
    ctx.beginPath(); ctx.arc(w / 2 + r * 0.45, ht / 2 - r * 0.3, r * 0.9, 0, Math.PI * 2); ctx.fillStyle = '#000'; ctx.fill();
    ctx.globalAlpha = 1;
  }
  function loop() {
    if (!running) return;
    const now = performance.now() / 1000;
    const dt = Math.min(0.1, now - last);
    last = now;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = canvas.clientWidth, ht = canvas.clientHeight;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(ht * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(ht * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (st.mode === 'play' && !st.showing) {
      st.playedSec += dt;
      if (st.limitMin > 0 && st.playedSec >= (st.limitMin + st.extraMin) * 60) { setMode('rest'); sendStatus(); }
      else if (st.auto && now - st.sceneStart > ROTATE_SEC) nextScene();
    }
    if (st.showing) drawNight(w, ht, now, false);
    else if (st.mode === 'play' && scene) scene.frame(ctx, w, ht, now - st.sceneStart, dt);
    else drawNight(w, ht, now, st.mode === 'rest');
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  // ---------- touch: scene taps, and a hidden exit for grown-ups ----------
  let exitTimer = 0;
  canvas.addEventListener('pointerdown', (e) => {
    if (e.clientX < 90 && e.clientY < 90) {
      ring.classList.add('on');
      exitTimer = window.setTimeout(() => { ring.classList.remove('on'); stop(); }, 3000);
      return;
    }
    sounds.unlock();
    if (st.mode === 'play') scene?.tap?.(e.clientX, e.clientY, performance.now() / 1000 - st.sceneStart);
  });
  const cancelExit = () => { clearTimeout(exitTimer); ring.classList.remove('on'); };
  canvas.addEventListener('pointerup', cancelExit);
  canvas.addEventListener('pointerleave', cancelExit);
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  function stop() {
    running = false;
    timers.forEach(clearInterval);
    host.dispose();
    sounds.stopAll();
    void sounds.ctx?.close();
    stream.getTracks().forEach((t) => t.stop());
    void wakeLock?.release().catch(() => {});
    document.removeEventListener('visibilitychange', onVis);
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    toast('Baby screen stopped.');
    onExit();
  }
}
