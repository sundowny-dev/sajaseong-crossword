/* 사자성어 십자말퍼즐 — 오프라인 캐시 서비스 워커
 * 파일을 수정해 새로 올릴 때는 아래 CACHE 버전을 올려 주세요. (예: saja-crossword-v3)
 */
const CACHE = 'saja-crossword-v3';
const ASSETS = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './data/puzzles.json',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key !== CACHE && key.startsWith('saja-crossword-')).map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    caches.match(request).then((cached) => {
      // 캐시된 파일은 바로 돌려주고, 뒤에서 최신본으로 조용히 갱신
      const refresh = fetch(request).then((response) => {
        if (response && response.ok && response.type === 'basic') {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy));
        }
        return response;
      }).catch(() => null);

      if (cached) return cached;
      return refresh.then((response) => {
        if (response) return response;
        if (request.mode === 'navigate') return caches.match('./index.html');
        return Response.error();
      });
    })
  );
});
