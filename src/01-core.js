/* ===================== Cœur : données, normalisation, coloration ===================== */
/* Ce fichier ne touche pas au DOM : il est aussi chargé tel quel par les tests Node. */

const CAT_INFO = {
  film:     { icon: "film",   label: "Film",        plural: "Films" },
  comedien: { icon: "masque", label: "Comédien·ne", plural: "Comédiens" },
  cineaste: { icon: "camera", label: "Cinéaste",    plural: "Cinéastes" },
};
const CATS = Object.keys(CAT_INFO);
/** Anciennes catégories, encore présentes dans les réglages, l'historique ou une partie enregistrés. */
const OLD_CATS = { acteur: "comedien", actrice: "comedien", realisateur: "cineaste" };
function migrateCat(c) { return OLD_CATS[c] || c; }

const LEVELS = {
  facile:    { id: "facile",    name: "Facile",    tries: 7, maxLetters: 12, maxEntry: 1, freeHints: 2, hints: true,  yellowKeys: true },
  moyen:     { id: "moyen",     name: "Moyen",     tries: 6, maxLetters: 16, maxEntry: 2, freeHints: 1, hints: true,  yellowKeys: true },
  difficile: { id: "difficile", name: "Difficile", tries: 5, maxLetters: 20, maxEntry: 3, freeHints: 0, hints: true,  yellowKeys: true },
  expert:    { id: "expert",    name: "Expert",    tries: 5, maxLetters: 20, maxEntry: 4, freeHints: 0, hints: false, yellowKeys: false },
};
const LEVEL_ORDER = ["facile", "moyen", "difficile", "expert"];
const HISTORY_SIZE = 50;

/** Majuscules sans accents : É→E, Ç→C, Ñ→N, Œ→OE, Æ→AE. */
function normalize(str) {
  return String(str)
    .toUpperCase()
    .replace(/Œ/g, "OE").replace(/Æ/g, "AE").replace(/ẞ/g, "SS")
    .normalize("NFD").replace(/[̀-ͯ]/g, "");
}

/** Seulement les lettres A-Z d'un nom (ce que le joueur doit deviner). */
function lettersOf(str) {
  return normalize(str).replace(/[^A-Z]/g, "");
}

/**
 * Découpe une réponse en cases.
 * Chaque case : { kind: "letter"|"space"|"punct"|"digit", ch, li }
 * li = index de la lettre (0..n-1) pour les cases lettres, sinon -1.
 */
function parseAnswer(answer) {
  const cells = [];
  let li = 0;
  for (const raw of Array.from(String(answer))) {
    const n = normalize(raw);
    if (/^[A-Z]+$/.test(n)) {
      for (const ch of n) cells.push({ kind: "letter", ch, li: li++ });
    } else if (/^\s$/.test(raw)) {
      cells.push({ kind: "space", ch: " ", li: -1 });
    } else if (/^[0-9]$/.test(raw)) {
      cells.push({ kind: "digit", ch: raw, li: -1 });
    } else {
      cells.push({ kind: "punct", ch: raw, li: -1 });
    }
  }
  return { cells, letters: cells.filter(c => c.kind === "letter").map(c => c.ch).join("") };
}

/**
 * Coloration Wordle exacte.
 * 1er passage : les lettres bien placées (vert) ; on compte les lettres restantes de la solution.
 * 2e passage : une lettre n'est jaune que s'il en reste dans ce stock, qu'on décrémente.
 */
function evaluateGuess(guess, answer) {
  const g = Array.from(guess), a = Array.from(answer);
  if (g.length !== a.length) throw new Error("Longueurs différentes");
  const res = new Array(a.length).fill("absent");
  const stock = {};
  for (let i = 0; i < a.length; i++) {
    if (g[i] === a[i]) res[i] = "correct";
    else stock[a[i]] = (stock[a[i]] || 0) + 1;
  }
  for (let i = 0; i < a.length; i++) {
    if (res[i] === "correct") continue;
    if (stock[g[i]] > 0) { res[i] = "present"; stock[g[i]]--; }
  }
  return res;
}

