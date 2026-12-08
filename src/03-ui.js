/* ===================== Interface : écrans, grille, clavier, modales ===================== */

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const wait = ms => new Promise(r => setTimeout(r, ms));
const STATE_FR = { correct: "bien placée", present: "présente ailleurs", absent: "absente" };
const SEP_FR = { " ": "espace", "-": "tiret", "'": "apostrophe", "’": "apostrophe", ".": "point", ":": "deux-points", "!": "point d'exclamation", "?": "point d'interrogation", ",": "virgule", "°": "degré", "*": "astérisque", "&": "et" };

function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }

/* ---------- Toast & annonce VoiceOver ---------- */
let toastTimer = null;
function toast(msg, ms = 1700) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), ms);
}
function hideToast() {
  clearTimeout(toastTimer);
  $("#toast").classList.remove("show");
}
function announce(msg) {
  const sr = $("#sr");
  sr.textContent = "";
  setTimeout(() => { sr.textContent = msg; }, 30);
}

/* ---------- Écrans ---------- */
let currentScreen = "home";
const panelStack = [];
function showScreen(name) {
  for (const id of ["home", "game"]) $("#screen-" + id).classList.toggle("active", id === name);
  currentScreen = name;
}
function openPanel(name) {
  const el = $("#screen-" + name);
  if (!el || !el.hidden) return;
  if (name === "stats") UI.renderStats();
  if (name === "settings") UI.renderSettings();
  if (name === "rules") UI.renderRules();
  hideToast();
  el.hidden = false;
  el.classList.add("active");
  panelStack.push(name);
  const first = $(".panel-head .icon-btn", el);
  if (first) first.focus({ preventScroll: true });
}
function closePanel() {
  const name = panelStack.pop();
  if (!name) return;
  const el = $("#screen-" + name);
  el.hidden = true;
  el.classList.remove("active");
  if (name === "settings") UI.onSettingsClosed();
}
function panelOpen() { return panelStack.length > 0; }

/* ---------- Modale générique (jamais d'alert/confirm natifs) ---------- */
let modalResolve = null;
function openModal(html, onReady) {
  const m = $("#modal"), card = $("#modal-card");
  card.innerHTML = html;
  m.hidden = false;
  if (onReady) onReady(card);
  const btn = $("[data-autofocus]", card) || $("button", card);
  if (btn) btn.focus({ preventScroll: true });
}
function closeModal(value) {
  $("#modal").hidden = true;
  $("#modal-card").innerHTML = "";
  if (modalResolve) { const r = modalResolve; modalResolve = null; r(value); }
}
function modalOpen() { return !$("#modal").hidden; }
/** Confirmation dans l'interface. Renvoie une promesse booléenne. */
function confirmUI(title, message, okLabel = "Confirmer", cancelLabel = "Annuler", danger = false) {
  return new Promise(resolve => {
    modalResolve = resolve;
    openModal(`
      <h2 id="modal-title">${esc(title)}</h2>
      <p>${esc(message)}</p>
      <div class="modal-actions">
        <button class="btn btn-ghost" data-act="no">${esc(cancelLabel)}</button>
        <button class="btn ${danger ? "btn-velvet" : "btn-gold"}" data-act="yes" data-autofocus>${esc(okLabel)}</button>
      </div>`, card => {
      $("[data-act=yes]", card).onclick = () => closeModal(true);
      $("[data-act=no]", card).onclick = () => closeModal(false);
    });
  });
}

