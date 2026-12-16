const CACHE_NAME = 'aalcgt-shell-v2';
const APP_SHELL = [
  './',
  './index.html',
  './logo.jpeg',
  './supabase-config.js',
  './supabase-api.js',
  './offline-store.js',
  './manifest.json',
  './assets/app-icon.svg',
  './assets/app-icon-192.png',
  './assets/app-icon-512.png',
  './assets/images/1.jpeg',
  './assets/images/2.jpeg',
  './assets/images/3.jpeg',
  './assets/images/4.jpeg',
  './assets/images/5.jpeg',
  './assets/images/6.jpeg',
  './assets/images/7.jpeg',
  './assets/images/8.jpeg',
  './assets/images/9.jpeg',
  './assets/images/10.jpeg',
  './assets/images/11.jpeg',
  './assets/images/illustration1-dark.jpg',
  './assets/images/illustration1-light.jpg',
  './assets/images/illustration2-dark.jpg',
  './assets/images/illustration2-light.jpg',
  './assets/images/illustration3-dark.jpg',
  './assets/images/illustration3-light.jpg'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(
      keys.filter((key) => key.startsWith('aalcgt-shell-') && key !== CACHE_NAME)
        .map((key) => caches.delete(key))
    )).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) {
    if (url.hostname !== 'cdn.jsdelivr.net') return;
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(request);
      try {
        const response = await fetch(request);
        if (response.ok || response.type === 'opaque') await cache.put(request, response.clone());
        return response;
      } catch (error) {
        if (cached) return cached;
        throw error;
      }
    })());
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response.ok) {
          const cache = await caches.open(CACHE_NAME);
          await Promise.all([
            cache.put(request, response.clone()),
            cache.put('./index.html', response.clone())
          ]);
        }
        return response;
      } catch (error) {
        return await caches.match(request) || await caches.match('./index.html');
      }
    })());
    return;
  }

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(request);
    if (cached) return cached;
    const response = await fetch(request);
    if (response.ok) await cache.put(request, response.clone());
    return response;
  })());
});
