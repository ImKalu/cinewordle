/* ===================== Écrans secondaires & démarrage ===================== */

const UI = {
  statsTab: null,
  layoutAtOpen: null,

  animOn() {
    const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    return App.settings.anim && !reduced;
  },
  applyBodyClasses() {
    document.body.classList.toggle("colorblind", !!App.settings.colorblind);
    document.body.classList.toggle("no-anim", !App.settings.anim);
  },

  renderHome() {
    for (const b of $$(".level-btn")) b.setAttribute("aria-checked", String(b.dataset.level === App.level));
    const resume = $("#btn-resume");
    resume.hidden = !inProgress();
    if (inProgress()) {
      const g = App.game;
      resume.innerHTML = icon("play") + esc(`Reprendre · ${CAT_INFO[g.cat].label} · ${LEVELS[g.level].name}`);
    }
    $("#btn-play").innerHTML = inProgress() ? icon("plus") + "Nouvelle partie" : icon("play") + "Jouer";
  },

  renderTop() {
    const g = App.game, e = App.entry, L = LEVELS[g.level];
    const cat = CAT_INFO[e.cat];
    $("#cat-label").innerHTML = icon(cat.icon) + esc(cat.label);
    const n = lettersOf(e.answer).length;
    const usable = usableRows(g);
    const tryNo = Math.min(g.guesses.length + (g.status === "playing" ? 1 : 0), usable);
    $("#game-meta").textContent = `${L.name} · ${n} lettres · essai ${tryNo}/${usable}`;
    const btn = $("#btn-hint"), badge = $("#hint-badge");
    if (!L.hints) {
      btn.disabled = false;
      btn.style.opacity = ".35";
      badge.hidden = true;
      btn.setAttribute("aria-label", "Indices désactivés en mode Expert");
      return;
    }
    btn.style.opacity = "";
    const free = Math.max(0, L.freeHints - g.hintsUsed);
    badge.hidden = g.status !== "playing";
    badge.textContent = free > 0 ? String(free) : "−1";
    badge.classList.toggle("cost", free === 0);
    btn.setAttribute("aria-label", free > 0 ? `Indice : ${free} gratuit${free > 1 ? "s" : ""} restant${free > 1 ? "s" : ""}` : "Indice : coûte un essai");
  },

  renderHints(animateLast) {
    const g = App.game, e = App.entry;
    const box = $("#hints");
    const texts = Object.fromEntries(textHints(e).map(h => [h.type, h.text]));
    const sol = lettersOf(e.answer);
    box.innerHTML = g.hintsShown.map((t, k) => {
      const last = animateLast && k === g.hintsShown.length - 1 ? " new" : "";
      if (t.startsWith("letter:")) {
        const i = +t.slice(7);
        return `<span class="chip${last}">Lettre ${i + 1} : ${sol[i]}</span>`;
      }
      return `<span class="chip${last}">${esc(texts[t] || "")}</span>`;
    }).join("");
  },

  renderStats(id) {
    id = id || (App.game && App.game.status !== "playing" ? App.game.level : null) || this.statsTab || App.level;
    this.statsTab = id;
    $("#stats-tabs").innerHTML = LEVEL_ORDER.map(l =>
      `<button role="tab" data-tab="${l}" aria-selected="${l === id}">${LEVELS[l].name}</button>`).join("");
    const s = App.stats[id];
    const pct = s.played ? Math.round((100 * s.wins) / s.played) : 0;
    const lost = s.played - s.wins;
    const max = Math.max(1, ...s.dist, lost);
    let html = `<div class="stat-grid">
        <div><b>${s.played}</b><span>Parties</span></div>
        <div><b>${pct}</b><span>% victoires</span></div>
        <div><b>${s.streak}</b><span>Série en cours</span></div>
        <div><b>${s.best}</b><span>Meilleure série</span></div>
      </div>
      <h3>Nombre d'essais</h3><div class="histo" role="list">`;
    s.dist.forEach((v, i) => {
      const w = Math.round(8 + (92 * v) / max);
      const hl = s.lastGuesses === i + 1 ? " hl" : "";
      html += `<div class="histo-row" role="listitem" aria-label="${i + 1} essai${i ? "s" : ""} : ${v} victoire${v > 1 ? "s" : ""}"><span>${i + 1}</span><div class="histo-bar${hl}" style="width:${w}%">${v}</div></div>`;
    });
    html += `<div class="histo-row lost" role="listitem" aria-label="Défaites : ${lost}"><span>×</span><div class="histo-bar" style="width:${Math.round(8 + (92 * lost) / max)}%">${lost}</div></div></div>`;
    $("#stats-content").innerHTML = html;
  },

  renderSettings() {
    const st = App.settings;
    this.layoutAtOpen = st.layout;
    for (const cb of $$("#cat-checks input")) cb.checked = !!st.cats[cb.dataset.cat];
    for (const b of $$("[data-layout]")) b.setAttribute("aria-checked", String(b.dataset.layout === st.layout));
    for (const cb of $$("[data-set]")) cb.checked = !!st[cb.dataset.set];
    $("#db-count").textContent = `${DB.length} noms dans la base`;
  },

  onSettingsClosed() {
    this.applyBodyClasses();
    if (currentScreen === "game" && App.game) {
      Keyboard.build(App.settings.layout, onKey);
      paintKeys();
    }
  },

  renderRules() {
    $("#ex-1").innerHTML = exampleRow("PIRATE", ["correct", "absent", "present", "absent", "absent", "absent"],
      "Exemple : P bien placée, R présente ailleurs, les autres absentes");
    $("#ex-2").innerHTML = exampleRow("JEAN-PAUL BELMONDO", [], "Exemple : JEAN tiret PAUL espace BELMONDO, 4 plus 4 plus 8 lettres", 17, 2);
    $("#ex-3").innerHTML = exampleRow("NANA", ["present", "present", "correct", "correct"],
      "Exemple : N et A jaunes, puis N et A verts");
  },
};