/* ---------- Grille ---------- */
const Board = {
  rowsEls: [],       // éléments .row
  tiles: [],         // tiles[r][li] = élément case lettre
  layout: null,

  build(game, entry) {
    const board = $("#board"), wrap = $("#board-wrap");
    const { cells } = parseAnswer(entry.answer);
    const L = LEVELS[game.level];
    const rows = L.tries;
    const W = Math.max(200, wrap.clientWidth - 4), H = Math.max(160, wrap.clientHeight - 8);
    const lay = computeLayout(cells, rows, W, H);
    this.layout = lay;
    board.innerHTML = "";
    board.style.setProperty("--cs", lay.cs + "px");
    board.style.setProperty("--gap", lay.gap + "px");
    board.style.setProperty("--row-gap", lay.rowGap + "px");
    this.rowsEls = []; this.tiles = [];
    for (let r = 0; r < rows; r++) {
      const row = document.createElement("div");
      row.className = "row";
      row.setAttribute("role", "row");
      const rowTiles = [];
      for (const line of lay.lines) {
        const ln = document.createElement("div");
        ln.className = "line";
        for (const i of line) {
          const c = cells[i];
          const d = document.createElement("div");
          if (c.kind === "letter") {
            d.className = "tile";
            d.setAttribute("role", "gridcell");
            rowTiles[c.li] = d;
          } else {
            d.className = "sep " + c.kind;
            d.textContent = c.kind === "space" ? "" : c.ch;
            d.setAttribute("aria-hidden", "true");
          }
          ln.appendChild(d);
        }
        row.appendChild(ln);
      }
      board.appendChild(row);
      this.rowsEls.push(row);
      this.tiles.push(rowTiles);
    }
    this.paintAll(game, entry);
  },

  setTile(r, i, letter, state, extra) {
    const t = this.tiles[r] && this.tiles[r][i];
    if (!t) return;
    t.textContent = letter || "";
    t.className = "tile" + (letter ? " filled" : "") + (state ? " " + state : "") + (extra ? " " + extra : "");
    const n = this.tiles[r].length;
    t.setAttribute("aria-label", `Essai ${r + 1}, lettre ${i + 1} sur ${n} : ${letter || "vide"}${state ? ", " + STATE_FR[state] : ""}`);
  },

  paintAll(game, entry) {
    const L = LEVELS[game.level];
    const n = lettersOf(entry.answer).length;
    const usable = L.tries - game.lostRows;
    for (let r = 0; r < L.tries; r++) {
      const row = this.rowsEls[r];
      row.classList.toggle("burned", r >= usable);
      row.setAttribute("aria-label", r >= usable ? `Essai ${r + 1} : sacrifié pour un indice` : `Essai ${r + 1}`);
      for (let i = 0; i < n; i++) {
        if (r < game.guesses.length) this.setTile(r, i, game.guesses[r][i], game.evals[r][i]);
        else if (r === game.guesses.length && game.status === "playing" && r < usable) this.paintInputTile(game, i);
        else this.setTile(r, i, "", null);
      }
    }
  },

  paintInputTile(game, i) {
    const r = game.guesses.length;
    const ch = game.current[i] || "";
    const locked = game.revealed.includes(i);
    this.setTile(r, i, ch, null, locked ? "locked" : "active-row");
    if (locked) this.tiles[r][i].setAttribute("aria-label", `Essai ${r + 1}, lettre ${i + 1} : ${ch}, révélée par un indice`);
  },

  pop(r, i) {
    const t = this.tiles[r] && this.tiles[r][i];
    if (!t || !UI.animOn()) return;
    t.classList.remove("pop"); void t.offsetWidth; t.classList.add("pop");
  },

  shake(r) {
    const row = this.rowsEls[r];
    if (!row) return;
    if (!UI.animOn()) return;
    row.classList.remove("shake"); void row.offsetWidth; row.classList.add("shake");
    setTimeout(() => row.classList.remove("shake"), 500);
  },

  /** Retourne les cases d'une ligne une à une. */
  async reveal(r, guess, ev) {
    const n = ev.length;
    if (!UI.animOn()) {
      for (let i = 0; i < n; i++) this.setTile(r, i, guess[i], ev[i]);
      return;
    }
    const step = Math.max(70, Math.min(260, 1600 / n)), half = 220;
    for (let i = 0; i < n; i++) {
      const t = this.tiles[r][i];
      setTimeout(() => {
        t.classList.add("flipping");
        setTimeout(() => {
          this.setTile(r, i, guess[i], ev[i]);
          Sound.flip(ev[i]);
        }, half);
      }, i * step);
    }
    await wait((n - 1) * step + half * 2 + 30);
  },

  async bounce(r) {
    if (!UI.animOn()) return;
    const ts = this.tiles[r];
    const step = Math.max(40, Math.min(100, 900 / ts.length));
    ts.forEach((t, i) => { t.style.animationDelay = i * step + "ms"; t.classList.add("bounce"); });
    await wait(900 + ts.length * step);
    ts.forEach(t => { t.classList.remove("bounce"); t.style.animationDelay = ""; });
  },
};

/* ---------- Clavier ---------- */
const KEY_ROWS = {
  azerty: ["AZERTYUIOP", "QSDFGHJKLM", ">WXCVBN<"],
  qwerty: ["QWERTYUIOP", "_ASDFGHJKL_", ">ZXCVBNM<"],
};
const Keyboard = {
  build(layout, onKey) {
    const kb = $("#keyboard");
    kb.innerHTML = "";
    for (const rowStr of KEY_ROWS[layout]) {
      const row = document.createElement("div");
      row.className = "krow";
      for (const k of rowStr) {
        if (k === "_") { const s = document.createElement("span"); s.className = "half"; row.appendChild(s); continue; }
        const b = document.createElement("button");
        b.type = "button";
        if (k === ">") { b.className = "key wide enter"; b.textContent = "ENTRÉE"; b.dataset.key = "ENTER"; b.setAttribute("aria-label", "Valider l'essai"); }
        else if (k === "<") { b.className = "key wide back"; b.textContent = "⌫"; b.dataset.key = "BACK"; b.setAttribute("aria-label", "Effacer"); }
        else { b.className = "key"; b.textContent = k; b.dataset.key = k; b.setAttribute("aria-label", k); }
        row.appendChild(b);
      }
      kb.appendChild(row);
    }
    kb.onclick = e => {
      const b = e.target.closest("button[data-key]");
      if (b) onKey(b.dataset.key);
    };
  },
  paint(states) {
    for (const b of $$("#keyboard .key[data-key]")) {
      const k = b.dataset.key;
      if (k.length !== 1) continue;
      const st = states[k];
      b.classList.remove("correct", "present", "absent");
      if (st) b.classList.add(st);
      b.setAttribute("aria-label", st ? `${k}, ${STATE_FR[st]}` : k);
    }
  },
};

/** Petites lignes d'exemple pour l'écran des règles. */
function exampleRow(answer, states, label, cs = 34, gap = 4) {
  // states : tableau aligné sur les lettres ("correct" | "present" | "absent" | "")
  const { cells } = parseAnswer(answer);
  let html = `<div class="line" style="--cs:${cs}px;--gap:${gap}px" role="img" aria-label="${esc(label)}">`;
  for (const c of cells) {
    if (c.kind === "letter") html += `<div class="tile ${states[c.li] || "filled"}">${c.ch}</div>`;
    else html += `<div class="sep ${c.kind}">${c.kind === "space" ? "" : esc(c.ch)}</div>`;
  }
  return html + "</div>";
}
