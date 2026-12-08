// Service worker de CinéWordle : garde le jeu sur l'appareil pour qu'il s'ouvre sans réseau.
// Fichier généré par build.py : la version change avec le jeu, ce qui remplace l'ancienne copie.
const VERSION = "2018465f6989";
const CACHE = "cinewordle-" + VERSION;
const FONTS = "cinewordle-polices";
const PAGES = ["./", "./index.html", "./cinewordle.html"];

self.addEventListener("install", (ev) => {
  ev.waitUntil(caches.open(CACHE)
    .then((c) => c.addAll(PAGES.map((u) => new Request(u, { cache: "reload" }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener("activate", (ev) => {
  ev.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== FONTS).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", (ev) => {
  const req = ev.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin === location.origin) {
    // le jeu : copie locale d'abord (instantané, marche hors ligne), sinon réseau
    ev.respondWith(caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req).catch(() =>
      req.mode === "navigate" ? caches.match("./index.html") : Response.error())));
  } else if (url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com") {
    // polices : gardées après le premier chargement ; sans elles, le jeu prend les polices du système
    ev.respondWith(caches.open(FONTS).then((c) => c.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok || res.type === "opaque") c.put(req, res.clone());
      return res;
    }))));
  }
});
