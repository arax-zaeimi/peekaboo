import { ageLabel, stageFor, type Ambient, type BabyStatus, type Mode } from '../../shared/protocol.js';
import { ALL_SCENES } from '../baby/scenes.js';
import { ParentCall, type CallState } from '../lib/call.js';
import { h, icon, mount, prefs, toast } from '../lib/dom.js';
import type { Session } from '../lib/session.js';

const STATE_TEXT: Record<CallState, string> = {
  connecting: 'Connecting…',
  live: 'Live',
  reconnecting: 'Reconnecting…',
  'not-started': 'Tap Start on the baby screen',
  offline: 'Baby screen is off',
  security: 'Couldn’t verify the baby screen',
};

export function showWatch(s: Session, babyId: string): () => void {
  const baby = s.trustedPeer(babyId);
  const info = s.device(babyId);
  if (!baby || !info || baby.role !== 'baby') {
    location.hash = '';
    return () => {};
  }

  // ---------- elements ----------
  const feed = h('video', { class: 'feed', playsinline: true, autoplay: true });
  feed.setAttribute('playsinline', '');
  const selfView = h('video', { class: 'self-view', playsinline: true, autoplay: true, muted: true, hidden: true });
  selfView.setAttribute('playsinline', '');
  const placeholder = h('div', { class: 'placeholder' }, h('div', { class: 'spinner light', 'aria-hidden': 'true' }), h('p', {}, 'Connecting securely…'));
  const pill = h('span', { class: 'pill' }, 'Connecting…');
  const showingBanner = h('div', { class: 'showing-banner', hidden: true }, icon('camera', 'icon small'), 'Your baby can see and hear you');
  const others = h('div', { class: 'others', hidden: true, 'aria-live': 'polite' });

  const listenBtn = h('button', { class: 'tool on', type: 'button', 'aria-pressed': 'true' }, icon('speaker'), h('span', {}, 'Sound'));
  const talkBtn = h('button', { class: 'tool', type: 'button' }, icon('mic'), h('span', {}, 'Hold to talk'));
  const showBtn = h('button', { class: 'tool', type: 'button', 'aria-pressed': 'false' }, icon('camera'), h('span', {}, 'Show me'));
  const fullBtn = h('button', { class: 'tool', type: 'button' }, icon('expand'), h('span', {}, 'Full screen'));

  const modeBtns = (['play', 'rest', 'sleep'] as Mode[]).map((m) =>
    h('button', { type: 'button', dataset: { mode: m } }, m === 'play' ? 'Play' : m === 'rest' ? 'Rest' : 'Sleep'));
  const timer = h('p', { class: 'hint' }, 'Waiting for the baby screen…');
  const extendBtn = h('button', { class: 'btn ghost small', type: 'button', hidden: true }, '10 more minutes');
  const age = h('input', { id: 'age', type: 'range', min: 0, max: 36, step: 1, value: 2 });
  const ageOut = h('strong', {}, '');
  const stageNote = h('p', { class: 'hint' });
  const auto = h('input', { id: 'auto', type: 'checkbox', checked: true });
  const scenes = h('div', { class: 'chips' });
  const ambientBtns = ([['noise', 'White noise'], ['heart', 'Heartbeat'], ['lullaby', 'Lullaby']] as [Ambient, string][]).map(([k, label]) =>
    h('button', { type: 'button', class: 'chip', dataset: { sound: k } }, label));
  const vol = h('input', { id: 'vol', type: 'range', min: 0, max: 1, step: 0.05, value: 0.5 });

  const soundVal = h('strong', {}, '–');
  const motionVal = h('strong', {}, '–');
  const soundBar = h('i');
  const motionBar = h('i');
  const soundMark = h('b');
  const motionMark = h('b');
  const spark = h('canvas', { class: 'spark', height: 64, 'aria-label': 'Sound and movement over the last two minutes' });
  const th = prefs.get('thresholds', { sound: 60, motion: 25 });
  const soundTh = h('input', { id: 'soundTh', type: 'range', min: 20, max: 95, step: 5, value: th.sound });
  const motionTh = h('input', { id: 'motionTh', type: 'range', min: 5, max: 80, step: 5, value: th.motion });
  const soundThOut = h('strong');
  const motionThOut = h('strong');
  const log = h('ol', { class: 'log' }, h('li', { class: 'empty' }, 'No alerts yet.'));
  const notifyBtn = h('button', { class: 'btn ghost small', type: 'button', hidden: !('Notification' in window) || Notification.permission !== 'default' }, icon('bell', 'icon small'), 'Turn on notifications');

  const videoBox = h('div', { class: 'video-box' }, feed, placeholder, selfView, showingBanner, others,
    h('div', { class: 'tools' }, listenBtn, talkBtn, showBtn, fullBtn));

  mount(h('div', { class: 'page watch-page' },
    h('header', { class: 'top' },
      h('a', { class: 'btn link back', href: '#' }, icon('back', 'icon small'), 'Home'),
      h('h1', { class: 'top-title' }, info.name),
      pill,
    ),
    h('main', { class: 'watch' },
      h('section', { class: 'watch-main' },
        videoBox,
        h('div', { class: 'meters' },
          h('div', { class: 'meter' }, h('div', { class: 'meter-head' }, h('span', {}, 'Sound'), soundVal), h('div', { class: 'track' }, soundBar, soundMark)),
          h('div', { class: 'meter motion' }, h('div', { class: 'meter-head' }, h('span', {}, 'Movement'), motionVal), h('div', { class: 'track' }, motionBar, motionMark)),
          spark,
        ),
      ),
      h('aside', { class: 'watch-side' },
        h('section', { class: 'panel' },
          h('h2', {}, 'Baby screen'),
          h('div', { class: 'seg', role: 'group', 'aria-label': 'Screen mode' }, ...modeBtns),
          timer, extendBtn,
          h('label', { for: 'age' }, 'Age: ', ageOut), age, stageNote,
          h('div', { class: 'row between' }, h('h3', {}, 'Scenes'), h('label', { class: 'check', for: 'auto' }, auto, 'Change every 3 min')),
          scenes,
          h('h3', {}, 'Sounds'),
          h('div', { class: 'chips' }, ...ambientBtns),
          h('label', { for: 'vol' }, 'Volume on the baby screen'), vol,
        ),
        h('section', { class: 'panel' },
          h('div', { class: 'row between' }, h('h2', {}, 'Alerts'), notifyBtn),
          h('label', { for: 'soundTh' }, 'Alert when sound stays above ', soundThOut), soundTh,
          h('label', { for: 'motionTh' }, 'Alert on movement during Sleep above ', motionThOut), motionTh,
          log,
        ),
      ),
    ),
  ));

  // ---------- call ----------
  const call = new ParentCall(s.identity, baby, s.sig, () => s.ice(), {
    state(st) {
      pill.textContent = STATE_TEXT[st];
      pill.className = `pill ${st === 'live' ? 'live' : st === 'security' || st === 'offline' ? 'warn' : ''}`;
      placeholder.hidden = st === 'live';
      placeholder.querySelector('p')!.textContent = st === 'live' ? '' : STATE_TEXT[st];
      if (st === 'security') alertNow('Security check failed', 'The baby screen’s identity could not be verified, so the video was not opened. Check both devices show the correct time, then try again.');
    },
    stream(stream) {
      if (feed.srcObject !== stream) feed.srcObject = stream;
      feed.play().catch(() => {});
    },
    status: onStatus,
  });
  void call.start();
  const unsubPresence = s.subscribe(() => { if (s.online.has(babyId)) call.kick(); });

  // ---------- controls ----------
  modeBtns.forEach((b) => { b.onclick = () => call.send({ type: 'mode', mode: b.dataset.mode as Mode }); });
  extendBtn.onclick = () => call.send({ type: 'extend' });
  auto.onchange = () => call.send({ type: 'auto', on: auto.checked });
  ambientBtns.forEach((b) => { b.onclick = () => call.send({ type: 'ambient', sound: b.dataset.sound as Ambient, on: !b.classList.contains('on') }); });
  vol.oninput = () => call.send({ type: 'volume', value: Number(vol.value) });
  let draggingAge = false;
  age.addEventListener('pointerdown', () => { draggingAge = true; });
  age.addEventListener('input', () => showAge(Number(age.value)));
  age.addEventListener('change', () => { draggingAge = false; call.send({ type: 'age', months: Number(age.value) }); });
  function showAge(m: number) { ageOut.textContent = ageLabel(m); stageNote.textContent = stageFor(m).note; }

  listenBtn.onclick = () => {
    feed.muted = !feed.muted;
    listenBtn.classList.toggle('on', !feed.muted);
    listenBtn.setAttribute('aria-pressed', String(!feed.muted));
    listenBtn.replaceChildren(icon(feed.muted ? 'mute' : 'speaker'), h('span', {}, feed.muted ? 'Muted' : 'Sound'));
  };
  const talk = (on: boolean) => {
    talkBtn.classList.toggle('on', on);
    talkBtn.querySelector('span')!.textContent = on ? 'Talking…' : 'Hold to talk';
    call.setTalk(on).catch(() => { talkBtn.classList.remove('on'); toast('Allow the microphone to talk to your baby.'); });
  };
  talkBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); talk(true); });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => talkBtn.addEventListener(ev, () => { if (talkBtn.classList.contains('on')) talk(false); }));
  let showSince = 0;
  const setShow = async (on: boolean) => {
    showBtn.disabled = true;
    try {
      const cam = await call.setShowMe(on);
      if (cam) showSince = Date.now();
      selfView.srcObject = cam;
      selfView.hidden = !cam;
      showingBanner.hidden = !cam;
      showBtn.classList.toggle('on', !!cam);
      showBtn.setAttribute('aria-pressed', String(!!cam));
      showBtn.querySelector('span')!.textContent = cam ? 'Stop showing me' : 'Show me';
    } catch {
      toast('Allow the camera and microphone so your baby can see you.');
    } finally {
      showBtn.disabled = false;
    }
  };
  showBtn.onclick = () => void setShow(!call.showing);
  fullBtn.onclick = () => { videoBox.requestFullscreen?.().catch(() => {}); };

  // ---------- status, meters, alerts ----------
  const samples: { sound: number; motion: number }[] = [];
  let lastStatusAt = 0;
  const nameOf = (id: string) => s.device(id)?.name ?? 'Another parent';
  function onStatus(st: BabyStatus) {
    lastStatusAt = Date.now();
    // Other parents watching at the same time, and whose camera the baby sees.
    const also = (st.watching ?? []).filter((id) => id !== s.identity.id).map(nameOf);
    const shownBy = st.showingParentId && st.showingParentId !== s.identity.id ? nameOf(st.showingParentId) : '';
    const parts = [also.length ? `Also watching: ${also.join(', ')}` : '', shownBy ? `${shownBy} is on the baby screen` : ''].filter(Boolean);
    others.textContent = parts.join(' · ');
    others.hidden = !parts.length;
    // Another parent tapped Show me after us: the baby now sees them, so turn our camera off.
    if (call.showing && shownBy && Date.now() - showSince > 4000) {
      toast(`${shownBy} is on the baby screen now, so your camera was turned off.`);
      void setShow(false);
    }
    samples.push({ sound: st.sound, motion: st.motion });
    if (samples.length > 120) samples.shift();
    soundVal.textContent = String(st.sound);
    motionVal.textContent = String(st.motion);
    soundBar.style.width = `${st.sound}%`;
    motionBar.style.width = `${st.motion}%`;
    modeBtns.forEach((b) => b.classList.toggle('on', b.dataset.mode === st.mode));
    ambientBtns.forEach((b) => b.classList.toggle('on', st.ambient.includes(b.dataset.sound as Ambient)));
    auto.checked = st.auto;
    if (document.activeElement !== vol) vol.value = String(st.volume);
    if (!draggingAge) { age.value = String(st.months); showAge(st.months); }
    renderScenes(st.stage, st.mode === 'play' ? st.scene : null);
    const bat = st.battery ? ` Battery ${st.battery.level}%${st.battery.charging ? ', charging' : ''}.` : '';
    const base = st.mode === 'play'
      ? (st.left == null ? 'Playing.' : `Playing. ${fmt(st.left)} of screen time left.`)
      : st.mode === 'rest' ? 'Rest screen: a dim moon, no scenes.' : 'Sleep: screen dark, still watching.';
    timer.textContent = base + bat;
    extendBtn.hidden = !(st.mode === 'rest' || (st.mode === 'play' && st.left != null && st.left < 120));
    checkAlerts(st);
    drawSpark();
  }

  let sceneKey = '';
  function renderScenes(stage: string, current: string | null) {
    const key = `${stage}|${current}`;
    if (key === sceneKey) return;
    sceneKey = key;
    scenes.replaceChildren(...ALL_SCENES.filter((x) => (x.stages as string[]).includes(stage)).map((x) =>
      h('button', { type: 'button', class: `chip ${x.id === current ? 'on' : ''}`, onclick: () => call.send({ type: 'scene', scene: x.id }) }, x.name)));
  }

  const fmt = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

  function showThresholds() {
    soundThOut.textContent = soundTh.value;
    motionThOut.textContent = motionTh.value;
    soundMark.style.left = `${soundTh.value}%`;
    motionMark.style.left = `${motionTh.value}%`;
    prefs.set('thresholds', { sound: Number(soundTh.value), motion: Number(motionTh.value) });
  }
  soundTh.oninput = showThresholds;
  motionTh.oninput = showThresholds;
  showThresholds();

  let loudFor = 0, moveFor = 0, lastMode: Mode | null = null, cameraLost = false;
  const cooldown = { sound: 0, motion: 0 };
  function checkAlerts(st: BabyStatus) {
    const now = Date.now();
    loudFor = st.sound >= Number(soundTh.value) ? loudFor + 1 : 0;
    moveFor = st.mode === 'sleep' && st.motion >= Number(motionTh.value) ? moveFor + 1 : 0;
    if (loudFor >= 3 && now > cooldown.sound) { cooldown.sound = now + 60_000; alertNow('Loud sound', 'Sound has stayed high for 3 seconds. Your baby may be crying.'); }
    if (moveFor >= 3 && now > cooldown.motion) { cooldown.motion = now + 60_000; alertNow('Movement', 'Your baby is moving during Sleep.'); }
    if (!st.camera && !cameraLost) alertNow('Camera stopped', 'The baby screen lost its camera. Sound alerts still work.');
    cameraLost = !st.camera;
    if (lastMode === 'play' && st.mode === 'rest') alertNow('Screen time over', 'The baby screen switched to the rest screen.', true);
    lastMode = st.mode;
  }
  const watchdog = window.setInterval(() => {
    if (lastStatusAt && Date.now() - lastStatusAt > 8000) {
      lastStatusAt = 0;
      alertNow('No signal', 'The baby screen stopped responding. Check its battery and Wi-Fi.');
    }
  }, 2000);

  let audioCtx: AudioContext | null = null;
  function beep() {
    try {
      audioCtx ??= new AudioContext();
      [880, 660].forEach((f, i) => {
        const o = audioCtx!.createOscillator(), g = audioCtx!.createGain();
        const t = audioCtx!.currentTime + i * 0.25;
        o.frequency.value = f;
        g.gain.setValueAtTime(0.2, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
        o.connect(g).connect(audioCtx!.destination);
        o.start(t); o.stop(t + 0.25);
      });
    } catch { /* audio not allowed yet */ }
  }

  function alertNow(title: string, body: string, quiet = false) {
    log.querySelector('.empty')?.remove();
    log.prepend(h('li', { class: quiet ? '' : 'urgent' },
      h('time', {}, new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })),
      h('strong', {}, title), h('span', {}, body)));
    while (log.children.length > 30) log.lastElementChild?.remove();
    if (quiet) return;
    beep();
    if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
      new Notification(`Peekaboo: ${title}`, { body, tag: `peekaboo-${title}` });
    }
  }
  notifyBtn.onclick = () => { void Notification.requestPermission().then(() => { notifyBtn.hidden = true; }); };

  function drawSpark() {
    const dpr = window.devicePixelRatio || 1;
    const w = spark.clientWidth, ht = spark.clientHeight;
    if (!w) return;
    spark.width = w * dpr; spark.height = ht * dpr;
    const c = spark.getContext('2d')!;
    c.scale(dpr, dpr);
    const css = getComputedStyle(spark);
    const line = (key: 'sound' | 'motion', color: string) => {
      c.beginPath();
      samples.forEach((p, i) => {
        const x = w - (samples.length - 1 - i) * (w / 119);
        const y = ht - (p[key] / 100) * (ht - 4) - 2;
        if (i) c.lineTo(x, y); else c.moveTo(x, y);
      });
      c.strokeStyle = color; c.lineWidth = 2; c.stroke();
    };
    line('motion', css.getPropertyValue('--sea').trim() || '#2bb3a3');
    line('sound', css.getPropertyValue('--coral').trim() || '#ff6b5b');
  }

  showAge(Number(age.value));
  return () => {
    clearInterval(watchdog);
    unsubPresence();
    call.hangup();
    feed.srcObject = null;
    selfView.srcObject = null;
    void audioCtx?.close();
  };
}
