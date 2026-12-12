// Peekaboo's service worker: keeps a copy of the app on the device, so it opens without internet
// (car mode). The build fills in VERSION and FILES (scripts/build.mjs).
//
// Online, everything comes from the server as before and the copy is refreshed. Only when the
// server can't be reached is the copy used. The API, the relay and sign-in are never touched.
const VERSION = '__VERSION__';
const FILES = __FILES__;
const CACHE = `peekaboo-${VERSION}`;
/** Pages of the app; they are all the same page. */
const APP = new Set(['/', '/pair', '/join', '/guest', '/car', '/index.html']);
let offlineUntil = 0;

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => Promise.all(FILES.map((f) => c.add(new Request(f, { cache: 'reload' })).catch(() => {}))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('peekaboo-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    if (APP.has(url.pathname)) e.respondWith(load(req, '/', 4000));
    return;
  }
  if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/fonts/') || FILES.includes(url.pathname)) {
    e.respondWith(load(req, url.pathname, 8000));
  }
});

/** From the server when it answers in time; otherwise the copy on the device. */
async function load(req, key, ms) {
  const cache = await caches.open(CACHE);
  // Just found offline (a hotspot without internet can be slow to fail): use the copy straight away.
  if (Date.now() < offlineUntil) {
    const hit = await cache.match(key);
    if (hit) return hit;
  }
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try {
    const res = await fetch(req, { signal: ctl.signal });
    if (res.ok && res.type === 'basic' && !res.redirected) await cache.put(key, res.clone()).catch(() => {});
    return res;
  } catch {
    offlineUntil = Date.now() + 30_000;
    return (await cache.match(key)) ?? Response.error();
  } finally {
    clearTimeout(timer);
  }
}
