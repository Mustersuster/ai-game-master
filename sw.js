// Кэшируем только оболочку (html/manifest/icon). API-вызовы и localStorage не трогаем.
const CACHE = "master-istoriy-v1-5";
const SHELL = ["./", "./index.html", "./settings-help.js", "./settings-help.css", "./model-picker.js?keys=2", "./manifest.webmanifest", "./icon.svg"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => (k==="master-istoriy-v1"||k.startsWith("master-istoriy-v1-")) && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if(url.href.startsWith(self.registration.scope+"v2/")) return;
  if (e.request.method !== "GET" || url.origin !== location.origin) return; // API — мимо кэша
  e.respondWith(
    fetch(e.request).then(res => {
      const copy = res.clone();
      caches.open(CACHE).then(c => c.put(e.request, copy));
      return res;
    }).catch(() => caches.match(e.request))
  );
});
