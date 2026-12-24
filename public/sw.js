/* Advanced Scroll service worker: keeps the light app shell available offline.
   The preview documents under previews/ are never precached and never stored here; they load
   from the network as usual. Uploaded files stay in the page and never pass through this worker. */
const VERSION = 'v18';
const CACHE = 'advanced-scroll-' + VERSION;
const SHELL = ['./', './index.html', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png', './icons/apple-touch-icon.png'];

const base = new URL('./', self.location.href).pathname;
const inShell = path => path.startsWith(base) && !path.startsWith(base + 'previews/');
const hashedAsset = path => path.startsWith(base + 'assets/');

self.addEventListener('install', event => {
  self.skipWaiting();
  event.waitUntil(caches.open(CACHE).then(async cache => {
    // the shell itself, plus the hashed scripts, styles and fonts that index.html names
    await cache.addAll(SHELL);
    const html = await (await cache.match('./index.html', { ignoreVary: true })).text();
    const assets = [...html.matchAll(/(?:src|href)=["'](\.\/assets\/[^"']+)["']/g)].map(m => m[1]);
    // font files referenced from the built CSS
    for (const css of assets.filter(a => a.endsWith('.css'))) {
      try {
        const text = await (await fetch(css)).text();
        for (const m of text.matchAll(/url\((["']?)(\.\/[^"')]+\.woff2?)\1\)/g)) assets.push(new URL(m[2], new URL(css, self.location.href)).href);
      } catch { /* fetched on demand later */ }
    }
    await Promise.all(assets.map(a => cache.add(a).catch(() => {})));
  }));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('advanced-scroll-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

async function networkFirst(request, fallback) {
  const cache = await caches.open(CACHE);
  try {
    const response = await fetch(request);
    if (response.ok) cache.put(fallback || request, response.clone());
    return response;
  } catch (e) {
    const hit = await cache.match(fallback || request, { ignoreSearch: true, ignoreVary: true });
    if (hit) return hit;
    throw e;
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE);
  // ignoreVary: entries stored by cache.add carry no Origin header, while the page's crossorigin script and style requests do
  const hit = await cache.match(request, { ignoreVary: true });
  if (hit) return hit;
  const response = await fetch(request);
  if (response.ok) cache.put(request, response.clone());
  return response;
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !inShell(url.pathname)) return; // previews/ and other sites: untouched
  if (request.mode === 'navigate') { event.respondWith(networkFirst(request, './index.html')); return; }
  if (hashedAsset(url.pathname)) { event.respondWith(cacheFirst(request)); return; }
  event.respondWith(networkFirst(request));
});
