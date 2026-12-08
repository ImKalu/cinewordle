/* ===================== Partie ===================== */

const KNOWN = buildKnown(DB);
const App = {
  settings: loadSettings(),
  stats: loadStats(),
  history: store.get("history", []),
  level: store.get("level", "moyen"),
  game: null,
  entry: null,
  busy: false,
};
if (!LEVELS[App.level]) App.level = "moyen";
if (!Array.isArray(App.history)) App.history = [];

const activeCats = () => CATS.filter(c => App.settings.cats[c]);
const answerLetters = () => lettersOf(App.entry.answer);
const usableRows = g => LEVELS[g.level].tries - g.lostRows;
const inProgress = () => !!(App.game && App.game.status === "playing");
const hasProgress = () => inProgress() && (App.game.guesses.length > 0 || App.game.hintsUsed > 0);
const strictOn = () => LEVELS[App.game.level].strict || App.settings.strict;
function saveGame() { store.set("game", App.game); }

function findEntry(g) { return DB.find(e => e.cat === g.cat && e.answer === g.answer) || null; }
function validGame(g, e) {
  const n = lettersOf(e.answer).length;
  return Array.isArray(g.guesses) && Array.isArray(g.evals) && g.guesses.length === g.evals.length &&
    Array.isArray(g.current) && g.current.length === n && Array.isArray(g.revealed) && Array.isArray(g.hintsShown) &&
    typeof g.lostRows === "number" && g.guesses.every(x => typeof x === "string" && x.length === n);
}

/* ---------- Démarrage ---------- */
async function requestNewGame() {
  if (hasProgress()) {
    const ok = await confirmUI("Nouvelle partie ?", "La partie en cours sera abandonnée et comptera comme une défaite.", "Abandonner", "Continuer", true);
    if (!ok) return;
    recordResult(false);
    saveGame();
  }
  startNewGame();
}

function startNewGame() {
  const e = pickEntry(DB, App.level, activeCats(), App.history);
  if (!e) { toast("Aucun nom disponible avec ces réglages"); return; }
  App.history.push(entryKey(e));
  App.history = App.history.slice(-HISTORY_SIZE);
  store.set("history", App.history);
  const n = lettersOf(e.answer).length;
  App.game = {
    cat: e.cat, answer: e.answer, level: App.level,
    guesses: [], evals: [], current: new Array(n).fill(""),
    hintsUsed: 0, hintsShown: [], revealed: [], lostRows: 0,
    status: "playing", recorded: false,
  };
  App.entry = e;
  saveGame();
  enterGame();
}

function enterGame() {
  if (!App.game) return;
  showScreen("game");
  UI.renderTop();
  UI.renderHints(false);
  Keyboard.build(App.settings.layout, onKey);
  Board.build(App.game, App.entry);
  paintKeys();
  const { cells } = parseAnswer(App.entry.answer);
  const words = wordsOf(cells).map(w => w.filter(i => cells[i].kind === "letter").length).filter(Boolean);
  const cat = CAT_INFO[App.entry.cat].label;
  const desc = words.length > 1 ? `${words.length} mots de ${words.join(", ")} lettres` : `${words[0]} lettres`;
  announce(`${cat} à deviner : ${desc}. ${usableRows(App.game) - App.game.guesses.length} essais restants.`);
  if (App.game.status !== "playing") setTimeout(showEnd, 300);
}

/* ---------- Saisie ---------- */
function onKey(k) {
  if (modalOpen() || panelOpen() || currentScreen !== "game" || !App.game) return;
  if (App.game.status !== "playing") { if (k === "ENTER" && !App.busy) showEnd(); return; }
  if (k === "ENTER") submit();
  else if (k === "BACK") backspace();
  else if (/^[A-Z]$/.test(k)) typeLetter(k);
}

function typeLetter(ch) {
  const g = App.game;
  if (App.busy) return;
  const i = g.current.findIndex((c, idx) => !c && !g.revealed.includes(idx));
  if (i < 0) return;
  g.current[i] = ch;
  Board.paintInputTile(g, i);
  Board.pop(g.guesses.length, i);
  Sound.key(); buzz(8);
  saveGame();
}