const STATE_RANK = { absent: 1, present: 2, correct: 3 };
/** État d'une touche du clavier : vert > jaune > gris. */
function mergeKeyState(prev, next) {
  if (!prev) return next;
  return (STATE_RANK[next] || 0) > (STATE_RANK[prev] || 0) ? next : prev;
}
/** États du clavier pour tous les essais. En Expert, les jaunes ne sont pas montrés. */
function keyStates(guesses, evals, showYellow = true) {
  const out = {};
  guesses.forEach((g, r) => {
    Array.from(g).forEach((ch, i) => { out[ch] = mergeKeyState(out[ch], evals[r][i]); });
  });
  if (!showYellow) for (const k in out) if (out[k] === "present") delete out[k];
  return out;
}

/* ---------- Mise en page de la grille ---------- */
const UNITS = { letter: 1, digit: 0.62, punct: 0.5, space: 0.38 };

/**
 * Mots séparés par les espaces (on peut aussi couper après un tiret, qui reste en fin de ligne).
 * Un « mot » sans lettre (« : », « & ») reste collé au précédent.
 */
function wordsOf(cells) {
  const words = [];
  let cur = [];
  cells.forEach((c, i) => {
    if (c.kind === "space") { if (cur.length) words.push(cur); cur = []; }
    else if (c.ch === "-" && cur.length) { cur.push(i); words.push(cur); cur = []; }
    else cur.push(i);
  });
  if (cur.length) words.push(cur);
  const merged = [];
  for (const w of words) {
    const hasLetter = w.some(i => cells[i].kind === "letter");
    if (!hasLetter && merged.length) merged[merged.length - 1].push(...w);
    else merged.push(w.slice());
  }
  return merged;
}

/** Toutes les façons de couper la liste de mots en k lignes : renvoie des listes d'index de cases. */
function splitIntoLines(cells, k) {
  if (k === 1) return [[cells.map((_, i) => i)]];
  const words = wordsOf(cells);
  if (words.length < k) return [];
  const out = [];
  const lineFrom = (a, b) => { // mots a..b inclus, avec les espaces intérieurs
    const start = words[a][0], end = words[b][words[b].length - 1];
    const idx = [];
    for (let i = start; i <= end; i++) idx.push(i);
    return idx;
  };
  const rec = (start, left, acc) => {
    if (left === 1) { out.push([...acc, lineFrom(start, words.length - 1)]); return; }
    for (let end = start; end <= words.length - left; end++) rec(end + 1, left - 1, [...acc, lineFrom(start, end)]);
  };
  rec(0, k, []);
  return out;
}

function lineUnits(cells, line) { return line.reduce((s, i) => s + UNITS[cells[i].kind], 0); }

/**
 * Choisit la disposition (1 à 3 lignes par essai) qui donne les plus grandes cases
 * sans déborder de la zone disponible (largeur W, hauteur H, R essais).
 */
function computeLayout(cells, rows, W, H, maxCs = 62) {
  let best = null;
  for (let k = 1; k <= 3; k++) {
    for (const lines of splitIntoLines(cells, k)) {
      for (const gap of [4, 3, 2]) {
        const rowGap = k > 1 ? gap * 3 : gap;
        let csW = Infinity;
        for (const line of lines) csW = Math.min(csW, (W - (line.length - 1) * gap) / lineUnits(cells, line));
        const csH = (H - rows * (k - 1) * gap - (rows - 1) * rowGap) / (rows * k);
        const cs = Math.floor(Math.min(csW, csH, maxCs));
        if (cs < 24 && gap > 2) continue; // on resserre l'espacement si les cases deviennent petites
        // préfère moins de lignes, sauf gain net de taille
        const score = cs * (1 - 0.1 * (k - 1));
        if (!best || score > best.score) best = { lines, cs, gap, rowGap, k, score };
        break;
      }
    }
  }
  return best;
}

