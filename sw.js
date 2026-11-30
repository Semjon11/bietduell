// Offline-Speicher: Die App selbst startet auch ohne Internet. Bild-KI-Anfragen gehen immer direkt ins Netz.
const CACHE = "bietduell-v36";
const FILES = ["./", "./index.html", "./duell.html", "./party/", "./party/index.html", "./party/words.js", "./party/cards.js", "./party/films.js", "./party/decoys.js", "./party/spicy.js", "./party/more.js", "./party/custom.js", "./party/online.html", "./duo/", "./duo/index.html", "./duo/lists.js", "./duo/tiktok.js", "./brett/", "./brett/index.html", "./brett/begriffe.html", "./brett/hits.html", "./brett/songs.js", "./brett/ludo.html", "./brett/muehle.html", "./brett/wuerfelpoker.html", "./theme.css", "./manifest.webmanifest", "./icon-192.png", "./icon-512.png", "./apple-touch-icon.png"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return; // KI-Anfragen nicht anfassen
  // Zuerst online versuchen (damit Updates sofort ankommen), sonst aus dem Speicher
  e.respondWith(
    fetch(e.request).then(r => { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return r; })
      .catch(() => caches.match(e.request).then(r => r || caches.match("./index.html")))
  );
});
