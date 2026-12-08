// Ouverture sans réseau : on sert le dossier comme GitHub Pages, on charge le jeu une fois,
// puis on coupe le serveur ET le réseau et on rouvre les deux adresses.
// Usage : node tests/test-offline.js
const http = require("http");
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");

const ROOT = path.resolve(__dirname, "..");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8" };
let pass = 0, fail = 0;
const check = (label, ok, info = "") => { ok ? pass++ : fail++; console.log(`  ${ok ? "✅" : "❌"} ${label}${info ? "  " + info : ""}`); };

const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, "http://x").pathname).replace(/^\/cinewordle\/?/, "/");
  if (p === "/") p = "/index.html";
  const file = path.join(ROOT, path.normalize(p));
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream" });
  fs.createReadStream(file).pipe(res);
});

(async () => {
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://localhost:${server.address().port}/cinewordle/`; // même chemin que sur GitHub Pages
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 375, height: 667 } });
  await ctx.route(/fonts\.(googleapis|gstatic)/, (r) => r.abort());
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));

  console.log("\n— En ligne : premier chargement —");
  await page.goto(base);
  check("adresse courte : le jeu s'affiche", await page.isVisible("#btn-play"));
  const ready = await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) await new Promise((r) => navigator.serviceWorker.addEventListener("controllerchange", r, { once: true }));
    const keys = await caches.keys();
    const cache = await caches.open(keys.find((k) => /^cinewordle-[0-9a-f]{12}$/.test(k)));
    return { scope: reg.scope, cached: (await cache.keys()).map((r) => new URL(r.url).pathname) };
  });
  check("service worker actif sur le dossier", ready.scope === base, ready.scope);
  check("jeu gardé sur l'appareil (3 adresses)", ["/cinewordle/", "/cinewordle/index.html", "/cinewordle/cinewordle.html"].every((u) => ready.cached.includes(u)), ready.cached.join(", "));

  console.log("\n— Hors ligne : serveur arrêté, réseau coupé —");
  await new Promise((r) => server.close(r));
  server.closeAllConnections && server.closeAllConnections();
  await ctx.setOffline(true);
  for (const url of [base, base + "cinewordle.html", base + "?source=ecran-accueil"]) {
    const res = await page.goto(url).catch((e) => e);
    const ok = !(res instanceof Error) && (await page.isVisible("#btn-play"));
    check(`« ${url.replace(base, "…/cinewordle/")} » s'ouvre`, ok, res instanceof Error ? res.message.split("\n")[0] : "");
  }
  await page.click("#btn-play");
  await page.waitForTimeout(300);
  const tiles = await page.$$eval("#board .tile", (t) => t.length);
  check("une partie démarre hors ligne", tiles > 0, `${tiles} cases`);
  check("aucune erreur JS", errors.length === 0, errors.join(" | "));

  await browser.close();
  console.log(`\n${pass} réussis, ${fail} échoués\n`);
  process.exit(fail ? 1 : 0);
})();
