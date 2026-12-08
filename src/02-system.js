/* ===================== Stockage, sons, vibrations ===================== */

const store = {
  get(key, fallback) {
    try {
      const v = localStorage.getItem("cinewordle." + key);
      return v == null ? fallback : JSON.parse(v);
    } catch (e) { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem("cinewordle." + key, JSON.stringify(value)); } catch (e) { /* stockage plein ou privé */ }
  },
};

const DEFAULT_SETTINGS = {
  cats: { film: true, comedien: true, cineaste: true },
  layout: "azerty", sound: true, anim: true, colorblind: false,
};

function emptyStats() {
  const s = {};
  for (const id of LEVEL_ORDER) s[id] = { played: 0, wins: 0, streak: 0, best: 0, dist: new Array(LEVELS[id].tries).fill(0), lastGuesses: 0 };
  return s;
}

function loadSettings() {
  const s = store.get("settings", {});
  const out = Object.assign({}, DEFAULT_SETTINGS, s);
  delete out.strict; // ancien mode Strict, retiré
  // anciennes catégories : Acteurs ou Actrices cochés → Comédiens ; Réalisateurs → Cinéastes
  const saved = {};
  for (const [k, v] of Object.entries((s && s.cats) || {})) {
    const c = migrateCat(k);
    if (CATS.includes(c)) saved[c] = !!saved[c] || !!v;
  }
  out.cats = Object.assign({}, DEFAULT_SETTINGS.cats, saved);
  if (!CATS.some(c => out.cats[c])) out.cats = Object.assign({}, DEFAULT_SETTINGS.cats);
  if (out.layout !== "qwerty") out.layout = "azerty";
  return out;
}

function loadStats() {
  const base = emptyStats();
  const s = store.get("stats", null);
  if (s && typeof s === "object") {
    for (const id of LEVEL_ORDER) {
      if (!s[id]) continue;
      Object.assign(base[id], s[id]);
      const n = LEVELS[id].tries;
      const d = Array.isArray(s[id].dist) ? s[id].dist.slice(0, n) : [];
      while (d.length < n) d.push(0);
      base[id].dist = d;
    }
  }
  return base;
}

/* ---------- Retour haptique (navigator.vibrate n'existe pas sur iOS) ---------- */
function buzz(pattern) {
  try { if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") navigator.vibrate(pattern); } catch (e) { /* ignoré */ }
}

/* ---------- Sons générés avec WebAudio ---------- */
const Sound = (() => {
  let ctx = null;
  let enabled = () => true;
  function ac() {
    if (!ctx) {
      const C = window.AudioContext || window.webkitAudioContext;
      if (!C) return null;
      try { ctx = new C(); } catch (e) { return null; }
    }
    if (ctx.state === "suspended") { try { ctx.resume(); } catch (e) { /* */ } }
    return ctx;
  }
  function tone(freq, dur, type = "sine", vol = 0.06, when = 0, slideTo = 0) {
    if (!enabled()) return;
    const c = ac();
    if (!c) return;
    try {
      const t = c.currentTime + when;
      const o = c.createOscillator(), g = c.createGain();
      o.type = type;
      o.frequency.setValueAtTime(freq, t);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(c.destination);
      o.start(t); o.stop(t + dur + 0.03);
    } catch (e) { /* */ }
  }
  return {
    setEnabled(fn) { enabled = fn; },
    unlock() { // iOS : le contexte audio doit être créé pendant un geste de l'utilisateur
      if (!enabled()) return;
      const c = ac();
      if (!c) return;
      try { const b = c.createBuffer(1, 1, 22050), s = c.createBufferSource(); s.buffer = b; s.connect(c.destination); s.start(0); } catch (e) { /* */ }
    },
    key() { tone(720, 0.045, "triangle", 0.045); },
    del() { tone(360, 0.05, "triangle", 0.04); },
    flip(state) { tone(state === "correct" ? 880 : state === "present" ? 659 : 392, 0.09, "sine", 0.05); },
    error() { tone(150, 0.16, "square", 0.035); tone(120, 0.2, "square", 0.03, 0.09); },
    hint() { tone(988, 0.12, "sine", 0.05); tone(1319, 0.2, "sine", 0.045, 0.1); },
    win() { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.25, "triangle", 0.06, i * 0.11)); },
    lose() { [392, 330, 277, 196].forEach((f, i) => tone(f, 0.32, "sawtooth", 0.025, i * 0.17)); },
  };
})();
