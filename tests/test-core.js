// Tests de la logique du jeu : node tests/test-core.js
const path = require("path");
const C = require(path.join(__dirname, "..", "src", "01-core.js"));
const DB = require(path.join(__dirname, "db.json"));

let pass = 0, fail = 0;
const SQ = { correct: "🟩", present: "🟨", absent: "⬛" };
function check(name, cond, detail = "") {
  if (cond) { pass++; console.log("  ✅ " + name + (detail ? "  " + detail : "")); }
  else { fail++; console.log("  ❌ " + name + (detail ? "  " + detail : "")); }
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const sq = ev => ev.map(s => SQ[s]).join("");
/** Rend un essai avec les séparateurs de la réponse, comme dans la grille. */
function render(answer, guessLetters, ev) {
  const { cells } = C.parseAnswer(answer);
  let top = "", bottom = "";
  for (const c of cells) {
    if (c.kind === "letter") { top += guessLetters[c.li] + " "; bottom += SQ[ev[c.li]]; }
    else { top += (c.kind === "space" ? " " : c.ch) + " "; bottom += c.kind === "space" ? "  " : " " + c.ch; }
  }
  return `      ${top.trim()}\n      ${bottom}`;
}

console.log("\n1) Normalisation");
check("É→E, Ç→C, Ñ→N", C.normalize("Élodie Façon Ñu") === "ELODIE FACON NU", C.normalize("Élodie Façon Ñu"));
check("Œ→OE, Æ→AE", C.normalize("Œdipe Ægir") === "OEDIPE AEGIR", C.normalize("Œdipe Ægir"));
check("lettres seules", C.lettersOf("E.T. L'EXTRA-TERRESTRE") === "ETLEXTRATERRESTRE");
check("clavier : é tapé = E", C.normalize("é") === "E");

console.log("\n2) Découpage avec séparateurs");
const jp = C.parseAnswer("JEAN-PAUL BELMONDO");
const pattern = jp.cells.map(c => c.kind === "letter" ? "L" : c.kind === "space" ? "_" : c.ch).join("");
check("JEAN-PAUL BELMONDO = 4 + tiret + 4 + espace + 8", pattern === "LLLL-LLLL_LLLLLLLL", pattern);
check("16 lettres à deviner", jp.letters.length === 16, jp.letters);
const od = C.parseAnswer("2001 : L'ODYSSÉE DE L'ESPACE");
check("2001 : L'ODYSSÉE… → chiffres fixes, 17 lettres", od.letters === "LODYSSEEDELESPACE" && od.cells.filter(c => c.kind === "digit").length === 4, od.letters);
check("37°2 LE MATIN → 7 lettres", C.parseAnswer("37°2 LE MATIN").letters === "LEMATIN");
check("LUPITA NYONG'O → apostrophe fixe", C.parseAnswer("LUPITA NYONG'O").letters === "LUPITANYONGO");
check("ŒUVRE : Œ compte pour 2 cases", C.parseAnswer("ŒIL").letters === "OEIL");

console.log("\n3) Coloration et lettres en double");
const cases = [
  ["ANNA", "NANA", ["present", "present", "correct", "correct"], "cas demandé"],
  ["ANNA", "NNNN", ["absent", "correct", "correct", "absent"], "2 N seulement : les N en trop sont gris"],
  ["ANNA", "AAAA", ["correct", "absent", "absent", "correct"], "2 A verts, les 2 autres gris"],
  ["PAPA", "PPAA", ["correct", "present", "present", "correct"], ""],
  ["ROBIN", "BOBBY", ["absent", "correct", "correct", "absent", "absent"], "le seul B est déjà vert : pas de jaune"],
  ["ALIEN", "LLAMA", ["absent", "correct", "present", "absent", "absent"], "un seul L (vert), un seul A (jaune)"],
  ["LEON", "NOEL", ["present", "present", "present", "present"], "anagramme"],
  ["BELMONDO", "OOOOOOOO", ["absent", "absent", "absent", "absent", "correct", "absent", "absent", "correct"], "2 O verts, 6 gris"],
  ["SEVEN", "EEEEE", ["absent", "correct", "absent", "correct", "absent"], "2 E sur 5"],
  ["ABBA", "BABB", ["present", "present", "correct", "absent"], "3 B proposés pour 2"],
];
for (const [ans, guess, exp, note] of cases) {
  const ev = C.evaluateGuess(guess, ans);
  check(`${ans} / ${guess} → ${sq(ev)}`, eq(ev, exp), note);
}

console.log("\n4) Noms avec séparateurs");
{
  const ans = "JEAN-PAUL BELMONDO", guess = "JEANLOUPBELMONTE";
  const ev = C.evaluateGuess(guess, C.lettersOf(ans));
  const exp = ["correct", "correct", "correct", "correct", "present", "present", "correct", "present",
    "correct", "correct", "correct", "correct", "correct", "correct", "absent", "absent"];
  check(`${ans} / JEAN-LOUP BELMONTE`, eq(ev, exp));
  console.log(render(ans, guess, ev));
}
{
  const ans = "E.T. L'EXTRA-TERRESTRE", guess = "ETLEXTRATERRESTRE";
  const ev = C.evaluateGuess(guess, C.lettersOf(ans));
  check("E.T. L'EXTRA-TERRESTRE trouvé : tout vert", ev.every(s => s === "correct"));
  console.log(render(ans, guess, ev));
}
{
  const ans = "LES 400 COUPS", guess = "LESCOPSU".slice(0, 8);
  const ev = C.evaluateGuess(guess, C.lettersOf(ans));
  check("LES 400 COUPS / LES COPSU", eq(ev, ["correct", "correct", "correct", "correct", "correct", "present", "present", "present"]));
  console.log(render(ans, guess, ev));
}

console.log("\n5) Clavier : vert > jaune > gris");
{
  const st = C.keyStates(["NNNN", "NANA"], [C.evaluateGuess("NNNN", "ANNA"), C.evaluateGuess("NANA", "ANNA")]);
  check("N : vert l'emporte sur gris", st.N === "correct");
  check("A : jaune puis vert → vert", st.A === "correct");
  const st3 = C.keyStates(["NOEL"], [C.evaluateGuess("NOEL", "LEON")]);
  check("N, O, E, L présents ailleurs → jaunes", ["N", "O", "E", "L"].every(k => st3[k] === "present"));
  const st2 = C.keyStates(["BOBBY"], [C.evaluateGuess("BOBBY", "ROBIN")]);
  check("B à la fois vert et gris → vert", st2.B === "correct" && st2.Y === "absent");
  const ex = C.keyStates(["NOEL"], [C.evaluateGuess("NOEL", "LEON")], false);
  check("Expert : les jaunes ne sont pas montrés", Object.keys(ex).length === 0);
}

console.log("\n6) Tirage sans répétition (50 dernières)");
{
  let history = [], repeats = 0;
  for (let i = 0; i < 400; i++) {
    const e = C.pickEntry(DB, "difficile", C.CATS, history);
    const k = C.entryKey(e);
    if (history.slice(-50).includes(k)) repeats++;
    history.push(k); history = history.slice(-50);
  }
  check("400 tirages : aucune solution des 50 dernières", repeats === 0, `répétitions = ${repeats}`);
  const small = C.pickEntry(DB, "facile", ["cineaste"], DB.filter(e => e.cat === "cineaste").map(C.entryKey));
  check("petit vivier épuisé : on tire quand même", !!small);
  // chaque catégorie a la même chance, même si les comédiens sont deux fois plus nombreux
  const count = { film: 0, comedien: 0, cineaste: 0 };
  let seed = 7;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  for (let i = 0; i < 3000; i++) count[C.pickEntry(DB, "difficile", C.CATS, [], rnd).cat]++;
  const shares = C.CATS.map(c => Math.round((100 * count[c]) / 3000));
  check("tirage équilibré entre catégories (≈ 1/3 chacune)", shares.every(p => p >= 29 && p <= 38), `film/comédiens/cinéastes = ${shares.join(" / ")} %`);
}

console.log("\n7) Viviers par niveau et catégorie");
for (const lvl of C.LEVEL_ORDER) {
  const L = C.LEVELS[lvl];
  const sizes = C.CATS.map(c => C.poolFor(DB, lvl, [c]).length);
  const okLetters = C.poolFor(DB, lvl, C.CATS).every(e => C.lettersOf(e.answer).length <= L.maxLetters && e.level <= L.maxEntry);
  check(`${L.name} : films/comédiens/cinéastes = ${sizes.join("/")}`, sizes.every(n => n > 0) && okLetters);
}

console.log("\n8) La grille tient sur un iPhone de 375 px");
{
  // zone de grille sur un iPhone SE (375×667) : 375 - 20 de marges ; hauteur ≈ 667 - 52 - 186 - 40
  const W = 351, H = 360;
  let worst = { cs: 99 }, overflow = 0;
  for (const e of DB) {
    const { cells } = C.parseAnswer(e.answer);
    for (const lvl of C.LEVEL_ORDER) {
      if (C.lettersOf(e.answer).length > C.LEVELS[lvl].maxLetters) continue;
      const rows = C.LEVELS[lvl].tries;
      const lay = C.computeLayout(cells, rows, W, H);
      const widths = lay.lines.map(l => l.reduce((s, i) => s + ({ letter: 1, digit: .62, punct: .5, space: .38 })[cells[i].kind] * lay.cs, 0) + (l.length - 1) * lay.gap);
      const height = rows * lay.k * lay.cs + rows * (lay.k - 1) * lay.gap + (rows - 1) * lay.rowGap;
      if (Math.max(...widths) > W + 0.01 || height > H + 0.01) overflow++;
      if (lay.cs < worst.cs) worst = { cs: lay.cs, answer: e.answer, lvl, k: lay.k };
    }
  }
  check("aucun débordement (toutes entrées × tous niveaux)", overflow === 0, `débordements = ${overflow}`);
  check("cases ≥ 20 px même pour le nom le plus long", worst.cs >= 20, `plus petites cases : ${worst.cs}px pour « ${worst.answer} » (${worst.lvl}, ${worst.k} ligne·s)`);
}

console.log("\n9) Partage sans spoiler");
{
  const e = DB.find(x => x.answer === "LE PARRAIN");
  const g = { level: "moyen", guesses: ["LEPARRAIN"], evals: [C.evaluateGuess("LEPARRAIN", "LEPARRAIN")], status: "won", hintsUsed: 0, lostRows: 0 };
  const txt = C.shareText(g, e, false);
  check("le texte ne contient pas la réponse", !/PARRAIN/i.test(txt));
  console.log(txt.split("\n").map(l => "      " + l).join("\n"));
}

console.log("\n10) Catégories fusionnées et textes sans emoji");
{
  check("3 catégories : films, comédiens, cinéastes", C.CATS.join(",") === "film,comedien,cineaste");
  check("toute la base est rangée dans ces 3 catégories", DB.every(e => C.CATS.includes(e.cat)));
  check("anciennes catégories reprises", C.migrateCat("acteur") === "comedien" && C.migrateCat("actrice") === "comedien" &&
    C.migrateCat("realisateur") === "cineaste" && C.migrateCat("film") === "film");
  check("plus de mode Strict dans les niveaux", C.LEVEL_ORDER.every(l => !("strict" in C.LEVELS[l])) && !("buildKnown" in C));
  const EMOJI = /[☀-➿\u{1F000}-\u{1FAFF}️]/u;
  const hintTexts = DB.flatMap(e => C.textHints(e).map(h => h.text));
  check("indices sans emoji", !hintTexts.some(t => EMOJI.test(t)), `${hintTexts.length} indices`);
  check("libellés de catégorie sans emoji", Object.values(C.CAT_INFO).every(c => !EMOJI.test(c.label + c.plural)));
  const e = DB.find(x => x.cat === "comedien");
  const g = { level: "facile", guesses: ["X".repeat(C.lettersOf(e.answer).length)], evals: [C.evaluateGuess("X".repeat(C.lettersOf(e.answer).length), C.lettersOf(e.answer))], status: "lost", hintsUsed: 2, lostRows: 0 };
  const txt = C.shareText(g, e, false);
  const outsideGrid = txt.replace(/[🟩🟨⬛🟧🟦]/gu, "");
  check("partage : seules les cases de couleur restent en emoji", !EMOJI.test(outsideGrid) && txt.includes("Comédien·ne") && txt.includes("2 indices"), txt.split("\n")[0] + " / " + txt.split("\n")[1]);
}

console.log(`\n${pass} réussis, ${fail} échoués\n`);
process.exit(fail ? 1 : 0);
