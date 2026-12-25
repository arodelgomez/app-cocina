// Service worker: guarda la app en caché para que funcione sin conexión.
// Las recetas y fotos viven en IndexedDB (db.js), no aquí.
const VERSION = 'cocina-v8';
const ARCHIVOS = [
  './', 'index.html', 'styles.css', 'tema.js', 'config.js', 'db.js', 'drive.js', 'iconos.js', 'app.js',
  'fuentes/google-sans.woff2',
  'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png',
  'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(ARCHIVOS.map((a) => new Request(a, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      // El dominio github.io se comparte con otros proyectos: solo se tocan las cachés de Cocina.
      .then((ks) => Promise.all(ks.filter((k) => k.startsWith('cocina-') && k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Solo archivos propios: primero la caché, y se actualiza en segundo plano.
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  e.respondWith(
    caches.open(VERSION).then(async (cache) => {
      const enCache = await cache.match(e.request, { ignoreSearch: true });
      const red = fetch(e.request)
        .then((r) => { if (r.ok) cache.put(e.request, r.clone()); return r; })
        .catch(() => enCache || cache.match('index.html'));
      return enCache || red;
    })
  );
});
