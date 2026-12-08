// Test de bout en bout dans Chromium, au format iPhone : node tests/test-ui.js [dossier-captures]
const { chromium } = require("playwright");
const path = require("path");
const fs = require("fs");

const FILE = "file://" + path.resolve(__dirname, "..", "cinewordle.html");
const OUT = process.argv[2] || path.join(__dirname, "shots");
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const check = (name, cond, detail = "") => { cond ? pass++ : fail++; console.log(`  ${cond ? "✅" : "❌"} ${name}${detail ? "  " + detail : ""}`); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function newPage(browser, w, h) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, locale: "fr-FR" });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort()); // simule le hors-ligne
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => { if (m.type() === "error" && !/fonts\.g|ERR_FAILED/.test(m.text())) errors.push(m.text()); });
  page.on("dialog", d => { errors.push("dialogue natif : " + d.type()); d.dismiss(); });
  await page.goto(FILE, { waitUntil: "domcontentloaded" });
  return { ctx, page, errors };
}
const game = page => page.evaluate(() => JSON.parse(localStorage.getItem("cinewordle.game")));
async function typeWord(page, letters) {
  for (const ch of letters) await page.click(`#keyboard [data-key="${ch}"]`);
}
async function fits(page) {
  return page.evaluate(() => {
    const vw = innerWidth, vh = innerHeight;
    const b = document.querySelector("#board").getBoundingClientRect();
    const k = document.querySelector("#keyboard").getBoundingClientRect();
    const tiles = [...document.querySelectorAll("#board .tile")].map(t => t.getBoundingClientRect());
    const cs = tiles.length ? Math.round(tiles[0].width) : 0;
    const out = tiles.some(t => t.left < 0 || t.right > vw || t.bottom > k.top + 1 || t.top < 0);
    // libellés du clavier et de la barre du haut entièrement visibles (pas de texte rogné)
    const clipped = [...document.querySelectorAll("#keyboard .key, #cat-label, #game-meta")].some(e => e.scrollWidth > e.clientWidth + 1);
    return { ok: b.left >= 0 && b.right <= vw && k.bottom <= vh + 1 && !out && !clipped, cs, vw, boardW: Math.round(b.width) };
  });
}