function backspace() {
  const g = App.game;
  if (App.busy) return;
  for (let i = g.current.length - 1; i >= 0; i--) {
    if (g.current[i] && !g.revealed.includes(i)) {
      g.current[i] = "";
      Board.paintInputTile(g, i);
      Sound.del(); buzz(5);
      saveGame();
      return;
    }
  }
}

function invalid(r, msg) {
  Board.shake(r);
  toast(msg);
  announce(msg);
  Sound.error();
  buzz([30, 40, 30]);
}

async function submit() {
  const g = App.game;
  if (App.busy || g.status !== "playing") return;
  const r = g.guesses.length;
  if (g.current.some(c => !c)) return invalid(r, "Pas assez de lettres");
  const guess = g.current.join("");
  const sol = answerLetters();
  if (strictOn() && guess !== sol && !KNOWN[g.cat].has(guess)) return invalid(r, "Inconnu au bataillon");

  const ev = evaluateGuess(guess, sol);
  g.guesses.push(guess);
  g.evals.push(ev);
  const won = guess === sol;
  if (won) g.status = "won";
  else if (g.guesses.length >= usableRows(g)) g.status = "lost";
  g.current = new Array(sol.length).fill("");
  if (g.status === "playing") g.revealed.forEach(i => { g.current[i] = sol[i]; });
  if (g.status !== "playing") recordResult(won); // enregistré avant l'animation : fermer l'appli ne triche pas
  saveGame();

  App.busy = true;
  await Board.reveal(r, guess, ev);
  Board.paintAll(g, App.entry);
  paintKeys();
  UI.renderTop();
  announce(`Essai ${r + 1} : ` + Array.from(guess).map((c, i) => `${c} ${STATE_FR[ev[i]]}`).join(", ") + ".");
  if (won) {
    Sound.win(); buzz([20, 40, 20, 40, 80]);
    await Board.bounce(r);
  } else if (g.status === "lost") {
    Sound.lose(); buzz(220);
    await wait(500);
  }
  App.busy = false;
  if (g.status !== "playing") showEnd();
}

function paintKeys() {
  const g = App.game;
  const st = keyStates(g.guesses, g.evals, LEVELS[g.level].yellowKeys);
  const sol = answerLetters();
  g.revealed.forEach(i => { st[sol[i]] = "correct"; });
  Keyboard.paint(st);
}

/* ---------- Résultats ---------- */
function recordResult(won) {
  const g = App.game;
  if (!g || g.recorded) return;
  g.recorded = true;
  if (!won) g.status = "lost";
  const s = App.stats[g.level];
  s.played++;
  if (won) {
    s.wins++; s.streak++; s.best = Math.max(s.best, s.streak);
    s.dist[g.guesses.length - 1] = (s.dist[g.guesses.length - 1] || 0) + 1;
    s.lastGuesses = g.guesses.length;
  } else {
    s.streak = 0; s.lastGuesses = 0;
  }
  store.set("stats", App.stats);
}