/* ---------- Tirage ---------- */
function entryKey(e) { return e.cat + ":" + lettersOf(e.answer); }

function poolFor(db, levelId, cats) {
  const L = LEVELS[levelId];
  return db.filter(e => cats.includes(e.cat) && e.level <= L.maxEntry && lettersOf(e.answer).length <= L.maxLetters);
}

/**
 * Tire une entrée au hasard en évitant les 50 dernières solutions jouées.
 * Chaque catégorie cochée a la même chance d'être tirée, quel que soit son nombre de noms.
 */
function pickEntry(db, levelId, cats, history, rnd = Math.random) {
  const pool = poolFor(db, levelId, cats);
  if (!pool.length) return null;
  const recent = new Set(history.slice(-HISTORY_SIZE));
  let cand = pool.filter(e => !recent.has(entryKey(e)));
  if (!cand.length) { // tout a été vu récemment : on prend la plus ancienne partie de l'historique
    const order = history.slice(-HISTORY_SIZE);
    let oldest = null, oldestPos = Infinity;
    for (const e of pool) {
      const pos = order.lastIndexOf(entryKey(e));
      if (pos < oldestPos) { oldestPos = pos; oldest = e; }
    }
    cand = [oldest];
  }
  const byCat = {};
  for (const e of cand) (byCat[e.cat] = byCat[e.cat] || []).push(e);
  const present = CATS.filter(c => byCat[c]);
  const list = byCat[present[Math.floor(rnd() * present.length)]];
  return list[Math.floor(rnd() * list.length)];
}

/* ---------- Indices ---------- */
function decadeOf(y) { return Math.floor(y / 10) * 10; }

/** Indices textuels disponibles, dans l'ordre de révélation. */
function textHints(e) {
  const out = [];
  const person = e.cat !== "film";
  if (e.year) out.push({ type: "year", text: person ? `Décennie phare : années ${decadeOf(e.year)}` : `Sortie : ${e.year}` });
  if (e.hint1) out.push({ type: "hint1", text: e.hint1 });
  if (e.hint2) out.push({ type: "hint2", text: person ? `Film associé : ${e.hint2}${e.year ? " (" + e.year + ")" : ""}` : `Réalisation : ${e.hint2}` });
  return out;
}

/* ---------- Partage (seules les cases de couleur restent en emoji : c'est la grille partagée) ---------- */
function shareText(game, entry, colorblind) {
  const L = LEVELS[game.level];
  const cat = CAT_INFO[entry.cat];
  const sq = colorblind ? { correct: "🟧", present: "🟦", absent: "⬛" } : { correct: "🟩", present: "🟨", absent: "⬛" };
  const { cells } = parseAnswer(entry.answer);
  const score = game.status === "won" ? game.guesses.length : "X";
  const lines = game.evals.map(ev => {
    let s = "";
    for (const c of cells) {
      if (c.kind === "letter") s += sq[ev[c.li]];
      else if (c.kind === "space") s += " ";
    }
    return s.replace(/ +/g, " ").trim();
  });
  const hints = game.hintsUsed ? ` · ${game.hintsUsed} indice${game.hintsUsed > 1 ? "s" : ""}` : "";
  return `CinéWordle · ${cat.label} · ${L.name}\n${score}/${L.tries - game.lostRows}${hints}\n\n${lines.join("\n")}`;
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { CAT_INFO, CATS, OLD_CATS, migrateCat, LEVELS, LEVEL_ORDER, HISTORY_SIZE, normalize, lettersOf, parseAnswer, evaluateGuess,
    mergeKeyState, keyStates, wordsOf, splitIntoLines, computeLayout, entryKey, poolFor, pickEntry, textHints, shareText };
}
