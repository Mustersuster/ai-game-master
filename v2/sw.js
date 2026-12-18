// Кэшируем только оболочку (html/manifest/icon). API-вызовы и localStorage не трогаем.
const CACHE = "master-istoriy-v2-27";
const SHELL = ["./", "./index.html", "../settings-help.js", "../settings-help.css", "../model-picker.js?keys=3", "./ratings.js", "./manifest.webmanifest", "../icon.svg", "./narrator.js", "./models.js", "./memory.js", "./voice.js", "./stream.js", "./currency.js", "./calendar.js", "./time.js", "./world.js", "./people.js", "./contacts.js", "./intake.js", "./turns.js", "./finance.js", "./bills.js", "./personality.js", "./dashboard.js", "./attendance.js", "./life.js", "./living.js", "./trials.js", "./dynasty.js", "./panels.js", "./style.css", "./valley.png"];

SHELL.push("./google-config.js","./cloud.js");
self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith("master-istoriy-v2-") && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return; // API — мимо кэша
  e.respondWith(
    fetch(e.request).then(res => {
      if(!res.ok) return res;
      const copy = res.clone();
      caches.open(CACHE).then(c => c.put(e.request, copy));
      return res;
    }).catch(() => caches.match(e.request))
  );
});
