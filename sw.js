// Ambil dari jaringan dulu; salinan dipakai hanya saat offline
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then((r) => {
        const salin = r.clone();
        caches.open('spp-v1').then((c) => c.put(e.request, salin));
        return r;
      })
      .catch(() => caches.match(e.request)),
  );
});