(async () => {
  const browser = await chromium.launch();

  console.log("\n— iPhone SE (375 × 667) —");
  const { ctx, page, errors } = await newPage(browser, 375, 667);
  await page.screenshot({ path: path.join(OUT, "1-accueil.png") });
  check("accueil affiché", await page.isVisible("#btn-play"));
  await page.click('[data-level="moyen"]');
  await page.click("#btn-play");
  await sleep(300);
  let g = await game(page);
  check("partie lancée", g && g.status === "playing", `${g.cat} · ${g.answer}`);
  const cat = await page.textContent("#cat-label");
  check("catégorie affichée au-dessus de la grille, avec son icône", /^(Film|Comédien·ne|Cinéaste)$/.test(cat) && !!(await page.$("#cat-label svg.ico")), cat);
  let f = await fits(page);
  check("grille et clavier dans l'écran", f.ok, `cases ${f.cs}px`);
  // essai incomplet → secousse
  await page.click('#keyboard [data-key="ENTER"]');
  check("essai incomplet refusé", (await page.textContent("#toast")).includes("Pas assez"));
  // essai faux mais complet
  const n = g.current.length;
  const wrong = "QWXZKQWXZKQWXZKQWXZK".slice(0, n);
  await typeWord(page, wrong);
  await page.click('#keyboard [data-key="ENTER"]');
  await sleep(2600);
  g = await game(page);
  check("essai inventé accepté", g.guesses.length === 1);
  const keyQ = await page.getAttribute('#keyboard [data-key="Q"]', "class");
  check("clavier coloré", /absent|present|correct/.test(keyQ), keyQ);
  // indice gratuit
  await page.click("#btn-hint");
  await sleep(400);
  check("indice affiché", (await page.$$("#hints .chip")).length === 1, await page.textContent("#hints"));
  await page.screenshot({ path: path.join(OUT, "2-jeu.png") });
  // restauration après fermeture
  await page.reload({ waitUntil: "domcontentloaded" });
  check("bouton Reprendre après réouverture", await page.isVisible("#btn-resume"));
  await page.click("#btn-resume");
  await sleep(200);
  const tilesFilled = await page.$$eval("#board .row:first-child .tile.absent, #board .row:first-child .tile.present, #board .row:first-child .tile.correct", t => t.length);
  check("partie restaurée (1er essai coloré)", tilesFilled === n);
  // bonne réponse
  const sol = g.answer.toUpperCase().replace(/Œ/g, "OE").replace(/Æ/g, "AE").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Z]/g, "");
  const typed = [...sol].filter((_, i) => !g.revealed.includes(i)).join("");
  await typeWord(page, typed);
  await page.click('#keyboard [data-key="ENTER"]');
  await page.waitForSelector("#modal:not([hidden]) .answer", { timeout: 8000 });
  check("fenêtre de fin avec la réponse", (await page.textContent("#modal .answer")) === g.answer);
  await sleep(1200); // fin des animations (rebond + apparition de la fenêtre)
  await page.screenshot({ path: path.join(OUT, "3-victoire.png") });
  const stats = await page.evaluate(() => JSON.parse(localStorage.getItem("cinewordle.stats")).moyen);
  check("stats enregistrées", stats.played === 1 && stats.wins === 1 && stats.dist[1] === 1, JSON.stringify(stats));
  // partage → presse-papier (pas de navigator.share dans Chromium desktop)
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => {});
  await page.click("[data-act=share]");
  await sleep(300);
  check("partage : message affiché", /copié|Impossible/.test(await page.textContent("#toast")), await page.textContent("#toast"));
  await page.click("[data-act=again]");
  await sleep(300);
  check("Rejouer lance une nouvelle partie", (await game(page)).answer !== g.answer);

  // un essai dans la nouvelle partie, pour que l'abandon compte
  g = await game(page);
  await typeWord(page, "QWXZKQWXZKQWXZKQWXZK".slice(0, g.current.length));
  await page.click('#keyboard [data-key="ENTER"]');
  await sleep(2600);
  // mode Expert : n'importe quel essai de la bonne longueur, aucun indice
  await page.click("#btn-back");
  await page.click('[data-level="expert"]');
  await page.click("#btn-play");
  await page.waitForSelector("#modal:not([hidden])"); // confirmation d'abandon dans l'interface
  check("abandon : confirmation dans l'interface", (await page.textContent("#modal-card")).includes("abandonnée"));
  await page.click("[data-act=yes]");
  await sleep(300);
  g = await game(page);
  await typeWord(page, "QWXZKQWXZKQWXZKQWXZK".slice(0, g.current.length));
  await page.click('#keyboard [data-key="ENTER"]');
  await sleep(2600);
  check("Expert : essai inventé accepté (plus de mode Strict)", (await game(page)).guesses.length === 1);
  await page.click("#btn-hint");
  await sleep(150);
  check("Expert : pas d'indice", (await page.textContent("#toast")).includes("Aucun indice") && (await page.$$("#hints .chip")).length === 0);
  await page.screenshot({ path: path.join(OUT, "4-expert.png") });

  // réglages : pas de dernière catégorie décochée
  await page.click('#screen-game [data-open="stats"]');
  check("toast masqué à l'ouverture d'un panneau", !(await page.$eval("#toast", (t) => t.classList.contains("show"))));
  await page.screenshot({ path: path.join(OUT, "5-stats.png") });
  await page.click("#screen-stats [data-close]");
  await page.click("#btn-back");
  await page.click('#screen-home [data-open="settings"]');
  const catLabels = await page.$$eval("#cat-checks .check span", (s) => s.map((x) => x.textContent.trim()));
  check("3 catégories : Films, Comédiens, Cinéastes", catLabels.join(",") === "Films,Comédiens,Cinéastes", catLabels.join(" / "));
  check("plus de réglage « Mode Strict »", !(await page.$('[data-set="strict"]')) && !(await page.textContent("#screen-settings")).includes("Strict"));
  for (const c of ["film", "comedien"]) await page.click(`#cat-checks input[data-cat="${c}"]`, { force: true });
  await page.click('#cat-checks input[data-cat="cineaste"]', { force: true });
  const still = await page.isChecked('#cat-checks input[data-cat="cineaste"]');
  check("au moins une catégorie obligatoire", still);
  await page.click('[data-layout="qwerty"]');
  await page.screenshot({ path: path.join(OUT, "6-reglages.png") });
  await page.click("#screen-settings [data-close]");
  await page.click('#screen-home [data-open="rules"]');
  await sleep(300);
  await page.screenshot({ path: path.join(OUT, "7-regles.png") });
  await page.click("#screen-rules [data-close]");
  // aucun emoji dans tout ce que l'interface affiche (écrans, panneaux, clavier)
  const shown = await page.evaluate(() => document.querySelector("#app").textContent + document.querySelector("#modal").textContent);
  const emo = shown.match(/[☀-➿\u{1F000}-\u{1FAFF}️]/gu) || [];
  check("aucun emoji dans l'interface", emo.length === 0, emo.join(" "));
  const icons = await page.$$eval("#app svg.ico", (s) => s.length);
  check("icônes monochromes en place", icons >= 12 && !(await page.$("[data-icon]")), `${icons} icônes`);
  check("aucune erreur JS ni dialogue natif", errors.length === 0, errors.join(" | "));
  await ctx.close();

  // téléphone déjà utilisé avant la mise à jour : anciens réglages, historique et partie en cours
  console.log("\n— Mise à jour depuis l'ancienne version —");
  const m = await newPage(browser, 375, 667);
  await m.page.evaluate(() => {
    localStorage.setItem("cinewordle.settings", JSON.stringify({ cats: { film: false, acteur: false, actrice: true, realisateur: false }, strict: true, layout: "azerty", sound: true, anim: true, colorblind: false }));
    localStorage.setItem("cinewordle.history", JSON.stringify(["acteur:BRADPITT", "realisateur:LUCBESSON", "film:TITANIC"]));
    localStorage.setItem("cinewordle.game", JSON.stringify({ cat: "actrice", answer: "MARILYN MONROE", level: "facile", guesses: ["MARILYNMONROF"], evals: [[..."ccccccccccccA"].map((c) => (c === "c" ? "correct" : "absent"))], current: new Array(13).fill(""), hintsUsed: 0, hintsShown: [], revealed: [], lostRows: 0, status: "playing", recorded: false }));
  });
  await m.page.reload({ waitUntil: "domcontentloaded" });
  check("partie en cours retrouvée", await m.page.isVisible("#btn-resume"), await m.page.textContent("#btn-resume"));
  await m.page.click("#btn-resume");
  await sleep(200);
  check("… dans la catégorie Comédien·ne", (await m.page.textContent("#cat-label")) === "Comédien·ne");
  await m.page.click("#btn-back");
  await m.page.click('#screen-home [data-open="settings"]');
  const mig = await m.page.$$eval("#cat-checks input", (i) => i.map((x) => `${x.dataset.cat}:${x.checked}`).join(" "));
  check("réglages repris : Actrices cochée → Comédiens", mig === "film:false comedien:true cineaste:false", mig);
  await m.page.click("#screen-settings [data-close]");
  await m.page.click("#btn-play");
  await m.page.waitForSelector("#modal:not([hidden])");
  await m.page.click("[data-act=yes]");
  await sleep(300);
  const newHist = await m.page.evaluate(() => JSON.parse(localStorage.getItem("cinewordle.history")));
  check("historique repris (anciennes catégories renommées)", ["comedien:BRADPITT", "cineaste:LUCBESSON", "film:TITANIC"].every((k) => newHist.includes(k)), newHist.slice(0, 3).join(", "));
  check("nouvelle partie : seulement des comédiens", (await game(m.page)).cat === "comedien");
  check("pas d'erreur", m.errors.length === 0, m.errors.join(" | "));
  await m.ctx.close();

  // noms longs : on injecte une partie et on vérifie l'affichage
  console.log("\n— Noms longs sur 375 px —");
  for (const [answer, cat, level] of [["E.T. L'EXTRA-TERRESTRE", "film", "difficile"], ["ARNOLD SCHWARZENEGGER", "comedien", "difficile"],
    ["2001 : L'ODYSSÉE DE L'ESPACE", "film", "difficile"], ["LES TONTONS FLINGUEURS", "film", "expert"], ["INTOUCHABLES", "film", "facile"]]) {
    const p = await newPage(browser, 375, 667);
    const n = answer.toUpperCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Z]/g, "").length;
    await p.page.evaluate(([answer, cat, level, n]) => {
      localStorage.setItem("cinewordle.game", JSON.stringify({ cat, answer, level, guesses: [], evals: [], current: new Array(n).fill(""), hintsUsed: 0, hintsShown: [], revealed: [], lostRows: 0, status: "playing", recorded: false }));
    }, [answer, cat, level, n]);
    await p.page.reload({ waitUntil: "domcontentloaded" });
    await p.page.click("#btn-resume");
    await sleep(150);
    await typeWord(p.page, "ABCDEFGHIJKLMNOPQRSTUVWXYZ".slice(0, n));
    const f2 = await fits(p.page);
    check(`« ${answer} » (${level}) tient dans l'écran`, f2.ok, `cases ${f2.cs}px`);
    await p.page.screenshot({ path: path.join(OUT, `8-long-${n}-${level}.png`) });
    check("pas d'erreur", p.errors.length === 0, p.errors.join(" | "));
    await p.ctx.close();
  }

  console.log("\n— iPhone 15 (393 × 852) —");
  const q = await newPage(browser, 393, 852);
  await q.page.click("#btn-play");
  await sleep(300);
  const f3 = await fits(q.page);
  check("grille et clavier dans l'écran", f3.ok, `cases ${f3.cs}px`);
  await q.page.screenshot({ path: path.join(OUT, "9-iphone15.png") });
  await q.ctx.close();

  console.log("\n— Petit écran 320 × 568 (iPhone SE 1re gén.), QWERTY, « Comédien·ne » —");
  const r = await newPage(browser, 320, 568);
  await r.page.evaluate(() => localStorage.setItem("cinewordle.settings", JSON.stringify({ cats: { film: false, comedien: true, cineaste: false }, layout: "qwerty" })));
  await r.page.reload({ waitUntil: "domcontentloaded" });
  await r.page.click("#btn-play");
  await sleep(300);
  const f4 = await fits(r.page);
  check("grille, clavier et titres lisibles", f4.ok, `cases ${f4.cs}px`);
  check("clavier QWERTY appliqué", (await r.page.$$eval("#keyboard .key", (k) => k[0].dataset.key)) === "Q");
  await r.page.screenshot({ path: path.join(OUT, "10-petit-ecran.png") });
  check("pas d'erreur", r.errors.length === 0, r.errors.join(" | "));
  await r.ctx.close();

  console.log("\n— Titre de chaque catégorie sur 375 px —");
  for (const cat of ["film", "comedien", "cineaste"]) {
    const c = await newPage(browser, 375, 667);
    await c.page.evaluate((cat) => {
      const cats = { film: false, comedien: false, cineaste: false };
      cats[cat] = true;
      localStorage.setItem("cinewordle.settings", JSON.stringify({ cats }));
    }, cat);
    await c.page.reload({ waitUntil: "domcontentloaded" });
    await c.page.click("#btn-play");
    await sleep(200);
    const f5 = await fits(c.page);
    check(`« ${await c.page.textContent("#cat-label")} » entier, grille et clavier dans l'écran`, f5.ok, `cases ${f5.cs}px`);
    await c.ctx.close();
  }

  await browser.close();
  console.log(`\n${pass} réussis, ${fail} échoués\n`);
  process.exit(fail ? 1 : 0);
})();
