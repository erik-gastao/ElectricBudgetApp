/* ================================================================
   Electric Budget — service worker (F4, SPEC §7.4)
   Estratégia: precache do app shell + stale-while-revalidate.
   Só intercepta GET — o HEAD da verificação de relógio (§8.2)
   precisa ir à rede pra ler um header Date confiável.
   ================================================================ */

var CACHE = 'electricbudget-v29';

var ASSETS = [
  './',
  './index.html',
  './style.css',
  './js/db.js',
  './js/app.js',
  './vendor/jspdf.umd.min.js', /* PDF precisa funcionar offline (§7.2) */
  './vendor/fonts/inter-400.woff2',
  './vendor/fonts/inter-500.woff2',
  './vendor/fonts/inter-700.woff2',
  './vendor/fonts/inter-800.woff2',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png'
];

self.addEventListener('install', function(e) {
  e.waitUntil(
    caches.open(CACHE)
      .then(function(c) { return c.addAll(ASSETS); })
      .then(function() { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function(e) {
  e.waitUntil(
    caches.keys().then(function(keys) {
      return Promise.all(keys.filter(function(k) { return k !== CACHE; })
        .map(function(k) { return caches.delete(k); }));
    }).then(function() { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function(e) {
  if (e.request.method !== 'GET') return; /* HEAD do relógio passa direto */

  /* Só o que é do próprio app entra no cache. O manifesto de versão e o
     download do APK moram no github.io/github.com: guardar a resposta
     deles aqui faria o app achar para sempre que a versão mais nova é a
     que ele viu da primeira vez. */
  var mesmaOrigem;
  try { mesmaOrigem = new URL(e.request.url).origin === self.location.origin; }
  catch (err) { mesmaOrigem = false; }
  if (!mesmaOrigem) return;

  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then(function(cached) {
      var daRede = fetch(e.request).then(function(resp) {
        if (resp && resp.ok && e.request.url.indexOf('http') === 0) {
          var copia = resp.clone();
          caches.open(CACHE).then(function(c) { c.put(e.request, copia); });
        }
        return resp;
      }).catch(function() {
        /* offline: navegação cai no shell */
        if (e.request.mode === 'navigate') return caches.match('./index.html');
        return cached;
      });
      return cached || daRede;
    })
  );
});
