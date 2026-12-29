// Keeps what was opened once, so a saved change also works in a tunnel. New versions win whenever there is a connection.
const STORE = 'will-i-make-it-1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('will-i-make-it') && n !== STORE).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const fresh = () => fetch(e.request).then(r => { if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(STORE).then(c => c.put(e.request, copy))); } return r; });
  const fixed = u.pathname.includes('/assets/');                       // these names change with every version
  e.respondWith(fixed ? caches.match(e.request).then(r => r || fresh()) : fresh().catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || Response.error())));
});
