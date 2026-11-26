/**
 * sw.js — Service worker do aplicativo (instalação no celular)
 *
 * Sempre busca a versão nova na internet primeiro; só usa a cópia guardada
 * quando está sem conexão. Os dados do projeto e as fotos não passam por aqui:
 * eles vão direto para a nuvem (Firestore), que tem o próprio modo offline.
 */
const CACHE = 'megafttx-v1';
const SHELL = ['/', '/index.html', '/dashboard.html', '/login.html', '/css/styles.css', '/img/logo.png', '/img/ceo.svg', '/img/icons/icon-192.png'];
const CDN_HOSTS = ['unpkg.com', 'cdnjs.cloudflare.com', 'www.gstatic.com', 'fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const sameOrigin = url.origin === self.location.origin;
  if (!sameOrigin && !CDN_HOSTS.includes(url.hostname)) return; // mapa, Firebase etc.: direto na rede

  e.respondWith(
    fetch(req)
      .then(res => {
        if (res && (res.ok || res.type === 'opaque')) {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req).then(hit => hit || caches.match(req, { ignoreSearch: true })))
  );
});