function showEnd() {
  const g = App.game, e = App.entry, s = App.stats[g.level];
  const won = g.status === "won";
  const cat = CAT_INFO[e.cat];
  const n = g.guesses.length;
  const title = won ? (n === 1 ? "Du premier coup !" : "C'est dans la boîte !") : "Coupez !";
  const sub = won ? `Trouvé en ${n} essai${n > 1 ? "s" : ""}${g.hintsUsed ? ` avec ${g.hintsUsed} indice${g.hintsUsed > 1 ? "s" : ""}` : ""} 🎉` : "La réponse était :";
  const metaLines = e.cat === "film"
    ? [`${cat.icon} ${cat.label} · ${e.year}`, `Réalisation : ${e.hint2}`]
    : [`${cat.icon} ${cat.label} · ${e.hint1}`, `Film associé : ${e.hint2} (${e.year})`];
  const pct = s.played ? Math.round((100 * s.wins) / s.played) : 0;
  openModal(`
    <h2 id="modal-title">${title}</h2>
    <p class="answer-meta">${esc(sub)}</p>
    <div class="answer">${esc(e.answer)}</div>
    <p class="answer-meta">${metaLines.map(esc).join("<br>")}</p>
    ${e.trivia ? `<div class="trivia">🎞️ ${esc(e.trivia)}</div>` : ""}
    <div class="mini-stats" aria-label="Statistiques du niveau ${LEVELS[g.level].name}">
      <div><b>${s.played}</b>Parties</div><div><b>${pct}%</b>Victoires</div><div><b>${s.streak}</b>Série</div><div><b>${s.best}</b>Record</div>
    </div>
    <div class="modal-actions">
      <button class="btn btn-ghost" data-act="share">Partager</button>
      <button class="btn btn-gold" data-act="again" data-autofocus>Rejouer</button>
    </div>
    <button class="link-btn" data-act="close">Voir la grille</button>
    <button class="link-btn" data-act="home">Accueil</button>`, card => {
    $("[data-act=again]", card).onclick = () => { closeModal(); startNewGame(); };
    $("[data-act=share]", card).onclick = shareResult;
    $("[data-act=close]", card).onclick = () => { closeModal(); toast("Touchez ENTRÉE pour revoir le résultat", 2200); };
    $("[data-act=home]", card).onclick = () => { closeModal(); showScreen("home"); UI.renderHome(); };
  });
}

async function shareResult() {
  const text = shareText(App.game, App.entry, App.settings.colorblind);
  if (navigator.share) {
    try { await navigator.share({ text }); return; }
    catch (err) { if (err && err.name === "AbortError") return; }
  }
  toast((await copyText(text)) ? "Résultat copié dans le presse-papier 📋" : "Impossible de copier le résultat");
}

async function copyText(t) {
  try {
    if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(t); return true; }
  } catch (e) { /* on tente la méthode ancienne */ }
  try {
    const ta = document.createElement("textarea");
    ta.value = t; ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.top = "0"; ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select(); ta.setSelectionRange(0, t.length);
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  } catch (e) { return false; }
}

/* ---------- Indices ---------- */
function nextHint(g, e) {
  const texts = textHints(e).filter(h => !g.hintsShown.includes(h.type));
  if (texts.length) return texts[0];
  const sol = lettersOf(e.answer);
  const known = new Set(g.revealed);
  g.evals.forEach(ev => ev.forEach((st, i) => { if (st === "correct") known.add(i); }));
  const cand = [];
  for (let i = 0; i < sol.length; i++) if (!known.has(i)) cand.push(i);
  if (cand.length <= 1) return null; // on ne révèle jamais la dernière lettre inconnue
  return { type: "letter", index: cand[Math.floor(Math.random() * cand.length)] };
}

async function onHint() {
  const g = App.game;
  if (!g || App.busy || modalOpen()) return;
  if (g.status !== "playing") { toast("La partie est terminée"); return; }
  const L = LEVELS[g.level];
  if (!L.hints) { invalid(g.guesses.length, "Aucun indice en mode Expert 🎩"); return; }
  const h = nextHint(g, App.entry);
  if (!h) { toast("Plus aucun indice disponible"); return; }
  if (g.hintsUsed >= L.freeHints) {
    const left = usableRows(g) - g.guesses.length;
    if (left < 2) { invalid(g.guesses.length, "Plus assez d'essais pour un indice"); return; }
    const ok = await confirmUI("Indice payant 💡", `Cet indice coûte un essai : il vous en restera ${left - 1}.`, "Révéler", "Annuler");
    if (!ok) return;
    g.lostRows++;
  }
  if (h.type === "letter") {
    g.revealed.push(h.index);
    g.hintsShown.push("letter:" + h.index);
    g.current[h.index] = answerLetters()[h.index];
  } else {
    g.hintsShown.push(h.type);
  }
  g.hintsUsed++;
  saveGame();
  Sound.hint(); buzz(15);
  UI.renderHints(true);
  Board.build(g, App.entry); // la zone d'indices a grandi : on recalcule la taille des cases
  paintKeys();
  UI.renderTop();
  const last = $("#hints .chip:last-child");
  if (last) announce("Indice : " + last.textContent);
}