function saveSettings() { store.set("settings", App.settings); }

/* ---------- Hauteur réelle de l'écran (barres Safari, mode plein écran) ---------- */
function setAppHeight() {
  document.documentElement.style.setProperty("--app-h", window.innerHeight + "px");
}
let resizeTimer = null;
function onResize() {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    setAppHeight();
    if (currentScreen === "game" && App.game && !App.busy) Board.build(App.game, App.entry);
  }, 120);
}

/* ---------- Démarrage ---------- */
function init() {
  fillIcons();
  Sound.setEnabled(() => App.settings.sound);
  UI.applyBodyClasses();
  setAppHeight();
  window.addEventListener("resize", onResize);
  window.addEventListener("orientationchange", onResize);

  // partie en cours à restaurer (enregistrée peut-être avec une ancienne catégorie)
  const saved = store.get("game", null);
  if (saved && saved.status === "playing" && LEVELS[saved.level]) {
    saved.cat = migrateCat(saved.cat);
    const e = findEntry(saved);
    if (e && validGame(saved, e)) { App.game = saved; App.entry = e; }
  }
  UI.renderHome();

  // accueil
  $(".levels").addEventListener("click", ev => {
    const b = ev.target.closest(".level-btn");
    if (!b) return;
    App.level = b.dataset.level;
    store.set("level", App.level);
    UI.renderHome();
    Sound.key(); buzz(6);
  });
  $("#btn-play").onclick = () => requestNewGame();
  $("#btn-resume").onclick = () => enterGame();
  $("#btn-back").onclick = () => { if (!App.busy) { showScreen("home"); UI.renderHome(); } };
  $("#btn-hint").onclick = () => onHint();
  for (const b of $$("[data-open]")) b.addEventListener("click", () => openPanel(b.dataset.open));
  for (const b of $$("[data-close]")) b.addEventListener("click", () => closePanel());

  // stats
  $("#stats-tabs").addEventListener("click", ev => {
    const b = ev.target.closest("[data-tab]");
    if (b) UI.renderStats(b.dataset.tab);
  });
  $("#btn-reset").onclick = async () => {
    const ok = await confirmUI("Remise à zéro", "Effacer les statistiques de tous les niveaux ? Cette action est définitive.", "Tout effacer", "Annuler", true);
    if (!ok) return;
    App.stats = emptyStats();
    store.set("stats", App.stats);
    UI.renderStats();
    toast("Statistiques remises à zéro");
  };

  // réglages
  $("#cat-checks").addEventListener("change", ev => {
    const cb = ev.target;
    const next = Object.assign({}, App.settings.cats, { [cb.dataset.cat]: cb.checked });
    if (!CATS.some(c => next[c])) {
      cb.checked = true;
      toast("Au moins une catégorie doit rester cochée");
      Sound.error(); buzz([30, 40, 30]);
      return;
    }
    App.settings.cats = next;
    saveSettings();
  });
  for (const b of $$("[data-layout]")) b.addEventListener("click", () => {
    App.settings.layout = b.dataset.layout;
    saveSettings();
    UI.renderSettings();
  });
  for (const cb of $$("[data-set]")) cb.addEventListener("change", () => {
    App.settings[cb.dataset.set] = cb.checked;
    saveSettings();
    UI.applyBodyClasses();
    if (cb.dataset.set === "sound" && cb.checked) { Sound.unlock(); Sound.key(); }
  });

  // modale : clic sur le fond = annuler (sauf résultats)
  $("#modal").addEventListener("click", ev => { if (ev.target.id === "modal" && modalResolve) closeModal(false); });

  // clavier physique
  document.addEventListener("keydown", ev => {
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (modalOpen()) { if (ev.key === "Escape") closeModal(false); return; }
    if (panelOpen()) { if (ev.key === "Escape") closePanel(); return; }
    if (currentScreen !== "game") return;
    if (ev.key === "Enter") { ev.preventDefault(); onKey("ENTER"); }
    else if (ev.key === "Backspace" || ev.key === "Delete") { ev.preventDefault(); onKey("BACK"); }
    else if (ev.key === "Escape") { showScreen("home"); UI.renderHome(); }
    else if (ev.key.length === 1) {
      const n = normalize(ev.key);
      if (/^[A-Z]+$/.test(n)) { ev.preventDefault(); for (const ch of n) onKey(ch); }
    }
  });

  // iOS : débloque l'audio au premier geste ; bloque le zoom par pincement
  const unlock = () => Sound.unlock();
  document.addEventListener("touchend", unlock, { once: true, passive: true });
  document.addEventListener("click", unlock, { once: true });
  document.addEventListener("gesturestart", ev => ev.preventDefault());
  document.addEventListener("dblclick", ev => ev.preventDefault());

  // Une fois le jeu en ligne (https) : service worker posé à côté pour l'ouvrir sans réseau.
  // Ouvert en simple fichier, ou si sw.js est absent, rien ne change.
  if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
}

init();
