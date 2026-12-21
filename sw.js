// Jaringan dulu supaya pembaruan langsung terpakai; cache dipakai saat offline.
// shortcut: file disegarkan satu per satu, pakai cache per versi kalau koneksi putus di tengah pembaruan jadi masalah.
const CACHE = 'keuangan-saya';
const FILES = ['./', 'style.css', 'app.js', 'data.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'sambutan.jpg', 'gunung.jpg'];

// Satu kunci per file, supaya "/", "/index.html" dan "/?x" tidak menyimpan versi yang berbeda.
function cacheKey(address) {
  const url = new URL(address);
  return url.origin + url.pathname.replace(/\/index\.html$/, '/');
}

self.addEventListener('install', e => e.waitUntil(
  caches.open(CACHE).then(cache => cache.addAll(FILES.map(file => new Request(file, { cache: 'no-cache' }))))));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  const key = cacheKey(e.request.url);
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const response = await fetch(e.request, { cache: 'no-cache' });
      if (response.ok) e.waitUntil(cache.put(key, response.clone()));
      return response;
    } catch (error) {
      const cached = await cache.match(key);
      if (cached) return cached;
      throw error;
    }
  })());
});
