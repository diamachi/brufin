/* Scope cached files to this installation. API responses and authenticated requests never enter Cache Storage. */
const scope = new URL(self.registration.scope);
const prefix = `brufin-shell:${scope.pathname}:`;
const CACHE_NAME = prefix + 'v4';
const shell = ['./', './index.html', './manifest.webmanifest', './icon.svg', './icon-192.png', './icon-512.png', './apple-touch-icon.png'];
const shellPaths = new Set(shell.map(path => new URL(path, scope).pathname));

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(shell)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(key => key !== CACHE_NAME &&
      (key.startsWith(prefix) || /^brufin-shell-v[123]$/.test(key))).map(key => caches.delete(key))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || request.cache === 'no-store' || request.headers.has('Authorization') ||
      url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  const page = request.mode === 'navigate' && (url.pathname === scope.pathname || url.pathname === scope.pathname + 'index.html');
  if (!page && !shellPaths.has(url.pathname) && !url.pathname.startsWith(scope.pathname + 'assets/')) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const key = page ? './index.html' : request;
    if (!page) {
      const cached = await cache.match(key);
      if (cached) return cached;
    }
    let response;
    try {
      response = page ? await fetch(request, { cache: 'no-cache' }) : await fetch(request);
    } catch (error) {
      if (page) return (await cache.match(key)) || Response.error();
      throw error;
    }
    if (response.ok && response.type === 'basic' && !response.redirected && !/no-store/i.test(response.headers.get('Cache-Control') || '')) {
      try { await cache.put(key, response.clone()); } catch { /* A full cache must not block an online response. */ }
    }
    return response;
  })());
});
