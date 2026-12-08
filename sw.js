/* Gastos Hormiga · service worker: la app funciona sin internet.
 * Estrategia "red primero": si hay conexión siempre usa la versión más nueva;
 * si no, sirve la copia guardada. Cambia VERSION al publicar cambios grandes. */
const VERSION = 'gastos-hormiga-v1';
const ASSETS = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/styles.css',
  'js/util.js',
  'js/store.js',
  'js/metrics.js',
  'js/charts.js',
  'js/excel.js',
  'js/ui.js',
  'js/views/resumen.js',
  'js/views/registrar.js',
  'js/views/hoja.js',
  'js/views/analisis.js',
  'js/views/ajustes.js',
  'js/app.js',
  'vendor/chart.umd.min.js',
  'vendor/exceljs.min.js',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/apple-touch-icon.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(VERSION).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.ok && res.type === 'basic') {
          const copy = res.clone();
          caches.open(VERSION).then((cache) => cache.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: true })
        .then((hit) => hit || (req.mode === 'navigate' ? caches.match('index.html') : undefined))
        .then((hit) => hit || new Response('Sin conexión', { status: 503, statusText: 'Sin conexión' })))
  );
});
