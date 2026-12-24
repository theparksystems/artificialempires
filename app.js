"use strict";
/* ARTIFICIAL EMPIRE interface. Rules live in engine.js. This file draws,
   asks, and never decides a number. */
const E = window.Empire;
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const APP_VERSION = "1.04";
let st = null, sel = null, busy = false, models = [], modelInfo = [], ollamaOk = false, ollamaNote = "";
let cam = { t: 32, ox: 0, oy: 0 }, hover = null, flashes = [], moveAnim = null;
let playbackGhost = null, playbackSkip = false, turnSnapshot = null, undoHistory = [];
let currentAbort = null, thinkTimer = null, activeTiming = null, warmed = new Set(), undoStack = null, settingsReturn = "home", reachCache = [];
let streamingChat = null; // {civ, text} live tokens, in the chat, never saved

const DEFAULTS = { sound: true, volume: 0.7, aiSpeed: "normal", cadence: "normal",
  timeout: 60, perfVersion: 3, grid: true, yields: false, reduced: false, confirm: true,
  popups: "important", music: true, musicVolume: 0.35, playback: true, textSize: "normal" };
let settings = Object.assign({}, DEFAULTS);
try { const stored = JSON.parse(localStorage.getItem("empire-settings") || "{}");
  settings = Object.assign({}, DEFAULTS, stored);
  if (stored.perfVersion !== 3 && [30,45].includes(settings.timeout)) settings.timeout = 60; // cold load needs the window, chat streams
  settings.perfVersion = 3; }
catch (e) { settings = Object.assign({}, DEFAULTS); }
if (localStorage.getItem("empire-settings") == null &&
    window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches) settings.reduced = true;
function applyTextSize() { document.body.classList.toggle("large-text", settings.textSize === "large"); }
function saveSettings() { localStorage.setItem("empire-settings", JSON.stringify(settings)); }

/* ---- sound, generated, starts on a user gesture ---- */
let audio = null, masterBus = null;
function audioBus() {
  if (!audio) audio = new (window.AudioContext || window.webkitAudioContext)();
  if (!masterBus) {                       // gentle compressor: pads plus a
    const comp = audio.createDynamicsCompressor();   // capture sting can
    comp.threshold.value = -18; comp.knee.value = 18; // never clip together
    comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.24;
    masterBus = audio.createGain(); masterBus.gain.value = 0.9;
    masterBus.connect(comp).connect(audio.destination);
  }
  return masterBus;
}
function tone(freq, t0, dur, type, gain) {
  const o = audio.createOscillator(), g = audio.createGain();
  o.type = type || "triangle"; o.frequency.value = freq;
  g.gain.setValueAtTime((gain || 0.16) * settings.volume, audio.currentTime + t0);
  g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + t0 + dur);
  o.connect(g).connect(audioBus());
  o.start(audio.currentTime + t0); o.stop(audio.currentTime + t0 + dur + 0.02);
}
function sfx(name) {
  if (!settings.sound) return;
  try {
    audioBus();
    if (audio.state === "suspended") audio.resume();
    const S = { select: [[520,0,.08]], move: [[330,0,.09],[440,.06,.09]],
      hit: [[130,0,.16,"sawtooth",.2],[90,.03,.18,"square",.12]],
      capture: [[196,0,.2],[262,.1,.2],[392,.2,.34]],
      founded: [[262,0,.16],[330,.1,.16],[523,.2,.3]],
      tech: [[523,0,.14],[659,.09,.14],[784,.18,.26]],
      turn: [[392,0,.12],[392,.12,.1]], chat: [[740,0,.07,"sine",.08]],
      war: [[147,0,.3,"sawtooth",.18],[147,.16,.3,"sawtooth",.18]],
      peace: [[440,0,.16],[554,.12,.24]],
      victory: [[262,0,.2],[330,.14,.2],[392,.28,.2],[523,.42,.5]],
      defeat: [[330,0,.25],[262,.2,.25],[196,.4,.55]],
      error: [[180,0,.14,"square",.1]],
      ruin: [[392,0,.16,"sine",.12],[587,.1,.2,"sine",.12],[784,.22,.34,"sine",.1]],
      camp: [[98,0,.22,"sawtooth",.16],[196,.12,.18],[262,.24,.3]],
      coin: [[988,0,.08,"sine",.1],[1319,.07,.14,"sine",.09]],
      bombard: [[73,0,.28,"sawtooth",.2],[55,.05,.32,"square",.12]],
      step: [[220,0,.06,"triangle",.05]],
      deal: [[392,0,.12],[523,.09,.12],[659,.18,.22,"sine",.12]],
      legend: [[262,0,.2,"sine",.12],[392,.12,.2,"sine",.12],[523,.24,.24,"sine",.12],[784,.38,.4,"sine",.1]],
      rush: [[196,0,.14,"sawtooth",.1],[262,.08,.14],[392,.16,.24]],
      spy: [[311,0,.16,"sine",.1],[370,.14,.16,"sine",.09],[311,.28,.24,"sine",.08]],
      wonder: [[196,0,.3],[262,.14,.3],[330,.28,.3],[523,.44,.55]],
      rail: [[147,0,.08,"square",.07],[147,.12,.08,"square",.07],[220,.24,.14]] };
    (S[name] || S.select).forEach(a => tone(a[0], a[1], a[2], a[3], a[4]));
  } catch (e) { /* silence is a fine failure mode */ }
}

/* ---- music: original generated ambient, era by era ----
   Slow pads and a sparse pluck from a pentatonic set. Founding is low
   and open, Forge adds a fifth and a pulse, Signal adds high relay
   notes. Very low gain, its own volume, starts only on a gesture, and
   silence is one checkbox. No samples, no files, nobody else's tune. */
let musicTimer = null, musicStep = 0, musicGain = null;
function ensureAudio() {
  audioBus();
  if (audio.state === "suspended") audio.resume();
  return audio;
}
function musicNote(freq, dur, gain, type, delay) {
  const t = audio.currentTime + (delay || 0);
  const o = audio.createOscillator(), g = audio.createGain(), f = audio.createBiquadFilter();
  o.type = type || "sine"; o.frequency.value = freq;
  f.type = "lowpass"; f.frequency.value = type === "sawtooth" ? 620 : 1500;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + Math.min(0.9, dur / 3));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(f).connect(g).connect(musicGain); o.start(t); o.stop(t + dur + 0.05);
}
/* The score as data first, so tests can check the graph and the levels
   without ears. One step is 2.6 seconds. Founding: open fifths and a
   sparse pluck. Forge: lower root, a filtered pulse and a rare anvil
   ping. Signal: brighter root and a slow relay arpeggio. War drops
   the melody, tightens the chords to minor and puts a low pulse under
   every step. Deterministic: the same step always plans the same notes,
   phrases breathe instead of looping a jingle. */
function musicPlan(step, era, tension) {
  const roots = [110, 98, 130.81], root = roots[era] * (tension ? 0.944 : 1);
  const prog = tension
    ? [[1, 1.189, 1.498], [1, 1.189, 1.498], [0.891, 1.059, 1.335], [1, 1.189, 1.782]]
    : [[1, 1.5, 2.378], [0.891, 1.335, 2], [1.059, 1.587, 2.245], [1, 1.335, 2]];
  const ch = prog[Math.floor(step / 2) % prog.length], notes = [];
  const add = (role, freq, dur, gain, type, delay) =>
    notes.push({ role, freq: Math.round(freq * 100) / 100, dur, gain, type, delay: delay || 0 });
  if (step % 2 === 0) ch.forEach((m, i) => add("pad", root * m, 7.8, 0.042 - i * 0.008, "triangle"));
  add("bass", root / 2 * ch[0], tension ? 1.6 : 3.4, tension ? 0.055 : 0.04, "sine");
  // melody phrase: rests built in, chord tones mostly, one colour note
  const phrase = [0, -1, 2, 1, -1, 3, 2, -1, 1, -1, 4, 3, 2, -1, 1, 0];
  const scale = tension ? [2, 2.378, 2.997, 3.564, 4.756] : [2, 2.245, 2.669, 2.997, 3.564];
  const m = phrase[step % phrase.length];
  if (m >= 0 && !(tension && step % 2)) add("melody", root * ch[0] * scale[m] / 1.0,
    era === 2 ? 1.6 : 2.4, 0.026, era === 2 ? "sine" : "triangle", 0.35);
  if (era === 1 && step % 2 === 1) add("pulse", root * ch[0], 0.5, 0.016, "sawtooth", 0.1);
  if (era === 1 && step % 8 === 6) add("anvil", root * 8.9, 0.5, 0.008, "sine", 0.9);
  if (era === 2) [0, 1, 2].forEach(k => { if ((step + k) % 3 !== 2)
    add("relay", root * ch[k] * 4, 0.9, 0.009, "sine", 0.5 + k * 0.55); });
  if (tension && step % 4 === 2) add("pulse", root / 2, 0.7, 0.03, "sawtooth", 1.3);
  return notes;
}
function musicTension() { return !!(st && st.wars && st.wars[0] && [1, 2, 3].some(i => st.wars[0][i])); }
function musicTick() {
  if (!settings.music || !audio || document.hidden) return;
  const era = st ? E.civEra(st, 0) : 0;
  musicPlan(musicStep, era, musicTension())
    .forEach(n => musicNote(n.freq, n.dur, n.gain, n.type, n.delay));
  musicStep++;
}
function startMusic() {
  try {
    if (!settings.music) return stopMusic();
    ensureAudio();
    if (!musicGain) { musicGain = audio.createGain(); musicGain.connect(audioBus()); }
    musicGain.gain.value = settings.musicVolume == null ? 0.35 : settings.musicVolume;
    if (!musicTimer) { musicTick(); musicTimer = setInterval(musicTick, 2600); }
  } catch (e) { /* no audio device, game still runs */ }
}
function stopMusic() { if (musicTimer) clearInterval(musicTimer); musicTimer = null; }
function musicState() { return { on: !!settings.music, playing: !!musicTimer, step: musicStep,
  era: st ? E.civEra(st, 0) : 0, tension: musicTension(), volume: settings.musicVolume }; }
document.addEventListener("pointerdown", () => startMusic(), { once: true });
document.addEventListener("keydown", () => startMusic(), { once: true });

/* ---- leader portraits, drawn in code. Bauhaus shapes, flat color. ---- */
function portrait(id, size, mood) {
  const c = E.CIVDEF[id].color, s = size || 76;
  // Bauhaus posters, not faces with clip art on them: a ground shape per
  // empire, shoulders, one insignia. Readable at 48 pixels, worth looking
  // at on the home screen.
  const faces = {
    0: `<rect width="100" height="100" fill="#0e7c86"/><circle cx="50" cy="46" r="34" fill="#f2ead8"/>
      <circle cx="50" cy="46" r="23" fill="#16130e"/><circle cx="50" cy="46" r="9" fill="#d99a00"/>
      <path d="M50 80 L50 100 M28 100 L50 80 L72 100" stroke="#16130e" stroke-width="5" fill="none"/>
      <path d="M74 26 A30 30 0 0 1 74 66" stroke="#f2ead8" stroke-width="5" fill="none"/>`,
    1: `<rect width="100" height="100" fill="#f2ead8"/><polygon points="50,2 100,100 0,100" fill="${c}"/>
      <polygon points="18,100 30,74 70,74 82,100" fill="#16130e"/>
      <polygon points="42,74 50,86 58,74" fill="#f2ead8"/>
      <rect x="30" y="78" width="10" height="5" fill="#d99a00"/><rect x="60" y="78" width="10" height="5" fill="#d99a00"/>
      <circle cx="50" cy="90" r="4.5" fill="#d99a00"/>
      <polygon points="34,36 66,36 62,68 50,74 38,68" fill="#e8c39a"/>
      <polygon points="31,38 69,38 66,22 34,22" fill="#16130e"/><rect x="34" y="16" width="32" height="7" fill="#c62f1d"/>
      <rect x="28" y="36" width="44" height="6" fill="#16130e"/>
      <circle cx="50" cy="29" r="4.5" fill="#d99a00"/>
      <path d="M38 50 L46 47 M62 50 L54 47" stroke="#16130e" stroke-width="3.5"/>
      <rect x="43" y="62" width="14" height="3.5" fill="#16130e"/>`,
    2: `<rect width="100" height="100" fill="#dce6c8"/><circle cx="50" cy="44" r="40" fill="${c}"/>
      <polygon points="14,100 26,76 74,76 86,100" fill="#226338"/>
      <path d="M50 76 L50 100" stroke="#16130e" stroke-width="4"/>
      <circle cx="50" cy="86" r="5" fill="#d99a00"/>
      <circle cx="50" cy="48" r="25" fill="#f0d3ae"/>
      <path d="M25 48 A25 25 0 0 1 75 48 L75 40 A25 18 0 0 0 25 40 Z" fill="#2b2118"/>
      <path d="M56 6 Q82 10 78 34 Q58 30 56 6" fill="#7fae5a"/>
      <path d="M60 12 Q72 18 75 30" stroke="#226338" stroke-width="3" fill="none"/>
      <circle cx="41" cy="50" r="3.2" fill="#16130e"/><circle cx="59" cy="50" r="3.2" fill="#16130e"/>
      <path d="M42 62 Q50 68 58 62" stroke="#16130e" stroke-width="3" fill="none"/>
      <circle cx="24" cy="70" r="6" fill="#7fae5a"/><circle cx="78" cy="68" r="5" fill="#7fae5a"/>`,
    3: `<rect width="100" height="100" fill="#2b2118"/><rect x="8" y="8" width="84" height="84" fill="none" stroke="#d99a00" stroke-width="3"/>
      <polygon points="12,100 24,78 76,78 88,100" fill="#5a2e22"/>
      <path d="M34 78 Q50 94 66 78" stroke="#d99a00" stroke-width="5" fill="none"/>
      <circle cx="50" cy="90" r="6" fill="#d99a00"/><circle cx="50" cy="90" r="2.5" fill="#16130e"/>
      <rect x="32" y="34" width="36" height="34" fill="#d9a06b"/>
      <polygon points="32,58 68,58 62,80 50,84 38,80" fill="#3a2a1c"/>
      <polygon points="28,36 34,12 44,28 50,8 56,28 66,12 72,36" fill="${c}"/>
      <rect x="28" y="34" width="44" height="6" fill="#16130e"/>
      <circle cx="50" cy="24" r="4.5" fill="#c62f1d"/>
      <circle cx="42" cy="48" r="3.2" fill="#16130e"/><circle cx="58" cy="48" r="3.2" fill="#16130e"/>
      <path d="M36 42 L47 40 M64 42 L53 40" stroke="#16130e" stroke-width="3.5"/>
      <circle cx="18" cy="84" r="6" fill="#d99a00"/><circle cx="82" cy="84" r="6" fill="#d99a00"/>` };
  const m = mood || (st && id > 0 && id < 4 ? (!st.civs[id].alive ? "fallen"
    : st.wars[0][id] ? "war" : st.relations[0][id] >= 25 ? "warm" : st.relations[0][id] <= -25 ? "cold" : "") : "");
  // Mood as shape in the corner, so the portrait itself stays visible.
  const mark = m === "war" ? `<polygon points="0,100 0,72 28,100" fill="#c62f1d"/><path d="M4 92 L16 80 M16 92 L4 80" stroke="#fff" stroke-width="4"/>`
    : m === "warm" ? `<circle cx="13" cy="87" r="12" fill="#2e7d46"/><path d="M6 84 Q13 92 20 84" stroke="#fff" stroke-width="3.5" fill="none"/>`
    : m === "cold" ? `<rect x="2" y="76" width="22" height="22" fill="#1d4e89"/><rect x="6" y="85" width="14" height="4" fill="#fff"/>`
    : m === "fallen" ? `<rect width="100" height="100" fill="rgba(22,19,14,.62)"/><rect y="46" width="100" height="8" fill="#16130e"/>` : "";
  return `<svg width="${s}" height="${s}" viewBox="0 0 100 100" role="img" aria-label="${esc(E.CIVDEF[id].leader)}${m ? ", " + m : ""}">${faces[id] || faces[0]}${mark}</svg>`;
}
/* ---- screens ---- */
function show(name) {
  ["home", "setup", "help", "settings", "game"].forEach(n =>
    $("screen-" + n).classList.toggle("hidden", n !== name));
  if (name === "home") renderHome();
}
function ollamaText() {
  if (ollamaOk && models.length)
    return "Local models found: " + models.length + " installed in Ollama. Assign one per leader in New Game, or play with none." +
      (models.includes("gemma3:4b") ? " Recommended on CPU: gemma3:4b for all three leaders." : "");
  if (ollamaOk)
    return "Ollama is running, but it has no models installed. Fix: open a terminal, run ollama pull gemma3:4b, then press Refresh model list in New Game. The built in governors play the full game either way.";
  return "No local models found. " + (ollamaNote || "Ollama did not answer.") +
    " Fix: open the Ollama app, or run ollama serve in a terminal, then press Refresh model list in New Game. The built in governors play the full game either way.";
}
async function refreshModels() {
  try {
    const r = await fetch("/api/models"); const d = await r.json();
    ollamaOk = !!d.ok; models = d.models || []; modelInfo = d.modelInfo || []; ollamaNote = d.error || "";
  } catch (e) { ollamaOk = false; models = []; modelInfo = []; ollamaNote = "Model check failed. Built in governors it is."; }
  $("home-ollama").textContent = ollamaText();
  $("setup-ollama").textContent = ollamaText();
  renderLeaderCards();
}
function renderHome() {
  $("home-version").textContent = "VERSION " + APP_VERSION + " · FREE OPEN SOURCE · NO CLOUD, NO KEYS";
  $("home-leaders").innerHTML = [1, 2, 3].map(i =>
    `<div class="leader-mini">${portrait(i, 64)}<b>${esc(E.CIVDEF[i].leader)}</b><small>${E.CIVDEF[i].name} · ${esc(E.CIVDEF[i].bonus)}</small></div>`).join("");
  const auto = localStorage.getItem("empire-autosave");
  $("btn-continue").disabled = !auto;
  $("btn-continue").textContent = auto ? "Continue" : "Continue (no save yet)";
  $("home-ollama").textContent = ollamaText();
  checkSaveRecovery();
}
function checkSaveRecovery() {
  const box = $("home-recovery"); if (!box) return;
  box.classList.add("hidden"); box.innerHTML = "";
  const auto = localStorage.getItem("empire-autosave");
  const rotated = [1, 2, 3].map(n => localStorage.getItem("empire-auto-" + n)).find(t => {
    try { return t && E.deserialize(t); } catch (e) { return false; } });
  let autoOk = null;
  try { autoOk = auto ? E.deserialize(auto) : null; } catch (e) { autoOk = null; }
  if (auto && !autoOk) {
    box.classList.remove("hidden");
    box.innerHTML = "<b>The main autosave is damaged.</b> " + (rotated
      ? `A turn start autosave is still good. <button id="btn-recover">Restore it</button>`
      : "No turn start autosave survived either. Load Game may still hold a manual slot.");
    const b = $("btn-recover");
    if (b) b.onclick = () => { storeWrite("empire-autosave", rotated); enterGame(E.deserialize(rotated)); };
    $("btn-continue").disabled = true;
    $("btn-continue").textContent = "Continue (autosave damaged)";
    return;
  }
  if (autoOk && localStorage.getItem("empire-session")) {
    box.classList.remove("hidden");
    box.innerHTML = "<b>Last session did not close cleanly.</b> Your autosave at turn " +
      autoOk.turn + " is intact. Continue picks it up, and Save holds three turn start autosaves behind it.";
  }
}
function fillSelect(id, pairs, value) {
  $(id).innerHTML = pairs.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join("");
  if (value) $(id).value = value;
}
function renderSetup() {
  fillSelect("setup-size", Object.entries(E.SIZES).map(([k, v]) => [k, v.label]), "standard");
  fillSelect("setup-difficulty", Object.entries(E.DIFFICULTY).map(([k, v]) => [k, v.label]), "standard");
  fillSelect("setup-length", [["quick", "Quick, 50 turns"], ["standard", "Standard, 70 turns"], ["long", "Long, 90 turns"]], "standard");
  $("setup-cadence").value = settings.cadence;
  if (!$("setup-seed").value) $("setup-seed").value = String(Math.floor(Math.random() * 900000) + 100000);
  const note = () => { $("difficulty-note").textContent = E.DIFFICULTY[$("setup-difficulty").value].note + "."; };
  $("setup-difficulty").onchange = note; note();
  $("setup-ollama").textContent = ollamaText();
  renderLeaderCards();
}
function rememberedModels() {
  try { return JSON.parse(localStorage.getItem("empire-models") || "{}"); } catch (e) { return {}; }
}
function modelLabel(name) {
  const i = modelInfo.find(m => m.name === name);
  if (!i) return name;
  const bits = [i.size ? (i.size / 1e9).toFixed(1) + " GB" : "", i.params || ""].filter(Boolean);
  return bits.length ? name + " · " + bits.join(" · ") : name;
}
function renderCouncilWarning() {
  const el = $("council-warning"); if (!el) return;
  const chosen = [1, 2, 3].map(i => $("model-" + i) ? $("model-" + i).value : "");
  const w = E.councilWarning(chosen, modelInfo), plan = E.warmupPlan(chosen, modelInfo);
  const rem = rememberedModels();
  const remembered = chosen.some((m,i) => m && rem[i+1] === m);
  const names = chosen.map((m,i) => E.CIVDEF[i+1].leader + ": " + (m || "governor")).join(" · ");
  let text = w.text;
  if (w.level === "heavy") text = "HEAVY SET" + (remembered ? " RESTORED FROM YOUR LAST PICKS" : "") +
    ". " + names + ". " + text +
    (plan.preload.length ? " Only " + plan.preload.join(", ") + " preloads at game start." : "") +
    (plan.skipped.length ? " Left cold: " + plan.skipped.map(x => x.model).join(", ") +
      " (" + plan.skipped[0].reason + "). Each will load when its leader first speaks." : "") +
    (models.includes("gemma3:4b") ? " One click fix is the gemma3:4b button below." : "");
  el.textContent = text;
  el.style.cssText = w.level === "heavy"
    ? "border:3px solid #c62f1d;background:#f3d2c8;color:#16130e;padding:12px;font-weight:700;font-size:14px;line-height:1.5"
    : "border-left:6px solid " + (w.level === "warn" ? "#d99a00" : "#4d7a3a") + ";padding-left:10px";
  const b = $("btn-recommended-models");
  if (b && models.includes("gemma3:4b")) {
    b.textContent = w.level === "heavy" ? "FIX IT: USE GEMMA3:4B FOR ALL THREE" : "Use gemma3:4b for all three leaders (recommended)";
    b.style.cssText = w.level === "heavy" ? "display:block;width:100%;padding:13px;font-weight:900" : "";
  }
}
function renderLeaderCards() {
  const rem = rememberedModels();
  const rec = models.includes("gemma3:4b") ? "gemma3:4b" : "";
  const firstRun = localStorage.getItem("empire-models") == null;
  const recBtn = $("btn-recommended-models");
  if (recBtn) { recBtn.classList.toggle("hidden", !rec);
    recBtn.textContent = "Use gemma3:4b for all three leaders (recommended)";
    recBtn.onclick = () => { [1, 2, 3].forEach(i => { if ($("model-" + i)) $("model-" + i).value = rec; });
      renderCouncilWarning(); }; }
  $("leader-cards").innerHTML = [1, 2, 3].map(i => {
    const opts = ['<option value="">No model (built in governor)</option>']
      .concat(models.map(m => `<option value="${esc(m)}" ${(rem[i] || (firstRun ? rec : "")) === m ? "selected" : ""}>${esc(modelLabel(m))}</option>`)).join("");
    const missing = rem[i] && !models.includes(rem[i])
      ? `<p class="note">Remembered model ${esc(rem[i])} is not installed right now.</p>` : "";
    return `<div class="leader-card"><div>${portrait(i, 76)}</div><div>
      <h4 style="color:${CIV_INK[i]}">${esc(E.CIVDEF[i].leader)} · ${E.CIVDEF[i].name}</h4>
      <p>${esc(E.CIVDEF[i].personality)}.</p><p><b>${esc(E.CIVDEF[i].bonus)}.</b></p>
      <select id="model-${i}" aria-label="Model for ${esc(E.CIVDEF[i].leader)}">${opts}</select>${missing}</div></div>`;
  }).join("");
  [1, 2, 3].forEach(i => { if ($("model-" + i)) $("model-" + i).onchange = renderCouncilWarning; });
  renderCouncilWarning();
}

/* ---- settings ---- */
function renderSettings() {
  const rows = [
    ["sound", "Sound", "Generated effects.", "check"],
    ["volume", "Volume", "Effects volume.", "range"],
    ["music", "Music", "Original generated ambient pads. The era changes the harmony. Starts on your first click.", "check"],
    ["musicVolume", "Music volume", "Kept low by default.", "range"],
    ["playback", "Rival turn playback", "Show explored rival moves and combat one at a time. Skip waiting cuts it short.", "check"],
    ["aiSpeed", "Rival turn speed", "How long each rival turn stays on screen.", ["fast", "normal", "slow"]],
    ["cadence", "Leader chat", "Model councils stagger: Quiet about every 4 turns, Normal about every 2, Chatty every turn. Attacks and direct chat always get an answer at once.", ["quiet", "normal", "chatty"]],
    ["timeout", "Model timeout, seconds", "Seconds a model may stay silent. Chat streams, so a cold model gets this long to load and say a first word; once words flow only 20 silent seconds counts as hung. Two chat timeouts in a row benches that model until you retry it in Relations.", "number"],
    ["grid", "Map grid", "", "check"], ["yields", "Tile yields", "Food and production on explored land.", "check"],
    ["reduced", "Reduced motion", "No move animation or banners.", "check"],
    ["confirm", "Warn before ending turn", "Idle units, idle cities, no research, disorder, negative gold, waiting offers.", "check"],
    ["textSize", "Text size", "Large bumps chat, panels, notes and buttons.", ["normal", "large"]],
    ["popups", "Turn popups", "Important stops you for techs, deals, disorder, war and wonders, with the choice attached. Full adds growth, production and wonder races. Feed turns everything into notifications.", ["important", "full", "feed"]] ];
  const keysHtml = `<div class="setting"><div><b>Keyboard</b><small>Enter or Space end turn · N next unit · F fortify · S skip unit · T tree · A advisors · Y city · B trade · G graphs · I Archive · V victory · C capital · H help · Esc close · U undo · M music · arrow keys move the map cursor, Shift and arrows pan · + and - zoom, 0 fit map · Esc during a rival turn skips waiting</small></div></div>`;
  $("settings-list").innerHTML = keysHtml + rows.map(([k, label, note, kind]) => {
    let ctl;
    if (kind === "check") ctl = `<input type="checkbox" data-set="${k}" ${settings[k] ? "checked" : ""}>`;
    else if (kind === "range") ctl = `<input type="range" min="0" max="1" step="0.05" data-set="${k}" value="${settings[k]}">`;
    else if (kind === "number") ctl = `<input type="number" min="5" max="180" data-set="${k}" value="${settings[k]}" style="width:90px">`;
    else ctl = `<select data-set="${k}">${kind.map(v => `<option ${settings[k] === v ? "selected" : ""}>${v}</option>`).join("")}</select>`;
    return `<div class="setting"><div><b>${label}</b>${note ? `<small>${note}</small>` : ""}</div>${ctl}</div>`;
  }).join("") + `<div class="setting"><div><b>Reset</b></div><button id="btn-settings-reset">Defaults</button></div>`;
  $("settings-list").querySelectorAll("[data-set]").forEach(el => el.onchange = () => {
    const k = el.dataset.set;
    settings[k] = el.type === "checkbox" ? el.checked
      : (el.type === "range" || el.type === "number") ? Number(el.value) : el.value;
    if (k === "timeout") settings.timeout = Math.max(5, Math.min(180, settings.timeout || 30));
    if (k === "cadence" && st) st.cadence = settings.cadence;
    if (k === "music" || k === "musicVolume") { settings.music ? startMusic() : stopMusic();
      if (musicGain) musicGain.gain.value = settings.musicVolume; }
    if (k === "textSize") applyTextSize();
    if (k === "grid" || k === "yields") staticLayer = null;
    saveSettings(); sfx("select"); if (st) drawMap();
  });
  $("btn-settings-reset").onclick = () => { settings = Object.assign({}, DEFAULTS); saveSettings();
    applyTextSize(); stopMusic(); startMusic(); renderSettings(); if (st) drawMap(); };
}

/* ---- modal ---- */
let modalReturn = null;
function modal(title, html) {
  modalReturn = document.activeElement;
  $("modal-title").textContent = title; $("modal-body").innerHTML = html;
  $("modal").classList.remove("hidden");
  const first = $("modal-body").querySelector("button, select, input") || $("btn-modal-close");
  if (first) first.focus();
}
function closeModal() { $("modal").classList.add("hidden");
  if (modalReturn && modalReturn.focus && document.contains(modalReturn)) modalReturn.focus();
  modalReturn = null; }
function confirmModal(title, text, yesLabel, onYes) {
  modal(title, `<p>${text}</p><div class="page-actions">
    <button id="m-no">Not yet</button><button id="m-yes" class="go">${esc(yesLabel)}</button></div>`);
  $("m-no").onclick = closeModal;
  $("m-yes").onclick = () => { closeModal(); onYes(); };
}
function notify(text) {
  const d = document.createElement("div"); d.textContent = text;
  $("notif").appendChild(d);
  while ($("notif").children.length > 4) $("notif").firstChild.remove();
  setTimeout(() => d.remove(), 5200);
}

/* ---- map ---- */
const TCOL = { water: "#274b63", plains: "#a9b458", forest: "#4d7a3a", hills: "#b09a63", desert: "#e0c078" };
function tileHash(x, y) { let h = (x * 374761393 + y * 668265263) >>> 0; h = (h ^ (h >> 13)) >>> 0; return (h % 1000) / 1000; }
function fitCamera() {
  const w = $("map-wrap").clientWidth || 800, h = $("map-wrap").clientHeight || 520;
  cam.t = Math.max(16, Math.floor(Math.min(w / st.w, h / st.h)));
  cam.ox = Math.round((w - cam.t * st.w) / 2); cam.oy = Math.round((h - cam.t * st.h) / 2);
}
function centreOn(x, y) {
  cam.ox = Math.round($("map-wrap").clientWidth / 2 - (x + 0.5) * cam.t);
  cam.oy = Math.round($("map-wrap").clientHeight / 2 - (y + 0.5) * cam.t);
  drawMap();
}
function drawUnitIcon(g, type, cx, cy, s, ink) {
  g.strokeStyle = ink; g.fillStyle = ink; g.lineWidth = Math.max(1.6, s * 0.09); g.lineCap = "round";
  const L = (a, b, c, d) => { g.beginPath(); g.moveTo(cx + a * s, cy + b * s); g.lineTo(cx + c * s, cy + d * s); g.stroke(); };
  if (type === "settler") {           // house with a flag
    g.beginPath(); g.moveTo(cx - .34*s, cy); g.lineTo(cx, cy - .34*s); g.lineTo(cx + .34*s, cy); g.closePath(); g.fill();
    g.fillRect(cx - .24*s, cy, .48*s, .32*s); L(0, -.34, 0, -.58);
    g.beginPath(); g.moveTo(cx, cy - .58*s); g.lineTo(cx + .3*s, cy - .5*s); g.lineTo(cx, cy - .42*s); g.fill();
  } else if (type === "warrior") {    // one diagonal sword
    L(-.3, .34, .3, -.34); L(-.36, .12, -.12, .38); g.beginPath(); g.arc(cx - .36*s, cy + .4*s, .08*s, 0, 7); g.fill();
  } else if (type === "archer") {     // bow and arrow
    g.beginPath(); g.arc(cx - .08*s, cy, .38*s, -1.2, 1.2); g.stroke();
    L(-.2, -.35, -.2, .35); L(-.34, 0, .4, 0);
    g.beginPath(); g.moveTo(cx + .44*s, cy); g.lineTo(cx + .26*s, cy - .1*s); g.lineTo(cx + .26*s, cy + .1*s); g.fill();
  } else if (type === "spearman") {   // tall spear and round shield
    L(.18, .42, .18, -.3);
    g.beginPath(); g.moveTo(cx + .18*s, cy - .52*s); g.lineTo(cx + .07*s, cy - .28*s); g.lineTo(cx + .29*s, cy - .28*s); g.fill();
    g.beginPath(); g.arc(cx - .18*s, cy + .08*s, .24*s, 0, 7); g.stroke();
    g.beginPath(); g.arc(cx - .18*s, cy + .08*s, .07*s, 0, 7); g.fill();
  } else if (type === "horseman") {   // horse silhouette
    g.beginPath();
    g.moveTo(cx - .42*s, cy + .05*s); g.lineTo(cx - .3*s, cy - .12*s); g.lineTo(cx + .08*s, cy - .14*s);
    g.lineTo(cx + .26*s, cy - .42*s); g.lineTo(cx + .44*s, cy - .36*s); g.lineTo(cx + .3*s, cy - .18*s);
    g.lineTo(cx + .34*s, cy + .08*s); g.lineTo(cx + .2*s, cy + .1*s); g.lineTo(cx + .16*s, cy + .42*s);
    g.lineTo(cx + .05*s, cy + .42*s); g.lineTo(cx, cy + .12*s); g.lineTo(cx - .2*s, cy + .12*s);
    g.lineTo(cx - .24*s, cy + .42*s); g.lineTo(cx - .36*s, cy + .42*s); g.closePath(); g.fill();
  } else if (type === "worker") {     // pick and shovel cross
    L(-.34, .4, .3, -.24); g.beginPath(); g.arc(cx + .18*s, cy - .3*s, .3*s, -0.4, 2.2); g.stroke();
    L(.34, .4, -.05, .02); g.beginPath(); g.arc(cx - .16*s, cy - .06*s, .13*s, 0, 7); g.fill();
  } else if (type === "scout") {      // far seeing eye
    g.beginPath(); g.moveTo(cx - .42*s, cy); g.quadraticCurveTo(cx, cy - .42*s, cx + .42*s, cy);
    g.quadraticCurveTo(cx, cy + .42*s, cx - .42*s, cy); g.stroke();
    g.beginPath(); g.arc(cx, cy, .13*s, 0, 7); g.fill();
  } else if (type === "catapult" || type === "cannon") {  // wheels and a barrel or arm
    g.beginPath(); g.arc(cx - .24*s, cy + .3*s, .15*s, 0, 7); g.stroke();
    g.beginPath(); g.arc(cx + .24*s, cy + .3*s, .15*s, 0, 7); g.stroke();
    if (type === "cannon") { g.lineWidth = Math.max(3, s * .18); L(-.34, .12, .42, -.2); }
    else { L(-.3, .22, .3, .22); L(-.28, .22, .3, -.4);
      g.beginPath(); g.arc(cx + .38*s, cy - .44*s, .11*s, 0, 7); g.fill(); }
  } else if (type === "galley" || type === "ship") {      // hull, mast, sail
    g.beginPath(); g.moveTo(cx - .44*s, cy + .12*s); g.lineTo(cx + .44*s, cy + .12*s);
    g.lineTo(cx + .28*s, cy + .4*s); g.lineTo(cx - .28*s, cy + .4*s); g.closePath(); g.fill();
    L(0, .12, 0, -.5);
    g.beginPath(); g.moveTo(cx, cy - .5*s); g.lineTo(cx + (type === "ship" ? .4 : .3)*s, cy - .08*s);
    g.lineTo(cx, cy - .08*s); g.fill();
    if (type === "ship") { g.beginPath(); g.moveTo(cx, cy - .44*s); g.lineTo(cx - .3*s, cy - .1*s); g.lineTo(cx, cy - .1*s); g.fill(); }
  } else if (type === "knight") {     // horse plus oath banner
    drawUnitIcon(g, "horseman", cx, cy + .06*s, s * .92, ink);
    g.strokeStyle = ink; L(-.1, -.12, -.1, -.56);
    g.fillStyle = ink; g.beginPath(); g.moveTo(cx - .1*s, cy - .56*s);
    g.lineTo(cx + .24*s, cy - .48*s); g.lineTo(cx - .1*s, cy - .4*s); g.fill();
  } else if (type === "pikeman" || type === "guard") {    // pike wall or furnace guard
    [-.28, 0, .28].forEach(o => { L(o, .42, o, -.26);
      g.beginPath(); g.moveTo(cx + o*s, cy - .5*s); g.lineTo(cx + (o-.08)*s, cy - .24*s);
      g.lineTo(cx + (o+.08)*s, cy - .24*s); g.fill(); });
    if (type === "guard") g.fillRect(cx - .38*s, cy + .12*s, .76*s, .16*s);
  } else if (type === "raider" || type === "raiderRider") { // torn banner, cross
    if (type === "raiderRider") drawUnitIcon(g, "horseman", cx, cy + .1*s, s * .9, ink);
    L(-.34, -.5, .34, .18); L(.34, -.5, -.34, .18);
    g.beginPath(); g.moveTo(cx, cy - .58*s); g.lineTo(cx + .34*s, cy - .46*s);
    g.lineTo(cx + .18*s, cy - .38*s); g.lineTo(cx, cy - .3*s); g.fill();
  } else {                            // swordsman: big shield, sword behind
    L(.3, .36, .44, -.4);
    g.beginPath(); g.moveTo(cx - .3*s, cy - .38*s); g.lineTo(cx + .22*s, cy - .38*s);
    g.lineTo(cx + .22*s, cy + .08*s); g.quadraticCurveTo(cx + .2*s, cy + .38*s, cx - .04*s, cy + .46*s);
    g.quadraticCurveTo(cx - .28*s, cy + .38*s, cx - .3*s, cy + .08*s); g.closePath(); g.fill();
    g.strokeStyle = "#f2ead8"; L(-.04, -.3, -.04, .34);
  }
}
function clampCamera() {
  const w = $("map-wrap").clientWidth, h = $("map-wrap").clientHeight;
  const mx = cam.t * st.w, my = cam.t * st.h;
  cam.ox = mx <= w ? Math.round((w - mx) / 2) : Math.max(w - mx - 30, Math.min(30, cam.ox));
  cam.oy = my <= h ? Math.round((h - my) / 2) : Math.max(h - my - 30, Math.min(30, cam.oy));
}
/* ---- terrain sprites, iteration 13 ----
   Richer flat shape terrain, drawn once per tile size, type, variant
   and coast shape, then blitted. That is the whole performance trick:
   a late large map pays for sprites, not thousands of paths a frame.
   Water, smoke, flags and signal pulses stay live on top, small and
   cheap, and reduced motion turns every one of them off. */
const TSHADES = { water: ["#22465e", "#264c64", "#204257", "#2a5269"],
  plains: ["#aeb85c", "#a6b157", "#b5bd63", "#9fae56"],
  forest: ["#527d3c", "#4d7839", "#578240", "#487236"],
  hills: ["#b29d68", "#ac9663", "#b8a36f", "#a6915e"],
  desert: ["#e2c37e", "#ddbd75", "#e6c887", "#d8b76f"] };
const CIV_INK = ["#0a5c64", "#a82315", "#226338", "#7c5600", "#2b2118"]; // civ color, dark enough to read as text
const spriteCache = new Map();
function terrainSprite(type, variant, T, coast, nearLand) {
  const key = [type, variant, T, coast, nearLand ? 1 : 0].join("|");
  if (spriteCache.has(key)) return spriteCache.get(key);
  if (spriteCache.size > 900) spriteCache.clear();
  const cv = document.createElement("canvas"); cv.width = T; cv.height = T;
  const g = cv.getContext("2d"), v = variant;
  const P = (pts, fill) => { g.fillStyle = fill; g.beginPath();
    pts.forEach(([a, b], i) => i ? g.lineTo(a * T, b * T) : g.moveTo(a * T, b * T));
    g.closePath(); g.fill(); };
  const arc = (a, b, r, fill) => { g.fillStyle = fill; g.beginPath(); g.arc(a * T, b * T, r * T, 0, 7); g.fill(); };
  g.fillStyle = type === "water" && nearLand ? "#2f6176" : TSHADES[type][v];
  g.fillRect(0, 0, T, T);
  if (type === "plains") {
    P([[0, .72 + v * .05], [.42, .6], [.7, .78], [1, .66], [1, 1], [0, 1]], "rgba(122,138,62,.45)");
    P([[0, 0], [.55, 0], [.38, .2], [0, .3]], "rgba(206,214,140,.35)");
    g.strokeStyle = "rgba(84,102,42,.8)"; g.lineWidth = Math.max(1.2, T * .03); g.lineCap = "round";
    [[.18, .38], [.66, .24], [.44, .86], [.84, .58]].forEach(([a, b], k) => {
      if ((k + v) % 4 === 3) return;
      [-.05, 0, .05].forEach(o => { g.beginPath(); g.moveTo(a * T, b * T);
        g.lineTo((a + o) * T, (b - .13) * T); g.stroke(); }); });
    if (v === 1) [[.28, .62], [.76, .4], [.56, .14]].forEach(([a, b]) => arc(a, b, .035, "#faf5e9"));
    if (v === 3) [[.22, .2], [.8, .82]].forEach(([a, b]) => arc(a, b, .04, "#d99a00"));
  } else if (type === "forest") {
    P([[0, .8], [.5, .68], [1, .82], [1, 1], [0, 1]], "rgba(36,72,42,.55)");
    const pine = (a, b, s, col) => { g.fillStyle = "rgba(22,19,14,.22)";
      g.beginPath(); g.ellipse(a * T + s * T * .12, b * T, s * T * .34, s * T * .1, 0, 0, 7); g.fill();
      g.fillStyle = "#4a3520"; g.fillRect(a * T - T * .018, (b - s * .18) * T, T * .036, s * T * .18);
      P([[a, b - s], [a + s * .3, b - s * .42], [a + s * .16, b - s * .42], [a + s * .38, b - s * .1],
         [a - s * .38, b - s * .1], [a - s * .16, b - s * .42], [a - s * .3, b - s * .42]], col); };
    const round = (a, b, s, col) => { g.fillStyle = "#4a3520";
      g.fillRect(a * T - T * .02, (b - s * .3) * T, T * .04, s * T * .3);
      arc(a, b - s * .62, s * .42, col); arc(a - s * .3, b - s * .42, s * .3, col);
      arc(a + s * .3, b - s * .46, s * .28, "rgba(250,245,233,.14)"); };
    const spots = [[.2, .48, .42], [.55, .36, .34], [.84, .5, .4], [.36, .88, .48], [.74, .92, .44], [.08, .92, .34]];
    spots.forEach(([a, b, s], k) => { const col = ["#2e5630", "#24482a", "#3d6b34", "#315e2c"][(k + v) % 4];
      (k + v) % 3 === 2 ? round(a, b, s, col) : pine(a, b, s, col); });
  } else if (type === "hills") {
    P([[0, .86], [.4, .76], [1, .88], [1, 1], [0, 1]], "rgba(125,106,66,.35)");
    const peak = (a, b, s, snow) => { P([[a, b - s], [a + s * .52, b], [a - s * .52, b]], "#7a6a52");
      P([[a, b - s], [a + s * .52, b], [a, b]], "#8f7a58");
      g.strokeStyle = "rgba(22,19,14,.35)"; g.lineWidth = Math.max(1, T * .02);
      g.beginPath(); g.moveTo(a * T, (b - s) * T); g.lineTo((a - s * .12) * T, (b - s * .35) * T); g.stroke();
      if (snow) P([[a, b - s], [a + s * .18, b - s * .66], [a + s * .06, b - s * .72],
        [a - s * .04, b - s * .62], [a - s * .18, b - s * .66]], "#faf5e9"); };
    if (v === 0) { peak(.3, .86, .5, false); peak(.7, .9, .66, true); }
    else if (v === 1) { peak(.52, .9, .72, true); peak(.14, .88, .36, false); }
    else if (v === 2) { peak(.28, .88, .42, false); peak(.62, .84, .48, false); peak(.9, .9, .34, false); }
    else { peak(.68, .9, .6, true); peak(.24, .84, .38, false); }
  } else if (type === "desert") {
    P([[0, .68], [.36, .52], [.72, .66], [1, .56], [1, 1], [0, 1]], "rgba(196,163,86,.6)");
    g.strokeStyle = "rgba(140,110,55,.9)"; g.lineWidth = Math.max(1.4, T * .035); g.lineCap = "round";
    [[.34, .74, .3], [.74, .42, .22], [.16, .3, .16]].forEach(([a, b, r], k) => {
      if ((k + v) % 4 === 3) return;
      g.beginPath(); g.arc(a * T, b * T, r * T, Math.PI * 1.12, Math.PI * 1.88); g.stroke(); });
    g.fillStyle = "#8c6e37";
    [[.2, .86], [.62, .2], [.86, .78]].forEach(([a, b]) => g.fillRect(a * T, b * T, T * .07, T * .045));
    if (v === 0) { g.strokeStyle = "#5c6e3a"; g.lineWidth = Math.max(1.4, T * .04);
      g.beginPath(); g.moveTo(.82 * T, .34 * T); g.lineTo(.82 * T, .16 * T);
      g.moveTo(.82 * T, .24 * T); g.lineTo(.74 * T, .18 * T);
      g.moveTo(.82 * T, .2 * T); g.lineTo(.9 * T, .13 * T); g.stroke(); }
  } else if (type === "water") {
    if (v === 2) P([[0, .82], [.5, .74], [1, .84], [1, 1], [0, 1]], "rgba(13,34,50,.18)");
    g.strokeStyle = "rgba(242,234,216,.22)"; g.lineWidth = Math.max(1.2, T * .03); g.lineCap = "round";
    if (v % 2 === 0) { g.beginPath(); g.arc((.3 + v * .12) * T, .58 * T, .15 * T, Math.PI * 1.08, Math.PI * 1.92); g.stroke(); }
  }
  // paper grain, same on every variant so the map reads as one print
  g.fillStyle = "rgba(22,19,14,.09)";
  for (let k = 0; k < 4; k++) g.fillRect(((v * 37 + k * 29) % 92) / 100 * T, ((v * 53 + k * 31) % 92) / 100 * T, 2, 2);
  if (type !== "water" && coast) {           // sand only where water actually is
    g.fillStyle = "#e8d5a0";
    if (coast & 1) g.fillRect(0, 0, T, T * .1);
    if (coast & 2) g.fillRect(0, T * .9, T, T * .1);
    if (coast & 4) g.fillRect(0, 0, T * .1, T);
    if (coast & 8) g.fillRect(T * .9, 0, T * .1, T);
    g.fillStyle = "rgba(250,245,233,.85)";
    if (coast & 1) g.fillRect(0, 0, T, Math.max(2, T * .04));
    if (coast & 2) g.fillRect(0, T - Math.max(2, T * .04), T, Math.max(2, T * .04));
    if (coast & 4) g.fillRect(0, 0, Math.max(2, T * .04), T);
    if (coast & 8) g.fillRect(T - Math.max(2, T * .04), 0, Math.max(2, T * .04), T);
  }
  spriteCache.set(key, cv); return cv;
}
function fogSprite(variant, T) {
  const key = "fog|" + variant + "|" + T;
  if (spriteCache.has(key)) return spriteCache.get(key);
  const cv = document.createElement("canvas"); cv.width = T; cv.height = T;
  const g = cv.getContext("2d");
  g.fillStyle = variant % 2 ? "#3c4552" : "#404a58"; g.fillRect(0, 0, T, T);
  g.strokeStyle = "rgba(201,192,168,.10)"; g.lineWidth = 1.2;
  if (variant === 0) { g.beginPath(); g.arc(.5 * T, .5 * T, .26 * T, 0, 7); g.stroke(); }
  if (variant === 1) { g.beginPath(); g.moveTo(.15 * T, .8 * T); g.lineTo(.5 * T, .3 * T); g.lineTo(.85 * T, .8 * T); g.stroke(); }
  if (variant === 2) { g.beginPath(); g.arc(.5 * T, .62 * T, .22 * T, Math.PI, 0); g.stroke(); }
  g.fillStyle = "rgba(201,192,168,.18)";
  g.beginPath(); g.arc((.2 + variant * .2) * T, .22 * T, Math.max(1.4, T * .03), 0, 7); g.fill();
  spriteCache.set(key, cv); return cv;
}
let staticLayer = null;
function mapSignature(vis) {
  let h = 2166136261;
  const mix = n => { h ^= n; h = Math.imul(h, 16777619); };
  mix(st.w); mix(st.h);
  for (let i = 0; i < st.map.length; i++) { const t = st.map[i];
    mix(t.t.charCodeAt(0) * 31 + (t.road ? 2 : 0) + (t.rail ? 4 : 0) + (t.river ? 8 : 0) +
      (t.imp === "farm" ? 16 : t.imp ? 32 : 0) + (st.explored[i] ? 64 : 0) + (vis.has(i) ? 128 : 0) +
      (t.res ? t.res.charCodeAt(0) * 257 : 0)); }
  st.cities.forEach(c => { mix(c.x * 131 + c.y * 17 + c.civ * 7); mix(c.culture || 0); });
  return (h >>> 0).toString(36);
}
function drawMap() {
  if (!st) return;
  clampCamera();
  const cv = $("map"), wrap = $("map-wrap");
  if (cv.width !== wrap.clientWidth || cv.height !== wrap.clientHeight) {
    cv.width = wrap.clientWidth; cv.height = wrap.clientHeight;
  }
  const g = cv.getContext("2d"), T = cam.t, vis = E.visibleSet(st);
  const clock = settings.reduced ? 0 : performance.now();
  const cityMap = new Map(st.cities.map(c => [c.y * st.w + c.x, c]));
  // Only what the viewport can show, plus one tile for borders and labels.
  const x0 = Math.max(0, Math.floor(-cam.ox / T) - 1), x1 = Math.min(st.w - 1, Math.ceil((cv.width - cam.ox) / T));
  const y0 = Math.max(0, Math.floor(-cam.oy / T) - 1), y1 = Math.min(st.h - 1, Math.ceil((cv.height - cam.oy) / T));
  g.fillStyle = "#182f40"; g.fillRect(0, 0, cv.width, cv.height);
  const px = x => cam.ox + x * T, py = y => cam.oy + y * T;
  const tileAt = (x, y) => x < 0 || y < 0 || x >= st.w || y >= st.h ? null : st.map[y * st.w + x];
  /* Static layer: terrain, improvements, roads, rail, rivers,
     resources, fog dim and borders, cached whole. The signature covers
     everything that can change it, so a move or a new road rebuilds it
     once and ambient frames are one blit plus the living things. */
  const sig = mapSignature(vis) + "|" + T + "|" + (settings.grid ? 1 : 0) + (settings.yields ? 1 : 0);
  if (!staticLayer || staticLayer.sig !== sig) {
    const layer = document.createElement("canvas");
    layer.width = st.w * T; layer.height = st.h * T;
    const g = layer.getContext("2d");
    const px = x => x * T, py = y => y * T;
    const owners = new Map();
    for (let y = 0; y < st.h; y++) for (let x = 0; x < st.w; x++) owners.set(y * st.w + x, E.ownerAt(st, x, y));
  for (let y = 0; y < st.h; y++) for (let x = 0; x < st.w; x++) {
    const i = y * st.w + x, t = st.map[i], r = tileHash(x, y);
    const variant = Math.floor(r * 4) % 4;
    if (!st.explored[i]) { g.drawImage(fogSprite(variant, T), px(x), py(y)); continue; }
    let coast = 0, nearLand = false;
    [[0, -1, 1], [0, 1, 2], [-1, 0, 4], [1, 0, 8]].forEach(([dx, dy, bit]) => {
      const n = tileAt(x + dx, y + dy);
      if (!n || n.t === "water") coast |= bit; else nearLand = true; });
    g.drawImage(terrainSprite(t.t, variant, T, t.t === "water" ? 0 : coast, nearLand), px(x), py(y));
    if (t.t !== "water" && t.imp === "farm") {
      g.fillStyle = "rgba(214,178,84,.82)"; g.fillRect(px(x) + T * .07, py(y) + T * .12, T * .86, T * .76);
      g.strokeStyle = "#7a6a1e"; g.lineWidth = Math.max(1.4, T * .035);
      [.26, .42, .58, .74].forEach(o => { g.beginPath(); g.moveTo(px(x) + .09 * T, py(y) + o * T);
        g.lineTo(px(x) + .91 * T, py(y) + o * T); g.stroke(); });
      g.strokeStyle = "rgba(22,19,14,.55)"; g.lineWidth = 1.4;
      g.strokeRect(px(x) + T * .07, py(y) + T * .12, T * .86, T * .76);
    }
    if (t.t !== "water" && t.imp === "mine") {
      g.fillStyle = "#4a4234"; g.beginPath(); g.moveTo(px(x) + .5 * T, py(y) + .4 * T);
      g.lineTo(px(x) + .78 * T, py(y) + .86 * T); g.lineTo(px(x) + .22 * T, py(y) + .86 * T); g.fill();
      g.fillStyle = "#16130e"; g.fillRect(px(x) + .43 * T, py(y) + .62 * T, .14 * T, .24 * T);
      g.strokeStyle = "#2b2118"; g.lineWidth = Math.max(2, T * .05); g.lineCap = "round";
      g.beginPath(); g.moveTo(px(x) + .36 * T, py(y) + .62 * T); g.lineTo(px(x) + .5 * T, py(y) + .16 * T);
      g.lineTo(px(x) + .64 * T, py(y) + .62 * T); g.moveTo(px(x) + .5 * T, py(y) + .16 * T);
      g.lineTo(px(x) + .5 * T, py(y) + .34 * T); g.stroke();
      g.fillStyle = "#d99a00"; g.beginPath(); g.arc(px(x) + .5 * T, py(y) + .38 * T, Math.max(2.4, T * .05), 0, 7); g.fill();
    }
    // Roads are a cased dirt line. Rail gets ties and a steel core, so
    // the two never read as the same thing at any zoom.
    if (t.road || cityMap.has(i)) {
      let joined = false;
      [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dx, dy]) => {
        const n = tileAt(x + dx, y + dy);
        if (!n || (!n.road && !cityMap.has((y + dy) * st.w + x + dx))) return;
        joined = true;
        const rail = t.rail && (n.rail || cityMap.has((y + dy) * st.w + x + dx));
        const ax = px(x) + T / 2, ay = py(y) + T / 2, bx = ax + dx * T / 2, by = ay + dy * T / 2;
        g.lineCap = "round";
        g.strokeStyle = rail ? "#c9c0a8" : "rgba(232,213,160,.9)";
        g.lineWidth = Math.max(3, T * (rail ? .19 : .125));
        g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke();
        if (rail) { g.strokeStyle = "#4a3520"; g.lineWidth = Math.max(1.6, T * .045);
          for (let k = 0; k <= 3; k++) { const f = k / 3, cx2 = ax + (bx - ax) * f, cy2 = ay + (by - ay) * f;
            g.beginPath(); g.moveTo(cx2 - dy * T * .1, cy2 - dx * T * .1);
            g.lineTo(cx2 + dy * T * .1, cy2 + dx * T * .1); g.stroke(); }
          g.strokeStyle = "#22252b"; g.lineWidth = Math.max(2, T * .06);
          [-.045, .045].forEach(o => { g.beginPath();
            g.moveTo(ax + dy * T * o, ay + dx * T * o); g.lineTo(bx + dy * T * o, by + dx * T * o); g.stroke(); });
        } else { g.strokeStyle = "#7d6238"; g.lineWidth = Math.max(2, T * .07);
          g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke();
          g.strokeStyle = "rgba(250,245,233,.55)"; g.lineWidth = 1.2; g.setLineDash([4, 6]);
          g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke(); g.setLineDash([]); }
      });
      if (!joined && t.road) { g.fillStyle = "#7d6238";
        g.beginPath(); g.arc(px(x) + T / 2, py(y) + T / 2, T * .1, 0, 7); g.fill(); }
    }
    if (t.river) {
      const nb = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => {
        const n = tileAt(x + dx, y + dy); return n && (n.river || n.t === "water"); });
      const course = (col, w) => { g.strokeStyle = col; g.lineWidth = w; g.lineCap = "round";
        if (nb.length) nb.forEach(([dx, dy]) => { g.beginPath();
          g.moveTo(px(x) + T / 2, py(y) + T / 2);
          g.quadraticCurveTo(px(x) + T / 2 + dx * T * .28 + dy * T * .1, py(y) + T / 2 + dy * T * .28 + dx * T * .1,
            px(x) + T / 2 + dx * T / 2, py(y) + T / 2 + dy * T / 2); g.stroke(); });
        else { g.beginPath(); g.moveTo(px(x) + .15 * T, py(y) + .75 * T);
          g.quadraticCurveTo(px(x) + .5 * T, py(y) + .2 * T, px(x) + .85 * T, py(y) + .7 * T); g.stroke(); } };
      course("rgba(160,205,215,.85)", Math.max(4, T * .17));
      course("#2e6b9e", Math.max(2.6, T * .11));
    }
    if (t.res && T >= 17) {
      // Shape carries the kind, letter carries the name, color helps.
      // Strategic is a diamond, luxury a circle, wheat a square.
      const cx = px(x) + T * .8, cy = py(y) + T * .2, s = Math.max(7, T * .17);
      const RCOL = { wheat: "#8a6500", iron: "#3c3c3c", horses: "#6e4a22", coal: "#16130e",
        gold: "#8a6500", gems: "#0a5c64", spice: "#a82315", silk: "#653068" };
      g.fillStyle = "#faf5e9"; g.strokeStyle = "#16130e"; g.lineWidth = 1.8; g.beginPath();
      const kind = E.RESOURCES[t.res].kind;
      if (kind === "strategic") { g.moveTo(cx, cy - s); g.lineTo(cx + s, cy); g.lineTo(cx, cy + s); g.lineTo(cx - s, cy); g.closePath(); }
      else if (kind === "luxury") g.arc(cx, cy, s * .92, 0, 7);
      else g.rect(cx - s * .85, cy - s * .85, s * 1.7, s * 1.7);
      g.fill(); g.stroke();
      g.fillStyle = RCOL[t.res] || "#16130e"; g.textAlign = "center";
      g.font = "900 " + Math.max(8, T * .19) + "px Helvetica,Arial";
      g.fillText(RES_MARK[t.res] || "?", cx, cy + T * .065); g.textAlign = "left";
    }
    if (settings.grid) { g.strokeStyle = "rgba(22,19,14,.14)"; g.lineWidth = 1; g.strokeRect(px(x) + .5, py(y) + .5, T - 1, T - 1); }
    if (settings.yields && t.t !== "water" && T >= 26) {
      const yv = E.tileYield(st, x, y);
      g.font = "900 " + Math.max(9, T * .24) + "px Helvetica,Arial";
      const label = yv.f + "/" + yv.p, w = g.measureText(label).width + 6;
      g.fillStyle = "rgba(250,245,233,.88)"; g.fillRect(px(x) + 2, py(y) + T - Math.max(14, T * .3), w, Math.max(12, T * .28));
      g.fillStyle = "#16130e"; g.fillText(label, px(x) + 5, py(y) + T - 4);
    }
    if (!vis.has(i)) { g.fillStyle = "rgba(24,35,52,.38)"; g.fillRect(px(x), py(y), T, T); }
  }
  // borders: ink casing under the civ color, readable on every terrain
  for (let y = 0; y < st.h; y++) for (let x = 0; x < st.w; x++) {
    if (!st.explored[y * st.w + x]) continue;
    const o = owners.get(y * st.w + x); if (o == null) continue;
    [[0, -1, 0, 0, 1, 0], [0, 1, 0, 1, 1, 1], [-1, 0, 0, 0, 0, 1], [1, 0, 1, 0, 1, 1]].forEach(([dx, dy, a, b, c, d]) => {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= st.w || ny >= st.h || owners.get(ny * st.w + nx) !== o) {
        [["rgba(22,19,14,.8)", 5], [E.CIVDEF[o].color, 3]].forEach(([col, w]) => {
          g.strokeStyle = col; g.lineWidth = w; g.beginPath();
          g.moveTo(px(x) + a * T, py(y) + b * T); g.lineTo(px(x) + c * T, py(y) + d * T); g.stroke(); });
      }
    });
  }
    staticLayer = { sig, layer };
  }
  g.drawImage(staticLayer.layer, cam.ox, cam.oy);
  if (clock && T >= 20) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const t = st.map[y * st.w + x]; if (t.t !== "water" || !st.explored[y * st.w + x]) continue;
    const r = tileHash(x, y); if (r >= 0.4) continue;
    const ph = Math.sin(clock / 1400 + r * 17) * T * .07;
    g.strokeStyle = "rgba(250,245,233,.5)"; g.lineWidth = Math.max(1.4, T * .035); g.lineCap = "round";
    g.beginPath(); g.arc(px(x) + (.35 + r * .4) * T + ph, py(y) + .42 * T, T * .14, Math.PI * 1.1, Math.PI * 1.9); g.stroke();
  }
  const su = sel && sel.kind === "unit" ? st.units.find(u => u.id === sel.id) : null;
  if (su && su.civ === 0 && !busy) {
    reachCache.forEach(r => { g.fillStyle = "rgba(250,245,233,.22)"; g.fillRect(px(r.x) + 3, py(r.y) + 3, T - 6, T - 6);
      g.strokeStyle = "#16130e"; g.lineWidth = 4.5; g.strokeRect(px(r.x) + 3, py(r.y) + 3, T - 6, T - 6);
      g.strokeStyle = "#faf5e9"; g.lineWidth = 2.4; g.strokeRect(px(r.x) + 3, py(r.y) + 3, T - 6, T - 6);
      g.fillStyle = "#16130e"; g.beginPath(); g.arc(px(r.x) + T / 2, py(r.y) + T / 2, 3.5, 0, 7); g.fill(); });
    E.attackTargets(st, su).forEach(t => { g.strokeStyle = "#16130e"; g.lineWidth = 6;
      g.strokeRect(px(t.x) + 2, py(t.y) + 2, T - 4, T - 4);
      g.strokeStyle = "#c62f1d"; g.lineWidth = 3.6; g.strokeRect(px(t.x) + 2, py(t.y) + 2, T - 4, T - 4);
      g.beginPath(); g.moveTo(px(t.x) + 6, py(t.y) + 6); g.lineTo(px(t.x) + 16, py(t.y) + 16);
      g.moveTo(px(t.x) + 16, py(t.y) + 6); g.lineTo(px(t.x) + 6, py(t.y) + 16); g.stroke(); });
    g.setLineDash([6, 5]);
    E.bombardTargets(st, su).forEach(t => { g.strokeStyle = "#e06a00"; g.lineWidth = 3.5;
      g.strokeRect(px(t.x) + 5, py(t.y) + 5, T - 10, T - 10); });
    g.setLineDash([]);
  }
  (st.ruins || []).forEach(r2 => { if (!st.explored[r2.y * st.w + r2.x] || r2.x < x0 || r2.x > x1 || r2.y < y0 || r2.y > y1) return;
    const cx = px(r2.x) + T / 2, base = py(r2.y) + T * .88;
    g.fillStyle = "rgba(22,19,14,.25)"; g.beginPath(); g.ellipse(cx, base, T * .42, T * .09, 0, 0, 7); g.fill();
    g.fillStyle = "#e3d8bc"; g.strokeStyle = "#16130e"; g.lineWidth = 1.6;
    [-.3, -.1, .12, .3].forEach((o, k) => { const h = T * (k === 1 ? .6 : k === 2 ? .42 : .3);
      g.fillRect(cx + o * T - T * .06, base - h, T * .12, h); g.strokeRect(cx + o * T - T * .06, base - h, T * .12, h);
      g.fillRect(cx + o * T - T * .085, base - h - T * .05, T * .17, T * .05); });
    g.save(); g.translate(cx - T * .12, base - T * .7); g.rotate(-0.1);
    g.fillStyle = "#16130e"; g.fillRect(-T * .3, -T * .045, T * .58, T * .09); g.restore();
    const glow = clock ? 0.5 + Math.sin(clock / 600 + r2.x) * 0.5 : 0.7;
    g.globalAlpha = 0.45 + glow * 0.55; g.fillStyle = "#d99a00";
    g.beginPath(); g.arc(cx + T * .3, py(r2.y) + T * .18, Math.max(4, T * .1), 0, 7); g.fill();
    g.strokeStyle = "#16130e"; g.stroke(); g.globalAlpha = 1;
  });
  (st.camps || []).forEach(c => { if (!st.explored[c.y * st.w + c.x] || c.x < x0 || c.x > x1 || c.y < y0 || c.y > y1) return;
    const cx = px(c.x) + T / 2, base = py(c.y) + T * .88;
    g.fillStyle = "rgba(43,33,24,.35)"; g.beginPath(); g.ellipse(cx, base, T * .46, T * .11, 0, 0, 7); g.fill();
    g.fillStyle = "#2b2118"; g.beginPath(); g.moveTo(cx, py(c.y) + T * .14);
    g.lineTo(cx + T * .42, base - T * .06); g.lineTo(cx - T * .42, base - T * .06); g.fill();
    g.fillStyle = "#453322"; g.beginPath(); g.moveTo(cx, py(c.y) + T * .14);
    g.lineTo(cx + T * .42, base - T * .06); g.lineTo(cx, base - T * .06); g.fill();
    g.fillStyle = "#16130e"; g.beginPath(); g.moveTo(cx, base - T * .34);
    g.lineTo(cx + T * .12, base - T * .06); g.lineTo(cx - T * .12, base - T * .06); g.fill();
    g.strokeStyle = "#16130e"; g.lineWidth = Math.max(2, T * .05); g.lineCap = "round";
    for (let k = -3; k <= 3; k++) { g.beginPath(); g.moveTo(cx + k * T * .14, base + T * .02);
      g.lineTo(cx + k * T * .14, base - T * .24 - (Math.abs(k) % 2) * T * .05); g.stroke(); }
    const wave = clock ? Math.sin(clock / 380 + c.x * 2) * T * .04 : 0;
    g.fillStyle = "#c62f1d"; g.beginPath(); g.moveTo(cx, py(c.y) + T * .14);
    g.lineTo(cx + T * .36, py(c.y) + T * .22 + wave); g.lineTo(cx + T * .2, py(c.y) + T * .27 + wave);
    g.lineTo(cx, py(c.y) + T * .32); g.fill();
    if (clock && T >= 28) { g.fillStyle = "rgba(224,106,0,.9)";   // camp fire
      g.beginPath(); g.arc(cx - T * .3, base - T * .08, T * (.05 + Math.sin(clock / 160 + c.y) * .012), 0, 7); g.fill(); }
    g.fillStyle = "#16130e"; g.fillRect(cx - T * .34, base + 2, T * .68, 5);
    g.fillStyle = "#c62f1d"; g.fillRect(cx - T * .34, base + 2, T * .68 * c.hp / c.maxHp, 5);
    if (T >= 36) { g.font = "900 10px Helvetica,Arial"; g.textAlign = "center";
      const w = g.measureText(c.name.toUpperCase()).width + 8;
      g.fillStyle = "#2b2118"; g.fillRect(cx - w / 2, py(c.y) + T + 5, w, 14);
      g.fillStyle = "#f2ead8"; g.fillText(c.name.toUpperCase(), cx, py(c.y) + T + 16); g.textAlign = "left"; }
  });
  if (playbackGhost) { const a = playbackGhost;
    g.strokeStyle = "#16130e"; g.lineWidth = 7; g.setLineDash([7, 5]);
    g.beginPath(); g.moveTo(px(a.from.x) + T / 2, py(a.from.y) + T / 2);
    g.lineTo(px(a.to.x) + T / 2, py(a.to.y) + T / 2); g.stroke();
    g.strokeStyle = a.color; g.lineWidth = 4;
    g.beginPath(); g.moveTo(px(a.from.x) + T / 2, py(a.from.y) + T / 2);
    g.lineTo(px(a.to.x) + T / 2, py(a.to.y) + T / 2); g.stroke(); g.setLineDash([]);
    g.strokeRect(px(a.to.x) + 2, py(a.to.y) + 2, T - 4, T - 4);
    g.globalAlpha = .5; g.fillStyle = "#faf5e9"; g.beginPath();
    g.arc(px(a.from.x) + T / 2, py(a.from.y) + T / 2, T * .34, 0, 7); g.fill(); g.globalAlpha = 1;
    if (a.type) drawUnitIcon(g, a.type, px(a.from.x) + T / 2, py(a.from.y) + T / 2, T * .55, a.color);
  }
  /* Cities by era. Founding is timber and pitched roofs, Forge is brick,
     chimneys and smoke, Signal is flat towers, lit windows and a mast
     that pulses. Same plinth and label in every age, so a city is always
     a city and the age is read off the skyline. */
  st.cities.forEach(c => {
    if (!st.explored[c.y * st.w + c.x] || c.x < x0 || c.x > x1 || c.y < y0 || c.y > y1) return;
    const col = E.CIVDEF[c.civ].color, cx = px(c.x) + T / 2, base = py(c.y) + T * .9;
    const era = E.civEra(st, c.civ);
    g.fillStyle = "rgba(22,19,14,.28)"; g.beginPath(); g.ellipse(cx + T * .04, base + T * .03, T * .46, T * .11, 0, 0, 7); g.fill();
    g.fillStyle = era === 2 ? "#d8d2c2" : era === 1 ? "#c9b18c" : "#dcc9a0";
    g.strokeStyle = "#16130e"; g.lineWidth = 1.6;
    g.beginPath(); g.ellipse(cx, base, T * .46, T * .13, 0, 0, 7); g.fill(); g.stroke();
    g.strokeStyle = col; g.lineWidth = Math.max(2.4, T * .06);
    g.beginPath(); g.ellipse(cx, base, T * .42, T * .11, 0, 0, 7); g.stroke();
    const n = Math.min(4, 2 + Math.floor(c.pop / 3));
    const wall = era === 2 ? "#f0eadc" : era === 1 ? "#e8d9bd" : "#f2e3c2";
    for (let k = 0; k < n; k++) {
      const bw = T * .26, seed = (k * 37 + c.id * 13) % 30;
      const bh = T * (0.32 + seed / 110 + c.pop * 0.022 + era * 0.06 + (k === Math.floor(n / 2) ? 0.12 : 0));
      const bx = cx + (k - (n - 1) / 2) * T * .245 - bw / 2;
      g.fillStyle = wall; g.fillRect(bx, base - bh, bw, bh);
      g.fillStyle = "rgba(22,19,14,.16)"; g.fillRect(bx + bw * .68, base - bh, bw * .32, bh);
      g.strokeStyle = "#16130e"; g.lineWidth = 1.5; g.strokeRect(bx, base - bh, bw, bh);
      if (era === 2) { g.fillStyle = "#16130e"; g.fillRect(bx - 1.5, base - bh - T * .045, bw + 3, T * .05); }
      else { g.fillStyle = era === 1 && k % 2 ? "#5a4632" : col; g.beginPath();
        g.moveTo(bx - 3, base - bh); g.lineTo(bx + bw / 2, base - bh - T * .17);
        g.lineTo(bx + bw + 2.5, base - bh); g.closePath(); g.fill();
        g.strokeStyle = "rgba(22,19,14,.6)"; g.lineWidth = 1.2; g.stroke(); }
      g.fillStyle = era === 2 ? "#d99a00" : "#16130e";
      for (let w2 = 0; w2 < Math.min(3, Math.floor(bh / (T * .17))); w2++)
        if ((k * 3 + w2 + c.id) % 4 !== 3)
          g.fillRect(bx + bw * .34, base - bh + T * .07 + w2 * T * .16, Math.max(2.6, T * .055), Math.max(3, T * .075));
    }
    g.fillStyle = "#2b2118"; g.fillRect(cx - T * .045, base - T * .17, T * .09, T * .17);
    if (c.buildings.includes("walls")) { g.strokeStyle = "#16130e"; g.lineWidth = 3;
      g.strokeRect(px(c.x) + 3, py(c.y) + 3, T - 6, T - 6);
      g.fillStyle = "#16130e";
      [[3, 3], [T - 9, 3], [3, T - 9], [T - 9, T - 9]].forEach(([a, b]) => g.fillRect(px(c.x) + a, py(c.y) + b, 6, 6)); }
    if (era >= 1 && c.buildings.length >= 2) {          // chimney and smoke
      g.fillStyle = "#6e4a3a"; g.fillRect(cx + T * .34, base - T * .74, T * .1, T * .74);
      g.fillStyle = "#16130e"; g.fillRect(cx + T * .32, base - T * .78, T * .14, T * .05);
      for (let k = 0; k < 3; k++) {
        const f = clock ? ((clock / 2400 + k / 3 + c.id * .17) % 1) : k / 3;
        g.globalAlpha = 0.55 * (1 - f); g.fillStyle = "#faf5e9"; g.beginPath();
        g.arc(cx + T * .39 + f * T * .16, base - T * .84 - f * T * .22, T * (.05 + f * .07), 0, 7); g.fill(); }
      g.globalAlpha = 1;
    }
    if (era >= 2) {                                     // relay mast, pulsing
      g.strokeStyle = "#16130e"; g.lineWidth = 2.4; g.lineCap = "round";
      g.beginPath(); g.moveTo(cx - T * .4, base); g.lineTo(cx - T * .36, py(c.y) + T * .06);
      g.moveTo(cx - T * .44, base - T * .3); g.lineTo(cx - T * .28, base - T * .3);
      g.moveTo(cx - T * .43, base - T * .58); g.lineTo(cx - T * .29, base - T * .58); g.stroke();
      const f = clock ? (clock / 1800 + c.id * .23) % 1 : 0.4;
      g.globalAlpha = 1 - f; g.strokeStyle = col; g.lineWidth = 2.4;
      g.beginPath(); g.arc(cx - T * .36, py(c.y) + T * .08, T * (.08 + f * .2), -1.2, 1.2); g.stroke();
      g.globalAlpha = 1; g.fillStyle = "#c62f1d"; g.beginPath();
      g.arc(cx - T * .36, py(c.y) + T * .06, Math.max(2.6, T * .05), 0, 7); g.fill();
    }
    if (c.capital) {                                    // banner, not a lone triangle
      g.strokeStyle = "#16130e"; g.lineWidth = 2.2;
      g.beginPath(); g.moveTo(cx, base - T * .5); g.lineTo(cx, py(c.y) + T * .02); g.stroke();
      const wave = clock ? Math.sin(clock / 420 + c.civ * 2) * T * .035 : 0;
      g.fillStyle = col; g.beginPath(); g.moveTo(cx, py(c.y) + T * .02);
      g.lineTo(cx + T * .3, py(c.y) + T * .08 + wave); g.lineTo(cx + T * .3, py(c.y) + T * .18 + wave);
      g.lineTo(cx, py(c.y) + T * .2); g.closePath(); g.fill();
      g.strokeStyle = "#16130e"; g.lineWidth = 1.2; g.stroke();
      g.fillStyle = "#d99a00"; g.font = "900 " + Math.max(10, T * .22) + "px Helvetica,Arial";
      g.textAlign = "center"; g.fillText("★", cx, py(c.y) + T * .02); g.textAlign = "left";
    }
    c.buildings.filter(b => E.BUILDINGS[b].wonder || E.BUILDINGS[b].project).forEach((b, k) => {
      const wx = cx - T * .42 + k * T * .18;
      g.fillStyle = "#d99a00"; g.strokeStyle = "#16130e"; g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(wx, py(c.y) + T * .1); g.lineTo(wx + T * .08, base - T * .24);
      g.lineTo(wx - T * .08, base - T * .24); g.closePath(); g.fill(); g.stroke();
      g.beginPath(); g.arc(wx, py(c.y) + T * .08, Math.max(3, T * .06), 0, 7); g.fill(); g.stroke();
    });
  });
  // units. A garrison steps to the corner so the city stays visible.
  const now = performance.now();
  st.units.forEach(u => {
    if (u.civ !== 0 && !vis.has(u.y * st.w + u.x)) return;
    if (u.x < x0 - 1 || u.x > x1 + 1 || u.y < y0 - 1 || u.y > y1 + 1) return;
    let dx = u.x, dy = u.y;
    if (moveAnim && moveAnim.id === u.id) {
      const p = Math.min(1, (now - moveAnim.t0) / moveAnim.dur);
      const e = 1 - Math.pow(1 - p, 2);
      dx = moveAnim.from.x + (u.x - moveAnim.from.x) * e;
      dy = moveAnim.from.y + (u.y - moveAnim.from.y) * e;
      if (p >= 1) moveAnim = null;
    }
    const inCity = cityMap.has(u.y * st.w + u.x) && dx === u.x;
    const scale = inCity ? 0.72 : 1;
    const bob = clock && sel && sel.kind === "unit" && sel.id === u.id ? Math.sin(clock / 260) * T * .035 : 0;
    const cx = px(dx) + T / 2 + (inCity ? T * .27 : 0);
    const cy = py(dy) + T / 2 + (inCity ? T * .2 : 0) + bob, col = E.CIVDEF[u.civ].color;
    const R = T * .4 * scale;
    g.globalAlpha = u.civ === 0 && u.moves === 0 ? 0.66 : 1;
    g.fillStyle = "rgba(22,19,14,.32)"; g.beginPath();
    g.ellipse(cx + T * .03, cy + R * .92, R * .82, R * .24, 0, 0, 7); g.fill();
    g.fillStyle = "#faf5e9"; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.fill();
    g.strokeStyle = "#16130e"; g.lineWidth = Math.max(4, T * .13 * scale); g.stroke();
    g.strokeStyle = col; g.lineWidth = Math.max(3, T * .09 * scale); g.stroke();
    g.fillStyle = col; const sx = cx + R * .78, sy = cy - R * .78, ss = T * .11 * scale;
    g.strokeStyle = "#16130e"; g.lineWidth = 1.4;
    if (E.CIVDEF[u.civ].shape === "triangle") { g.beginPath(); g.moveTo(sx, sy - ss); g.lineTo(sx + ss, sy + ss); g.lineTo(sx - ss, sy + ss); g.closePath(); g.fill(); g.stroke(); }
    else if (E.CIVDEF[u.civ].shape === "square") { g.fillRect(sx - ss, sy - ss, ss * 2, ss * 2); g.strokeRect(sx - ss, sy - ss, ss * 2, ss * 2); }
    else if (E.CIVDEF[u.civ].shape === "leaf") { g.beginPath(); g.ellipse(sx, sy, ss * .7, ss * 1.2, .7, 0, 7); g.fill(); g.stroke(); }
    else if (E.CIVDEF[u.civ].shape === "cross") { g.strokeStyle = col; g.lineWidth = 3.4;
      g.beginPath(); g.moveTo(sx - ss, sy - ss); g.lineTo(sx + ss, sy + ss);
      g.moveTo(sx + ss, sy - ss); g.lineTo(sx - ss, sy + ss); g.stroke(); }
    else { g.beginPath(); g.arc(sx, sy, ss, 0, 7); g.fill(); g.stroke(); }
    drawUnitIcon(g, u.type, cx, cy, T * .62 * scale, "#16130e");
    const f = u.hp / u.maxHp;
    g.fillStyle = "#16130e"; g.fillRect(cx - R * .85, cy + R * .9, R * 1.7, 5.5);
    g.fillStyle = f > .55 ? "#2e7d46" : f > .3 ? "#d99a00" : "#c62f1d";
    g.fillRect(cx - R * .85 + 1, cy + R * .9 + 1, (R * 1.7 - 2) * f, 3.5);
    if (u.fortified) { g.fillStyle = "#16130e"; g.fillRect(cx - R * 1.05, cy - R * 1.05, 8, 8);
      g.fillStyle = "#faf5e9"; g.fillRect(cx - R * 1.05 + 2, cy - R * 1.05 + 2, 4, 4); }
    for (let k = 0; k < (u.level || 0); k++) { g.fillStyle = "#d99a00";
      g.strokeStyle = "#16130e"; g.lineWidth = 1;
      g.beginPath(); g.arc(cx - R * .72 + k * T * .17, cy - R * .95, Math.max(3, T * .07), 0, 7); g.fill(); g.stroke(); }
    if (u.job || u.automate) { g.fillStyle = u.job ? "#b65300" : "#0a5c64";
      const s2 = Math.max(11, T * .24);
      g.fillRect(cx + R * .55, cy + R * .5, s2, s2);
      g.strokeStyle = "#16130e"; g.lineWidth = 1.4; g.strokeRect(cx + R * .55, cy + R * .5, s2, s2);
      g.fillStyle = "#fff"; g.font = "900 " + Math.max(9, T * .17) + "px Helvetica,Arial";
      g.textAlign = "center"; g.fillText(u.job ? String(u.job.turns) : "A", cx + R * .55 + s2 / 2, cy + R * .5 + s2 * .78);
      g.textAlign = "left"; }
    g.globalAlpha = 1;
  });
  /* City labels last, so nothing buries them. Ink on gold, white on the
     rest, a population pill when the map is too far out for names, and
     a collision nudge so two close labels stack instead of smearing. */
  const placed = [];
  st.cities.forEach(c => {
    if (!st.explored[c.y * st.w + c.x] || c.x < x0 || c.x > x1 || c.y < y0 || c.y > y1) return;
    const col = E.CIVDEF[c.civ].color, cx = px(c.x) + T / 2;
    const ink = c.civ === 3 ? "#16130e" : "#ffffff";
    if (T < 20) {
      g.font = "900 10px Helvetica,Arial"; g.textAlign = "center";
      g.fillStyle = col; g.strokeStyle = "#16130e"; g.lineWidth = 1.6;
      g.beginPath(); g.arc(cx, py(c.y) + T + 2, 8.5, 0, 7); g.fill(); g.stroke();
      g.fillStyle = ink; g.fillText(String(c.pop), cx, py(c.y) + T + 5.5); g.textAlign = "left";
      return;
    }
    const fs = Math.max(10, Math.min(15, T * .3));
    g.font = "900 " + fs + "px Helvetica,Arial";
    const label = c.name + " " + c.pop, w = g.measureText(label).width + 10, hh = fs + 5;
    let ly = py(c.y) + T - 1;
    for (let tries = 0; tries < 3; tries++) {
      if (!placed.some(p => Math.abs(p.x - cx) < (p.w + w) / 2 && Math.abs(p.y - ly) < hh)) break;
      ly += hh + 2;
    }
    placed.push({ x: cx, y: ly, w });
    g.textAlign = "center";
    g.fillStyle = col; g.fillRect(cx - w / 2, ly, w, hh);
    g.strokeStyle = "#16130e"; g.lineWidth = 1.6; g.strokeRect(cx - w / 2, ly, w, hh);
    g.fillStyle = ink; g.fillText(label, cx, ly + fs + 1);
    const stars = c.buildings.filter(b => E.BUILDINGS[b].wonder || E.BUILDINGS[b].project).length;
    if (stars) { g.font = "900 11px Helvetica,Arial"; g.fillStyle = "#d99a00";
      g.strokeStyle = "#16130e"; g.lineWidth = 2.4;
      const s3 = "★".repeat(Math.min(3, stars));
      g.strokeText(s3, cx + w / 2 + 4 + g.measureText(s3).width / 2, ly + fs);
      g.fillText(s3, cx + w / 2 + 4 + g.measureText(s3).width / 2, ly + fs); }
    if (c.civ === 0 && T >= 42) {
      const yv = E.cityYields(st, c);
      const sub = yv.disorder ? "DISORDER"
        : (c.queue ? E.itemDef(c.queue).name + " " +
            Math.max(1, Math.ceil((E.itemCost(st, c.queue) - c.prodBank) / Math.max(1, yv.prod))) + "t"
            : "idle") + " · food " + (yv.foodNet >= 0 ? "+" : "") + yv.foodNet;
      g.font = "700 10.5px Helvetica,Arial";
      const w2 = g.measureText(sub).width + 9;
      g.fillStyle = yv.disorder ? "#c62f1d" : "#16130e";
      g.fillRect(cx - w2 / 2, ly + hh, w2, 15);
      g.fillStyle = "#f2ead8"; g.fillText(sub, cx, ly + hh + 11);
    }
    g.textAlign = "left";
  });
  if (sel && sel.x != null) {
    const pulse = clock ? 1.5 + Math.sin(clock / 300) * 1.2 : 1.5;
    g.strokeStyle = "#16130e"; g.lineWidth = 5.5;
    g.strokeRect(px(sel.x) + pulse, py(sel.y) + pulse, T - pulse * 2, T - pulse * 2);
    g.strokeStyle = "#faf5e9"; g.lineWidth = 3;
    g.strokeRect(px(sel.x) + pulse, py(sel.y) + pulse, T - pulse * 2, T - pulse * 2);
  }
  flashes = flashes.filter(f => now - f.t0 < 1300);
  flashes.forEach(f => {
    const p = (now - f.t0) / 1300, cx = px(f.x) + T / 2, cy = py(f.y) + T / 2;
    g.globalAlpha = 1 - p;
    if (p < 0.45) {                       // impact starburst, then the number
      g.strokeStyle = f.color; g.lineWidth = 3.4; g.lineCap = "round";
      for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4 + 0.4;
        g.beginPath(); g.moveTo(cx + Math.cos(a) * T * .14, cy + Math.sin(a) * T * .14);
        g.lineTo(cx + Math.cos(a) * T * (.3 + p * .5), cy + Math.sin(a) * T * (.3 + p * .5)); g.stroke(); }
    }
    g.strokeStyle = f.color; g.lineWidth = 4;
    g.strokeRect(px(f.x) + 2, py(f.y) + 2, T - 4, T - 4);
    if (f.text) { g.font = "900 " + Math.max(15, T * .5) + "px Helvetica,Arial"; g.textAlign = "center";
      g.strokeStyle = "#16130e"; g.lineWidth = 4;
      g.strokeText(f.text, cx, py(f.y) - p * 24);
      g.fillStyle = f.color === "#c62f1d" ? "#ff6a55" : f.color;
      g.fillText(f.text, cx, py(f.y) - p * 24); g.textAlign = "left"; }
    g.globalAlpha = 1;
  });
  if ((flashes.length || moveAnim) && !settings.reduced) requestAnimationFrame(drawMap);
  drawMinimap(vis);
}
function drawMinimap(vis) {
  const cv = $("minimap"), g = cv.getContext("2d");
  const sx = cv.width / st.w, sy = cv.height / st.h;
  g.fillStyle = "#3a4350"; g.fillRect(0, 0, cv.width, cv.height);
  for (let y = 0; y < st.h; y++) for (let x = 0; x < st.w; x++) {
    if (!st.explored[y*st.w+x]) continue;
    g.fillStyle = TCOL[st.map[y*st.w+x].t]; g.fillRect(x*sx, y*sy, sx+.5, sy+.5);
    if (!vis.has(y*st.w+x)) { g.fillStyle = "rgba(24,35,52,.4)"; g.fillRect(x*sx, y*sy, sx+.5, sy+.5); }
  }
  (st.camps || []).forEach(c => { if (!st.explored[c.y*st.w+c.x]) return;
    g.strokeStyle = "#c62f1d"; g.lineWidth = 1.6;
    g.beginPath(); g.moveTo(c.x*sx, c.y*sy); g.lineTo(c.x*sx+sx, c.y*sy+sy);
    g.moveTo(c.x*sx+sx, c.y*sy); g.lineTo(c.x*sx, c.y*sy+sy); g.stroke(); });
  st.units.forEach(u => { if (u.civ !== 0 && !vis.has(u.y*st.w+u.x)) return;
    g.fillStyle = "#faf5e9"; g.fillRect(u.x*sx+sx/2-1.5, u.y*sy+sy/2-1.5, 3, 3); });
  st.cities.forEach(c => { if (!st.explored[c.y*st.w+c.x]) return;
    g.fillStyle = E.CIVDEF[c.civ].color; g.strokeStyle = "#16130e"; g.lineWidth = 1.4;
    const s2 = c.capital ? 8 : 6;
    g.fillRect(c.x*sx+sx/2-s2/2, c.y*sy+sy/2-s2/2, s2, s2);
    g.strokeRect(c.x*sx+sx/2-s2/2, c.y*sy+sy/2-s2/2, s2, s2); });
  g.strokeStyle = "#16130e"; g.lineWidth = 3.5;
  g.strokeRect(-cam.ox/cam.t*sx, -cam.oy/cam.t*sy,
    $("map-wrap").clientWidth/cam.t*sx, $("map-wrap").clientHeight/cam.t*sy);
  g.strokeStyle = "#faf5e9"; g.lineWidth = 1.8;
  g.strokeRect(-cam.ox/cam.t*sx, -cam.oy/cam.t*sy,
    $("map-wrap").clientWidth/cam.t*sx, $("map-wrap").clientHeight/cam.t*sy);
}
function flash(x, y, text, color) {
  if (settings.reduced || x == null) return;
  flashes.push({ x, y, text: text || "", color: color || "#c62f1d", t0: performance.now() });
  requestAnimationFrame(drawMap);
}

/* ---- panels ---- */
/* ---- scripted first game guide, driven by real state ----
   One step at a time, each checked against the actual game, each with a
   button that takes you to the thing. Skip a step or the whole guide.
   It never blocks a turn and it lives in the save. */
function guideFlags() { st.tutorial.flags = st.tutorial.flags || {};
  st.tutorial.skippedSteps = st.tutorial.skippedSteps || []; return st.tutorial.flags; }
function markGuide(k) { if (st) { guideFlags()[k] = true; } }
function guideSteps() {
  const f = guideFlags(), mine = E.civCities(st, 0), units = E.civUnits(st, 0);
  return [
   { id: "move", title: "Move a unit", done: !!st.tutorial.moved,
     text: "Click your Warrior, then a framed tile. Framed means legal, priced by real path length. Old Relay ruins pay whoever walks in first.",
     go: () => { const u = units.find(u => u.type === "warrior") || units[0];
       if (u) { sel = { kind: "unit", id: u.id, x: u.x, y: u.y }; refreshReach(); centreOn(u.x, u.y); renderSelection(); } } },
   { id: "build", title: "Give your capital a job", done: !!st.tutorial.built || mine.some(c => c.queue),
     text: "A city building nothing is a turn burned. A Worker or a second Warrior both pay. Raiders hunt lone civilians, so escort what matters.",
     go: () => mine[0] && openCity(mine[0].id) },
   { id: "tree", title: "Pick research in the tree", done: !!f.tree || !!st.civs[0].research || st.civs[0].techs.length > 0,
     text: "T opens the tree. Click a distant tech and the whole path queues, era gates included. Agriculture and Mining are never wrong first.",
     go: () => openTree() },
   { id: "chat", title: "Talk to a leader", done: !!st.tutorial.chatted,
     text: "Say a name in world chat. Threats, peace talk and insults are remembered state, and they answer at their council, before they move.",
     go: () => $("chat-input").focus() },
   { id: "end", title: "End the turn", done: !!st.tutorial.ended,
     text: "Enter ends it. Rivals speak first, then their orders land, and explored moves play back on the map. Skip waiting cuts playback.",
     go: () => tryEndTurn() },
   { id: "found", title: "Found a second city", done: mine.length >= 2,
     text: "Your Settler needs 4 tiles from every city. River, wheat, a luxury and a defensible tile beat a pretty view. Keep a Warrior near it.",
     go: () => { const u = units.find(u => u.type === "settler");
       if (u) { sel = { kind: "unit", id: u.id, x: u.x, y: u.y }; refreshReach(); centreOn(u.x, u.y); renderSelection(); }
       else notify("No Settler right now. Queue one in a city of population 2 or more."); } },
   { id: "worker", title: "Put a Worker to work", done: !!f.worker ||
       units.some(u => u.job || u.automate),
     text: "Roads halve movement and pay commerce. Farms feed, mines build. Automate is fine while you learn the rest.",
     go: () => { const u = units.find(u => u.type === "worker");
       if (u) { sel = { kind: "unit", id: u.id, x: u.x, y: u.y }; refreshReach(); centreOn(u.x, u.y); renderSelection(); }
       else if (mine[0]) openCity(mine[0].id); } },
   { id: "sliders", title: "Feel the sliders", done: !!f.sliders,
     text: "One commerce stream, split science, luxury and tax. Advisors, domestic tab. Watch the live preview before you commit.",
     go: () => openAdvisors("domestic") },
   { id: "trade", title: "Open the bargaining table", done: !!f.trade || (st.deals || []).length > 0,
     text: "B. Gold, techs, resources, maps, passage, peace, alliances, all priced in the open. A broken deal costs 20 turns of trust.",
     go: () => openTrade() },
   { id: "win", title: "Pick an ending", done: !!f.victory,
     text: "V shows every empire against all six endings. That screen is where endgame wars come from. Guide done after this. Good luck.",
     go: () => openAdvisors("victory") } ];
}
function renderGuide() {
  const ob = $("objectives"), t = st.tutorial;
  if (t.dismissed) { renderHint(); return; }
  const steps = guideSteps();
  const i = steps.findIndex(x => !x.done && !t.skippedSteps.includes(x.id));
  if (i < 0) { renderHint(); return; }
  const x = steps[i];
  ob.classList.remove("hidden");
  ob.innerHTML = `<b>FIRST GAME · ${i + 1} OF ${steps.length}</b><br><b>${esc(x.title)}</b>
    <p>${esc(x.text)}</p><div class="actions">
    <button id="btn-ob-go" class="go">Show me</button>
    <button id="btn-ob-step">Skip step</button>
    <button id="btn-ob-skip">Skip guide</button></div>`;
  $("btn-ob-go").onclick = () => x.go();
  $("btn-ob-step").onclick = () => { t.skippedSteps.push(x.id); autosave(); renderTop(); };
  $("btn-ob-skip").onclick = () => { t.dismissed = true; autosave(); renderTop(); };
}
/* ---- contextual hints, once each, never stacked ----
   The guide teaches the first ten moves. These wait for the moment a
   system first matters, say it once, offer the screen that fixes it,
   and stay gone. One at a time, and dismissing one buys a quiet turn. */
function contextualHints() {
  const mine = E.civCities(st, 0), civ = st.civs[0], r = E.civRates(st, 0);
  const unlinked = mine.length > 1 ? mine.find(c => !c.capital && !E.cityConnected(st, c)) : null;
  const disorder = mine.find(c => E.cityYields(st, c).disorder);
  const slipping = mine.find(c => c.loyalty < 60);
  const camp = (st.camps || []).find(c => st.explored[c.y * st.w + c.x]);
  const off = st.victories ? Object.keys(st.victories).filter(k => !st.victories[k]) : [];
  return [
   { id: "toggles", when: off.length > 0 && st.turn <= 3,
     title: "Some endings are off",
     text: "This game switched off: " + off.join(", ") + ". Conquest and score always stand. V shows what is still live, so do not build toward a dead ending.",
     go: () => openAdvisors("victory") },
   { id: "scenario", when: !!st.scenario && st.turn <= 3,
     title: "Scenario start",
     text: "Starting conditions came from a scenario: " + esc(typeof st.scenario === "string" ? st.scenario : ((st.scenario || {}).name || "unnamed")) + ". Rules are the normal rules from here.",
     go: () => openAdvisors("domestic") },
   { id: "link", when: !!unlinked && st.turn >= 6,
     title: (unlinked ? unlinked.name : "A city") + " is not road linked",
     text: "A road or rail path to the capital pays +1 commerce and cuts corruption by a quarter. Automate a Worker and it runs the line first.",
     go: () => { const u = E.civUnits(st, 0).find(x => x.type === "worker");
       if (u) { sel = { kind: "unit", id: u.id, x: u.x, y: u.y }; refreshReach(); centreOn(u.x, u.y); renderSelection(); }
       else if (mine[0]) openCity(mine[0].id); } },
   { id: "disorder", when: !!disorder,
     title: "Disorder halves a city",
     text: "Unhappy faces beat happy ones. Luxury slider, a shrine, an entertainer or a garrison, cheapest first is usually the slider for one turn.",
     go: () => disorder && openCity(disorder.id) },
   { id: "gold", when: r.goldNet < 0 && st.turn >= 8,
     title: "The treasury is leaking",
     text: "Upkeep and army support beat your tax share. Move sliders toward tax, build a market, or stop feeding an army you are not using.",
     go: () => openAdvisors("domestic") },
   { id: "camp", when: !!camp,
     title: "A Hollow camp is on your map",
     text: "It sends raiders on a clock and they hunt Settlers and Workers first. Two military units clear an early camp and it pays gold.",
     go: () => camp && (centreOn(camp.x, camp.y), flash(camp.x, camp.y, "", "#c62f1d")) },
   { id: "government", when: civ.techs.includes("bronze") && civ.government === "hearth" && st.turn >= 12,
     title: "You can change government",
     text: "Hearth Rule is the starting compromise. War Council, Ledger Compact and Relay Federation each bend corruption, support and weariness. One turn of anarchy is the price.",
     go: () => openAdvisors("domestic") },
   { id: "loyalty", when: !!slipping,
     title: (slipping ? slipping.name : "A city") + " is slipping",
     text: "Loyalty under 60 means rival culture is winning the street. Garrison it, build culture, or fix its mood before zero flips it for free.",
     go: () => slipping && openCity(slipping.id) },
   { id: "legend", when: (civ.legends || 0) > 0,
     title: "A Legend is waiting",
     text: "Spend it once in any city screen: finish work, insight, songs or patronage. Hoarding it earns nothing.",
     go: () => openCity() },
   { id: "citizenrush", when: [1, 2, 3].some(i => st.wars[0][i]) && mine.some(c => c.pop >= 5 && c.queue),
     title: "Citizens can rush, at a price",
     text: "In a city screen, citizen rush trades people for 20 production each and an unhappy face each for 10 turns. A defender tonight can be worth it. Never wonders.",
     go: () => openCity((mine.find(c => c.pop >= 5 && c.queue) || mine[0] || {}).id) },
   { id: "rail", when: civ.techs.includes("forges"),
     title: "Rail is open",
     text: "Workers lay rail on existing roads in two turns. Quarter movement, never free: a move 2 unit rides 8 tiles. Rail your capital lines first.",
     go: () => { const u = E.civUnits(st, 0).find(x => x.type === "worker");
       if (u) { sel = { kind: "unit", id: u.id, x: u.x, y: u.y }; refreshReach(); centreOn(u.x, u.y); renderSelection(); } } },
   { id: "spy", when: civ.gold >= 160 && st.turn >= 20,
     title: "Gold can buy secrets",
     text: "The bargaining table runs espionage too. Investigate always works, a stolen tech is the expensive one, and getting caught goes in the chat.",
     go: () => openTrade() },
   { id: "array", when: civ.techs.includes("signals"),
     title: "The endgame is buildable",
     text: "Signal Towers open the Relay Array in three different cities and council votes. V shows who is closest to every ending. That is your target list.",
     go: () => openAdvisors("victory") },
   { id: "endgame", when: st.turn >= st.maxTurns - 10 && !st.over,
     title: "Ten turns of age left",
     text: "Score counts people, cities, buildings, culture, techs, army and relations. Finish what pays, drop what will not land, and check V before the last war.",
     go: () => openAdvisors("victory") } ];
}
function renderHint() {
  const ob = $("objectives"), t = st.tutorial;
  t.hintsSeen = t.hintsSeen || [];
  if (st.over || t.hintsOff || t.hintQuietTurn === st.turn) { ob.classList.add("hidden"); return; }
  const h = contextualHints().find(x => x.when && !t.hintsSeen.includes(x.id));
  if (!h) { ob.classList.add("hidden"); return; }
  ob.classList.remove("hidden");
  ob.innerHTML = `<b>ADVISOR NOTE</b><br><b>${esc(h.title)}</b>
    <p>${h.text}</p><div class="actions">
    <button id="btn-hint-go" class="go">Show me</button>
    <button id="btn-hint-ok">Got it</button>
    <button id="btn-hint-off">No more notes</button></div>`;
  const done = () => { t.hintsSeen.push(h.id); t.hintQuietTurn = st.turn; autosave(); };
  $("btn-hint-go").onclick = () => { done(); ob.classList.add("hidden"); h.go(); };
  $("btn-hint-ok").onclick = () => { done(); renderTop(); };
  $("btn-hint-off").onclick = () => { t.hintsOff = true; autosave(); renderTop(); };
}

function renderTop() {
  const r = E.civRates(st, 0), civ = st.civs[0];
  const tech = civ.research ? E.TECHS.find(t => t.id === civ.research) : null;
  $("tb-turn").innerHTML = "TURN <b>" + Math.min(st.turn, st.maxTurns) + "</b>/" + st.maxTurns;
  $("tb-gold").innerHTML = "GOLD <b>" + civ.gold + "</b> (" + (r.goldNet >= 0 ? "+" : "") + r.goldNet + ")";
  $("tb-sci").innerHTML = "SCIENCE <b>+" + r.sci + "</b> " + (tech
    ? esc(tech.name) + " " + Math.max(1, Math.ceil((E.techCost(st, 0, tech.id) - civ.scienceBank) / Math.max(1, r.sci))) + "t"
    : E.availableTechs(st, 0).length ? "<b>pick research</b>" : "all techs known") +
    " · " + civ.sliders.sci + "/" + civ.sliders.lux + "/" + (100 - civ.sliders.sci - civ.sliders.lux);
  $("tb-culture").innerHTML = "CULTURE <b>" + E.civCulture(st, 0) + "</b> (+" + r.culture + ") · " +
    esc(E.ERAS[E.civEra(st, 0)].replace(" Age", "")) + " · " + esc(E.GOVERNMENTS[civ.government].name) +
    (civ.anarchy ? " · <b>ANARCHY</b>" : "");
  $("tb-score").innerHTML = "SCORE <b>" + E.score(st, 0) + "</b>";
  const ranked = st.civs.filter(c => c.alive).map(c => c.id)
    .sort((a, b) => E.score(st, b) - E.score(st, a));
  const place = ranked.indexOf(0) + 1;
  $("tb-victory").innerHTML = (!st.civs[0].alive ? "<b>your empire has fallen</b>"
    : ranked[0] === 0 ? "you lead" :
    "<b>" + E.CIVDEF[ranked[0]].name + " " + E.score(st, ranked[0]) + "</b> leads, you " +
    place + ["st","nd","rd","th"][Math.min(3, place - 1)]) +
    (st.turn >= st.maxTurns - 8 && !st.over ? " · <b>age ends soon</b>" : "");
  $("advisor").textContent = E.advisor(st);
  $("relations-strip").innerHTML = [1, 2, 3].map(i => {
    const c = st.civs[i];
    return `<button class="rel" data-rel="${i}" style="border-top:6px solid ${E.CIVDEF[i].color}" title="Relations, diplomacy and model swap">
      <b>${esc(E.CIVDEF[i].leader)}</b>${!c.alive ? "fallen"
        : st.wars[0][i] ? '<span class="war">AT WAR</span>'
        : "relations " + (st.relations[0][i] >= 0 ? "+" : "") + st.relations[0][i]}
      <br>${c.alive ? E.civCities(st, i).length + " cities · " + E.score(st, i) : ""}
      <br><small>${esc(st.models[i] || "built in governor")}</small></button>`;
  }).join("");
  $("relations-strip").querySelectorAll("[data-rel]").forEach(el =>
    el.onclick = () => relationsModal());
  renderGuide();
}
function renderChat() {
  const log = $("chat-log");
  log.innerHTML = st.chat.map(m => {
    if (m.kind === "system") return `<div class="msg system">T${m.turn} · ${esc(m.text)}</div>`;
    if (m.kind === "player") return `<div class="msg player"><span class="who">YOU</span>
      <span class="meta">turn ${m.turn}${m.to ? " · to " + esc(E.CIVDEF[m.to].leader) : ""}</span><br>${esc(m.text)}</div>`;
    const d = E.CIVDEF[m.civ];
    return `<div class="msg leader" style="border-left-color:${d.color}">
      <span class="who" style="color:${CIV_INK[m.civ]}">${esc(d.leader.toUpperCase())} · ${d.name}</span>
      <span class="meta">turn ${m.turn}${m.model ? " · " + esc(m.model) : ""}</span><br>${esc(m.text)}</div>`;
  }).join("") + (streamingChat ? (() => { const d = E.CIVDEF[streamingChat.civ];
    return `<div class="msg leader" id="streaming-msg" style="border-left-color:${d.color}">
      <span class="who" style="color:${CIV_INK[streamingChat.civ]}">${esc(d.leader.toUpperCase())} · ${d.name}</span>
      <span class="meta">speaking...</span><br><span id="streaming-text">${esc(streamingChat.text)}</span></div>`; })() : "");
  log.scrollTop = log.scrollHeight;
}
function tileText(x, y) {
  if (!st.explored[y*st.w+x]) return "Unexplored. Send somebody.";
  const t = E.tile(st, x, y), T = E.TERRAIN[t.t], yv = E.tileYield(st, x, y);
  const o = E.ownerAt(st, x, y);
  return T.name + (t.t === "water" ? (yv.g ? ", coast · " + yv.f + " food, " + yv.g + " commerce · ships only" : ", deep water, ships only") :
    " · " + yv.f + " food, " + yv.p + " production" + (yv.g ? ", " + yv.g + " commerce" : "") +
    " · move cost " + T.cost + (T.def > 1 ? " · defense x" + T.def : "")) +
    (t.river ? " · river (+1 commerce, growth cap lifted, +25% defense)" : "") +
    (t.rail ? " · rail" : t.road ? " · road" : "") + (t.imp ? " · " + t.imp : "") +
    (t.res ? " · " + E.RESOURCES[t.res].name + " (" + E.RESOURCES[t.res].note + ")" : "") +
    (o != null ? " · " + E.CIVDEF[o].name + " territory" : "") +
    (E.campAt(st, x, y) ? " · " + E.campAt(st, x, y).name + " camp, " + E.campAt(st, x, y).hp +
      " HP. Attack from beside it, clear it for gold, it sends raiders" : "") +
    (E.ruinAt(st, x, y) ? " · Old Relay ruin. Walk any unit in for the reward" : "");
}
function renderSelection() {
  const box = $("selection");
  if (!sel) { box.innerHTML = "Click a unit, a city, or any tile. Drag to pan, wheel to zoom."; return; }
  const city = E.cityAt(st, sel.x, sel.y), unit = E.unitAt(st, sel.x, sel.y);
  const switcher = city && unit && E.visibleSet(st).has(sel.y*st.w+sel.x)
    ? `<div class="actions"><button data-act="show-city">City: ${esc(city.name)}</button>
       <button data-act="show-unit">Unit: ${E.UNITS[unit.type].name}</button></div>` : "";
  let html = "";
  if (sel.kind === "city" && city) {
    const y = E.cityYields(st, city), mine = city.civ === 0;
    html = `<h4 style="color:${CIV_INK[city.civ]}">${esc(city.name)} · ${E.CIVDEF[city.civ].name}${city.capital ? " · capital" : ""}</h4>
      <p>Population ${city.pop} · ${city.hp} HP · food ${y.foodNet >= 0 ? "+" : ""}${y.foodNet} · production ${y.prod} · science ${y.sci} · gold ${y.gold}
      ${city.buildings.length ? "· " + city.buildings.map(b => E.BUILDINGS[b].name).join(", ") : ""}</p>`;
    if (mine && !busy) {
      const cur = city.queue ? E.itemDef(city.queue) : null;
      html += `<p>${y.disorder ? '<b style="color:#c62f1d">DISORDER, output halved.</b> ' : ""}${cur ? "Building <b>" + cur.name + "</b>, " + city.prodBank + "/" + E.itemCost(st, city.queue) +
        ", about " + Math.max(1, Math.ceil((E.itemCost(st, city.queue) - city.prodBank) / Math.max(1, y.prod))) + " turns" +
        ((city.queueList || []).length ? ", then " + city.queueList.map(id => E.itemDef(id).name).join(", ") : "") + "."
        : "<b>Building nothing.</b>"} Culture ${city.culture || 0} (+${y.culture}) · loyalty ${city.loyalty}${
        y.corruption ? ' · <span style="color:#c62f1d;font-weight:900">' + y.corruption + " corrupted</span>" : ""}.</p>
        <div class="actions"><button data-act="open-city" class="go">Open city screen<small>tiles, specialists, queue, rush</small></button>` +
        Object.keys(Object.assign({}, E.UNITS, E.BUILDINGS))
          .filter(id => E.canBuild(st, city, id).ok && id !== city.queue).slice(0, 7).map(id => {
          const d2 = E.itemDef(id);
          return `<button data-build="${id}">${d2.name} · ${Math.max(1, Math.ceil(E.itemCost(st, id) / Math.max(1, y.prod)))}t</button>`;
        }).join("") + "</div>";
    } else if (!mine) html += `<p class="note">${esc(tileText(sel.x, sel.y))}</p>`;
  } else if (sel.kind === "unit" && unit) {
    const d = E.UNITS[unit.type], mine = unit.civ === 0;
    html = `<h4 style="color:${CIV_INK[unit.civ]}">${d.name} · ${E.CIVDEF[unit.civ].name}</h4>
      <p>${unit.hp}/${unit.maxHp} HP · strength ${d.str}${d.bombard ? " · bombard " + d.bombard + " range " + d.range : ""} · moves ${unit.moves}/${d.move}
      · ${LEVEL_NAME[unit.level || 0]}${unit.xp ? " · " + unit.xp + " XP" : ""}${unit.fortified ? " · fortified" : ""}
      ${unit.job ? " · building a " + unit.job.kind + ", " + unit.job.turns + " turns" : unit.automate ? " · automated" : ""}
      · ${esc(tileText(sel.x, sel.y))}</p>`;
    if (mine && !busy) {
      const targets = E.attackTargets(st, unit);
      const upTo = E.UPGRADES[unit.type];
      html += `<div class="actions">` +
        (unit.type === "settler" ? `<button data-act="found" ${E.canFound(st, unit.x, unit.y).ok ? "" : "disabled"}>Found city<small>${E.canFound(st, unit.x, unit.y).ok ? "Here, now" : esc(E.canFound(st, unit.x, unit.y).why)}</small></button>` : "") +
        (unit.type === "worker" && !unit.job ? E.legalJobs(st, unit).map(k =>
          `<button data-job="${k}" ${unit.moves ? "" : "disabled"}>Build ${E.JOBS[k].name.toLowerCase()}<small>${E.JOBS[k].turns} turns${k === "road" ? ", half movement, +1 commerce, links cities" : k === "rail" ? ", quarter movement" : k === "farm" ? ", +1 food" : ", +1 or 2 production"}</small></button>`).join("") +
          `<button data-act="automate">${unit.automate ? "Stop automating" : "Automate"}<small>improves your borders every turn</small></button>` : "") +
        (unit.job ? `<button data-act="stop-job">Stop the ${unit.job.kind}</button>` : "") +
        targets.map(t => { const p = E.combatPreview(st, unit, t.x, t.y);
          return `<button data-attack="${t.x},${t.y}">Attack ${esc(p.name)}
            <small>you deal ${p.dmgLow} to ${p.dmgHigh}, take ${p.retal}${p.notes.length ? " · " + p.notes.join(", ") : ""}${p.declaresWar ? " · DECLARES WAR" : ""}</small></button>`;
        }).join("") +
        E.bombardTargets(st, unit).map(t => `<button data-bombard="${t.x},${t.y}">Bombard ${
          esc(t.city ? t.city.name : E.UNITS[t.unit.type].name)}<small>range ${d.range}, softens, never kills${
          (t.city || t.unit).civ === E.WILD || st.wars[0][(t.city || t.unit).civ] ? "" : " · DECLARES WAR"}</small></button>`).join("") +
        (upTo ? `<button data-act="upgrade">Upgrade to ${E.UNITS[upTo].name}<small>${E.upgradeCost(st, unit)} gold, inside your borders, keeps level</small></button>` : "") +
        `<button data-act="fortify">Fortify (F)<small>+25% defense, heals</small></button>
         <button data-act="skip">Skip (S)</button></div>
         <p class="note">${unit.moves ? "Highlighted tiles are legal moves, priced by real path length. Red frames can be attacked, dashed orange can be bombarded." : "No moves left this turn."}</p>`;
    }
  } else {
    html = `<h4>${esc(tileText(sel.x, sel.y).split(" · ")[0])}</h4><p>${esc(tileText(sel.x, sel.y))}</p>`;
  }
  box.innerHTML = html + switcher;
  box.querySelectorAll("[data-build]").forEach(b => b.onclick = () => {
    const r = E.setProduction(st, city, b.dataset.build);
    if (!r.ok) { notify(r.why); sfx("error"); return; }
    st.tutorial.built = true; sfx("select");
    autosave(); renderSelection(); renderTop(); drawMap();
  });
  box.querySelectorAll("[data-job]").forEach(b => b.onclick = () => {
    const r = E.startWorkerJob(st, unit, b.dataset.job);
    if (!r.ok) { notify(r.why); sfx("error"); return; }
    unit.automate = false; markGuide("worker"); sfx("move"); refreshReach(); autosave(); renderAll();
  });
  box.querySelectorAll("[data-bombard]").forEach(b => b.onclick = () => {
    const [x, y] = b.dataset.bombard.split(",").map(Number), out = [];
    snapshot(); const r = E.bombard(st, unit, x, y, out);
    if (!r.ok) { notify(r.why); sfx("error"); return; }
    sfx("bombard"); flash(x, y, "-" + r.dmg, "#e06a00");
    out.forEach(e => notify(e.text));
    refreshReach(); autosave(); renderAll();
  });
  box.querySelectorAll("[data-attack]").forEach(b => b.onclick = () => {
    const [x, y] = b.dataset.attack.split(",").map(Number), out = [];
    snapshot(); const r = E.attack(st, unit, x, y, out);
    if (!r.ok) { notify(r.why); sfx("error"); return; }
    sfx(r.captured ? "capture" : "hit"); flash(x, y, "-" + r.dmg);
    out.forEach(e => notify(e.text));
    if (!st.units.includes(unit)) sel = { kind: "tile", x, y };
    refreshReach(); autosave(); renderAll(); if (st.over) endScreen();
  });
  box.querySelectorAll("[data-act]").forEach(b => b.onclick = () => {
    const a = b.dataset.act;
    if (a === "show-city") sel = { kind: "city", id: city.id, x: sel.x, y: sel.y };
    else if (a === "show-unit") sel = { kind: "unit", id: unit.id, x: sel.x, y: sel.y };
    else if (a === "found") { const out = [], r = E.foundWithSettler(st, unit, out);
      if (r.ok) { st.tutorial.built = true; sfx("founded"); flash(r.city.x, r.city.y, "", "#2e7d46");
        sel = { kind: "city", id: r.city.id, x: r.city.x, y: r.city.y }; } }
    else if (a === "open-city") { openCity(city.id); return; }
    else if (a === "automate") { unit.automate = !unit.automate; sfx("select");
      notify(unit.automate ? "Worker automated. Roads and improvements, every turn." : "Worker is yours again."); }
    else if (a === "stop-job") { unit.job = null; sfx("select"); }
    else if (a === "upgrade") { const out = [], r = E.upgradeUnit(st, unit, out);
      if (!r.ok) { notify(r.why); sfx("error"); return; }
      sfx("capture"); out.forEach(e => notify(e.text)); }
    else if (a === "fortify") { unit.fortified = true; unit.moves = 0; sfx("select"); }
    else if (a === "skip") { unit.skipped = true; nextUnit(); return; }
    refreshReach(); autosave(); renderAll();
  });
}
function refreshReach() {
  const u = sel && sel.kind === "unit" ? st.units.find(x => x.id === sel.id) : null;
  reachCache = u && u.civ === 0 && u.moves > 0 ? E.reachable(st, u) : [];
}
function renderAll() { renderTop(); renderChat(); renderSelection(); drawMap(); }
function snapshot() { // up to 10 actions this turn, not just the last
  undoHistory.push(E.serialize(st)); if (undoHistory.length > 10) undoHistory.shift();
  undoStack = undoHistory[undoHistory.length - 1];
  const b = $("btn-undo"); if (b) { b.disabled = false; b.textContent = "Undo (" + undoHistory.length + ")"; } }
let quotaWarned = false;
function storeWrite(key, value) {
  try { localStorage.setItem(key, value); return true; }
  catch (e) { if (!quotaWarned) { quotaWarned = true;
      notify("Browser storage is full, so that save did not land. Export a save JSON from Save, then delete an old slot."); }
    return false; }
}
function autosave() { if (st && storeWrite("empire-autosave", E.serialize(st)))
  try { localStorage.setItem("empire-session", String(st.turn)); } catch (e) {} }
function rotateAutosaves() { // three turn starts, so a bad turn is recoverable
  try { const last = localStorage.getItem("empire-auto-turn");
    if (last === String(st.turn)) return;
    for (let n = 3; n > 1; n--) { const v = localStorage.getItem("empire-auto-" + (n - 1));
      if (v) localStorage.setItem("empire-auto-" + n, v); }
    localStorage.setItem("empire-auto-1", E.serialize(st));
    localStorage.setItem("empire-auto-turn", String(st.turn));
  } catch (e) { /* main autosave still tried */ } }
function nextUnit() {
  const idle = E.civUnits(st, 0).filter(u => u.moves > 0 && !u.fortified && !u.skipped);
  if (!idle.length) { notify("No idle units."); return; }
  const cur = sel && sel.kind === "unit" ? idle.findIndex(u => u.id === sel.id) : -1;
  const u = idle[(cur + 1) % idle.length];
  sel = { kind: "unit", id: u.id, x: u.x, y: u.y };
  refreshReach(); centreIfOff(u.x, u.y); sfx("select"); renderSelection(); drawMap();
}
function centreIfOff(x, y) {
  const w = $("map-wrap").clientWidth, h = $("map-wrap").clientHeight;
  const sx = cam.ox + x * cam.t, sy = cam.oy + y * cam.t;
  if (sx < 40 || sy < 40 || sx > w - 80 || sy > h - 80) centreOn(x, y);
}

/* ---- relations, events, saves, ending. Screens live in screens.js. ---- */
function relationsModal() {
  modal("RELATIONS", [1, 2, 3].map(i => {
    const c = st.civs[i], d = E.CIVDEF[i];
    const facts = st.memory.filter(m => (m.from === 0 && m.to === i) || (m.from === i && m.to === 0)).slice(-6);
    const legal = E.legalDiplomacy(st, 0, i);
    const btn = (a, l) => legal.includes(a) && !busy ? `<button data-dip="${a}:${i}">${l}</button>` : "";
    return `<div class="card-row" style="border-left:10px solid ${d.color}">
      <div style="display:flex;gap:14px">${portrait(i, 64)}<div>
      <h4>${esc(d.leader)} · ${d.name} ${!c.alive ? "· fallen" : st.wars[0][i] ? "· AT WAR" : "· relations " + st.relations[0][i]}</h4>
      <p>${esc(d.bonus)}. Played by <b>${esc(st.models[i] || "the built in governor")}</b>.
      ${c.alive ? E.civCities(st, i).length + " cities, army power " + E.power(st, i) + ", score " + E.score(st, i) + "." : ""}
      ${c.fallbackNote ? "<br>" + esc(c.fallbackNote) : ""}</p>
      <p class="note">${facts.length ? facts.map(f => "T" + f.turn + " " + esc(f.text)).join("<br>") : "No history yet. Make some."}</p>
      <div class="actions">${btn("declare_war", "Declare war")}${btn("offer_peace", "Offer peace")}
      ${btn("accept_peace", "Accept peace")}${btn("reject_peace", "Reject peace")}
      ${btn("tribute", "Send 20 gold tribute")}
      ${c.alive ? `<button data-talk="${i}">Talk in chat</button>` : ""}</div>
      <p class="note">Model <select data-model="${i}">
        <option value="">No model (built in governor)</option>
        ${models.map(m => `<option value="${esc(m)}" ${st.models[i] === m ? "selected" : ""}>${esc(modelLabel(m))}</option>`).join("")}
        ${st.models[i] && !models.includes(st.models[i]) ? `<option value="${esc(st.models[i])}" selected>${esc(st.models[i])} (not installed now)</option>` : ""}
      </select>${st.modelHealth && st.modelHealth[i] && st.modelHealth[i].benched
        ? ` <button data-retry="${i}">Try this model again</button>` : ""}</p>
      ${st.modelDebug && st.modelDebug[i] ? `<details><summary>Last model pipeline, turn ${st.modelDebug[i].turn}</summary><pre style="white-space:pre-wrap;font-size:11px;max-height:320px;overflow:auto">${esc(
        "model " + st.modelDebug[i].model + " | reason " + st.modelDebug[i].reason +
        "\nchat " + (st.modelDebug[i].chatMs == null ? "not run" : (st.modelDebug[i].chatMs/1000).toFixed(1) + "s") +
        " | decision " + (st.modelDebug[i].decisionMs == null ? "not run" : (st.modelDebug[i].decisionMs/1000).toFixed(1) + "s") +
        "\nchat timing: " + timingText(st.modelDebug[i].chatTiming) +
        (st.modelDebug[i].error ? "\nerror: " + st.modelDebug[i].error : "") +
        "\n\nPROMPT\n" + st.modelDebug[i].prompt +
        "\n\nCHAT RESPONSE\n" + (st.modelDebug[i].chat || "(none)") +
        "\n\nDECISIONS\n" + ((st.modelDebug[i].decisions || []).map(d =>
          d.category.toUpperCase() + " " + (d.ms == null ? "" : (d.ms/1000).toFixed(1) + "s") +
          " pick " + d.pick + (d.fallback ? " (governor fallback)" : "") +
          (d.error ? " error: " + d.error : "") + "\ntiming: " + timingText(d.timing) + "\n" + d.prompt +
          "\nRESPONSE " + (d.response || "(none)")).join("\n\n") ||
          (st.modelDebug[i].decision || "none due")))}</pre></details>` : ""}
      </div></div></div>`;
  }).join("") + `<p class="note">Leaders only speak when a model actually answers. No canned lines. Chat can propose anything. Only these legal actions change state, for you and for models alike.</p>`);
  $("modal-body").querySelectorAll("[data-dip]").forEach(b => b.onclick = () => {
    const [a, i] = b.dataset.dip.split(":"); const out = [];
    const r = E.applyDiplomacy(st, 0, a, Number(i), out);
    if (!r.ok) { notify(r.why); return; }
    sfx(a === "declare_war" ? "war" : "peace"); out.forEach(e => notify(e.text));
    autosave(); renderAll(); relationsModal();
  });
  $("modal-body").querySelectorAll("[data-model]").forEach(s2 => s2.onchange = () => {
    st.models[s2.dataset.model] = s2.value; E.clearModelHealth(st, s2.dataset.model);
    st.civs[s2.dataset.model].fallbackNote = null; autosave(); renderTop();
    notify(E.CIVDEF[s2.dataset.model].leader + " is now played by " + (s2.value || "the built in governor") + ".");
  });
  $("modal-body").querySelectorAll("[data-retry]").forEach(b => b.onclick = () => {
    E.clearModelHealth(st, b.dataset.retry); st.civs[b.dataset.retry].fallbackNote = null;
    autosave(); relationsModal(); notify("Model unbenched. Next council tries it again.");
  });
  $("modal-body").querySelectorAll("[data-talk]").forEach(b => b.onclick = () => {
    closeModal(); $("chat-to").value = b.dataset.talk; $("chat-input").focus();
  });
}
function saveMeta(text) {
  try { const s = E.deserialize(text);
    return "Turn " + s.turn + "/" + s.maxTurns + " · " + s.size + " · " + s.difficulty +
      " · seed " + s.seed + " · score " + E.score(s, 0); }
  catch (e) { return "Unreadable: " + e.message; }
}
function savesModal() {
  const slots = [1, 2, 3].map(n => {
    const t = localStorage.getItem("empire-slot-" + n);
    return `<div class="card-row"><h4>Slot ${n}</h4><p>${t ? esc(saveMeta(t)) : "Empty"}</p>
      <div class="actions">${st ? `<button data-save="${n}">${t ? "Overwrite" : "Save here"}</button>` : ""}
      ${t ? `<button data-load="${n}">Load</button><button data-del="${n}">Delete</button>` : ""}</div></div>`;
  }).join("");
  const auto = localStorage.getItem("empire-autosave");
  const rotated = [1, 2, 3].map(n => { const t = localStorage.getItem("empire-auto-" + n);
    return t ? `<div class="card-row"><h4>Turn start autosave ${n}</h4><p>${esc(saveMeta(t))}</p>
      <div class="actions"><button data-load="rot${n}">Load</button></div></div>` : ""; }).join("");
  modal("SAVES", `<div class="card-row"><h4>Autosave, every turn</h4><p>${auto ? esc(saveMeta(auto)) : "None yet"}</p>
    ${auto ? '<div class="actions"><button data-load="auto">Load autosave</button></div>' : ""}</div>` + rotated + slots +
    `<div class="actions">${st ? '<button id="m-export">Export save JSON</button>' : ""}
     <label class="note">Import <input type="file" id="m-import" accept=".json,application/json"></label></div>
     <p class="note">Saves carry the map, fog, chat, grudges, relations and model assignments.</p>`);
  const load = text => { try { enterGame(E.deserialize(text)); closeModal(); }
    catch (e) { notify(e.message); sfx("error"); } };
  $("modal-body").querySelectorAll("[data-save]").forEach(b => b.onclick = () => {
    const n = b.dataset.save, go = () => { if (storeWrite("empire-slot-" + n, E.serialize(st))) notify("Saved to slot " + n + "."); savesModal(); };
    localStorage.getItem("empire-slot-" + n)
      ? confirmModal("OVERWRITE?", "Slot " + n + " already holds a game.", "Overwrite it", go) : go();
  });
  $("modal-body").querySelectorAll("[data-load]").forEach(b => b.onclick = () =>
    load(b.dataset.load === "auto" ? auto : b.dataset.load.startsWith("rot")
      ? localStorage.getItem("empire-auto-" + b.dataset.load.slice(3))
      : localStorage.getItem("empire-slot-" + b.dataset.load)));
  $("modal-body").querySelectorAll("[data-del]").forEach(b => b.onclick = () => {
    localStorage.removeItem("empire-slot-" + b.dataset.del); savesModal();
  });
  const ex = $("m-export");
  if (ex) ex.onclick = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([E.serialize(st)], { type: "application/json" }));
    a.download = "artificial-empire-turn-" + st.turn + ".json"; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  $("m-import").onchange = ev => { const f = ev.target.files[0]; if (!f) return;
    if (f.size > 3000000) { notify("That file is over 3 MB. A real save is a few hundred KB."); return; }
    f.text().then(load).catch(() => notify("That file could not be read.")); };
}
function endScreen() {
  const o = st.over; if (!o) return;
  sfx(o.winner === 0 ? "victory" : "defeat");
  const rows = ["population", "cities", "buildings", "culture", "techs", "army", "gold", "diplomacy", "total"];
  modal(o.winner === 0 ? "THE AGE IS YOURS" : "THE AGE ENDS",
    `<div class="end-banner" style="border-left:14px solid ${E.CIVDEF[o.winner].color}">${portrait(o.winner, 92)}
      <div><div class="kicker">${esc(E.CIVDEF[o.winner].name)} · ${esc(E.CIVDEF[o.winner].leader)}</div>
      <p><b>${E.CIVDEF[o.winner].name}</b> wins by ${{ conquest: "conquest", score: "final score", culture: "culture", science: "the Relay Array", domination: "domination", diplomacy: "council vote" }[o.kind] || "your fall"}. ${esc(o.text)}</p>
     <p>${Math.min(st.turn, st.maxTurns)} turns · ${st.stats.wars} wars · ${st.stats.captures} cities captured · seed ${esc(st.seed)} · ${st.stats.wonders} wonders · ${st.stats.trades} deals · ${st.stats.campsCleared} camps cleared</p></div></div>
     <table><tr><th></th>${E.CIVDEF.slice(0,4).map((d,i) => `<th style="color:${CIV_INK[i]}">${d.name}</th>`).join("")}</tr>
     ${rows.map(k => `<tr><td>${k}</td>${[0,1,2,3].map(i => `<td>${k === "total" ? "<b>" + E.scoreBreakdown(st, i)[k] + "</b>" : E.scoreBreakdown(st, i)[k]}</td>`).join("")}</tr>`).join("")}</table>
     ${[1,2,3].map(i => `<div class="card-row" style="border-left:10px solid ${E.CIVDEF[i].color}">
        <b>${esc(E.CIVDEF[i].leader)}</b><p>${(() => { const m = st.chat.filter(x => x.kind === "leader" && x.civ === i && x.model).pop();
          return m ? "Last model line, turn " + m.turn + " (" + esc(m.model) + "): " + esc(m.text)
                   : "No model line this game. The governor played them silently."; })()}</p></div>`).join("")}
     <div class="page-actions"><button id="m-home">Home</button>
     <button id="m-newmap">Same setup, new map</button>
     <button id="m-rematch" class="go">Rematch this seed</button></div>`);
  $("m-home").onclick = () => { closeModal(); show("home"); };
  $("m-rematch").onclick = () => { closeModal(); enterGame(E.newGame(st.setup)); };
  $("m-newmap").onclick = () => { closeModal();
    enterGame(E.newGame(Object.assign({}, st.setup, { seed: String(Math.floor(Math.random()*900000)+100000) }))); };
}

/* ---- the turn: chat first, orders after, one leader at a time ---- */
const sleep = ms => new Promise(r => setTimeout(r, settings.reduced ? Math.min(ms, 60) : ms));
const secs = ms => ms == null ? "?" : (ms / 1000).toFixed(1) + "s";
function timingText(t) {
  if (!t) return "timing not captured";
  const bits = ["sent " + new Date(t.sentAt).toLocaleTimeString(),
    "first byte " + secs(t.firstByteMs),
    t.ollamaHeadersMs == null ? null : "Ollama headers " + secs(t.ollamaHeadersMs),
    "first token " + (t.firstTokenMs == null ? "never" : secs(t.firstTokenMs)),
    "total " + secs(t.totalMs),
    t.loadMs == null ? null : "Ollama load " + secs(t.loadMs),
    t.promptEvalCount == null ? null : "prompt " + t.promptEvalCount + " tok in " + secs(t.promptEvalMs),
    t.evalCount == null ? null : "generated " + t.evalCount + " tok in " + secs(t.evalMs),
    t.tokensPerSec == null ? null : t.tokensPerSec.toFixed(1) + " tok/s"];
  return bits.filter(Boolean).join(" | ");
}
async function callModel(model, messages, id, opts) {
  opts = opts || {}; const stage = opts.stage || "chat";
  if (playbackSkip) throw new Error("skipped by you");
  currentAbort = new AbortController();
  const timing = activeTiming = { stage, model, sentAt: Date.now(), firstByteMs: null,
    ollamaHeadersMs: null, firstTokenMs: null, totalMs: null, loadMs: null,
    promptEvalCount: null, promptEvalMs: null, evalCount: null, evalMs: null,
    tokensPerSec: null, ollamaTotalMs: null };
  const t0 = performance.now(), now = () => performance.now() - t0;
  const fail = msg => { timing.totalMs = now(); const e = new Error(msg); e.timing = timing; return e; };
  let r;
  try {
    r = await fetch("/api/chat", { method: "POST", signal: currentAbort.signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model, messages, stage,
        timeoutMs: (stage === "decision" ? Math.min(settings.timeout, 30) : settings.timeout) * 1000 }) });
  } catch (e) { throw fail(e.name === "AbortError" ? "skipped by you" : "unreachable"); }
  if (!r.ok || !r.body) { const d = await r.json().catch(() => ({}));
    throw fail(d.error || ("server said " + r.status)); }
  const reader = r.body.getReader(), dec = new TextDecoder();
  let text = "", buf = "", error = null;
  const handle = line => {
    if (!line.trim()) return;
    let d; try { d = JSON.parse(line); } catch (e) { return; }
    if (d.type === "ollama_headers") timing.ollamaHeadersMs = now();
    else if (d.type === "token") {
      if (timing.firstTokenMs == null) timing.firstTokenMs = now();
      text += d.text || ""; if (opts.onToken) opts.onToken(text);
    } else if (d.type === "metrics") {
      ["loadMs","promptEvalCount","promptEvalMs","evalCount","evalMs","ollamaTotalMs"]
        .forEach(k => { if (d[k] != null) timing[k] = d[k]; });
      if (timing.evalCount && timing.evalMs > 0)
        timing.tokensPerSec = timing.evalCount / (timing.evalMs / 1000);
    } else if (d.type === "error") error = d.error || "model call failed";
  };
  try {
    for (;;) { const { done, value } = await reader.read(); if (done) break;
      if (timing.firstByteMs == null) timing.firstByteMs = now();
      buf += dec.decode(value, { stream: true });
      let n; while ((n = buf.indexOf("\n")) >= 0) { handle(buf.slice(0,n)); buf = buf.slice(n+1); } }
    handle(buf);
  } catch (e) { throw fail(e.name === "AbortError" ? "skipped by you" : "stream dropped"); }
  timing.totalMs = now();
  if (error) throw fail(error);
  return { text, timing };
}
/* ---- rival turn playback ----
   The engine has already decided. This diffs unit state around each
   execution and shows explored moves and combat one at a time, nearest
   to the player first, capped so a big late turn cannot hold you hostage.
   Fast is a flicker, normal is readable, Skip waiting ends it at once. */
function snapshotUnits() {
  return new Map(st.units.map(u => [u.id, { x: u.x, y: u.y, hp: u.hp, civ: u.civ, type: u.type }]));
}
function playbackActions(before, events, civId) {
  if (!before) return [];
  const mine = E.civCities(st, 0).concat(E.civUnits(st, 0));
  const near = (x, y) => mine.length ? Math.min(...mine.map(m => Math.abs(m.x - x) + Math.abs(m.y - y))) : 99;
  const seen = (x, y) => st.explored[y * st.w + x];
  const acts = [];
  st.units.forEach(u => { const b = before.get(u.id);
    if (u.civ === civId && b && (b.x !== u.x || b.y !== u.y) && (seen(u.x, u.y) || seen(b.x, b.y)))
      acts.push({ kind: "move", from: b, to: { x: u.x, y: u.y }, type: u.type,
        color: E.CIVDEF[u.civ].color, d: near(u.x, u.y) }); });
  (events || []).filter(e => e.x != null && ["combat", "capture", "bad", "raider"].includes(e.kind) && seen(e.x, e.y))
    .forEach(e => acts.push({ kind: "combat", from: { x: e.x, y: e.y }, to: { x: e.x, y: e.y },
      text: e.kind === "capture" ? "TAKEN" : "HIT", color: "#c62f1d", d: near(e.x, e.y) - 4, event: e }));
  before.forEach((b, id) => { if (!st.units.some(u => u.id === id) && seen(b.x, b.y))
    acts.push({ kind: "combat", from: b, to: b, text: "DOWN", color: "#c62f1d", d: near(b.x, b.y) - 2 }); });
  const cap = settings.aiSpeed === "fast" ? 5 : settings.aiSpeed === "slow" ? 16 : 11;
  return acts.sort((a, b) => a.d - b.d).slice(0, cap);
}
async function playActions(acts) {
  if (!settings.playback || settings.reduced || !acts.length) return 0;
  const per = { fast: 40, normal: 240, slow: 520 }[settings.aiSpeed] || 240;
  let shown = 0;
  for (const a of acts) {
    if (playbackSkip) break;
    if (a.d <= 7) centreIfOff(a.to.x, a.to.y);   // camera only for action near you
    playbackGhost = a; drawMap();
    if (a.kind === "combat") { flash(a.to.x, a.to.y, a.text); sfx("hit"); }
    else sfx("step");
    shown++;
    await sleep(per);
  }
  playbackGhost = null; drawMap();
  return shown;
}
async function runEndTurn() {
  if (busy || st.over) return;
  busy = true; playbackSkip = false; rotateAutosaves();
  $("btn-end").disabled = true; $("btn-next").disabled = true;
  $("btn-skip-ai").classList.remove("hidden");
  const delay = { fast: 0, normal: 260, slow: 650 }[settings.aiSpeed] ?? 260; // fast pads nothing: engine time plus a flicker of playback
  let councilN = 0; const turnBefore = st.turn;
  try {
    await E.endTurn(st, {
      callModel,
      onThinking: (id, model, stage, category) => {
        if (stage !== "decision") councilN++;
        const t0 = Date.now(), n = councilN; activeTiming = null;
        const tick = () => { const el = Math.floor((Date.now() - t0) / 1000);
          $("thinking").textContent = "Council " + n + ": " + E.CIVDEF[id].leader + " (" + model +
          ") " + (stage === "decision" ? "is deciding " + (category || "orders") : "is answering the chat") + ", " + el + "s elapsed, " +
          (stage === "decision" ? Math.min(settings.timeout, 30) : settings.timeout) + "s of silence allowed" + (stage === "decision" ? ", warm" : ", cold load included") +
          ". " + (!activeTiming ? "Request sending." :
            "Request sent. First byte " + secs(activeTiming.firstByteMs) +
            (activeTiming.ollamaHeadersMs == null ? ", Ollama has not answered headers yet (usually model load)" : ", Ollama headers " + secs(activeTiming.ollamaHeadersMs)) +
            (activeTiming.firstTokenMs == null ? ", no first token yet." : ", first token " + secs(activeTiming.firstTokenMs) + ".")) +
          " The timer only aborts silence, it never delays a reply. Skip waiting hands the turn to the governor."; };
        $("thinking").classList.remove("hidden"); tick();
        clearInterval(thinkTimer); thinkTimer = setInterval(tick, 500);
        $("ai-progress").textContent = E.CIVDEF[id].name + " council...";
      },
      onChatPartial: (id, text) => {   // tokens go in the world chat itself,
        streamingChat = { civ: id, text: text.replace(/\s+/g, " ") }; // not a progress line
        const el = $("streaming-text");
        if (el) { el.textContent = streamingChat.text;
          const log = $("chat-log"); log.scrollTop = log.scrollHeight; }
        else renderChat();
        $("ai-progress").textContent = E.CIVDEF[id].leader + " is speaking, words in the chat."; },
      onSystem: async () => { streamingChat = null; clearInterval(thinkTimer); $("thinking").classList.add("hidden"); renderChat(); },
      onChat: async msg => {           // the line lands before any unit moves
        streamingChat = null; // final saved line replaces the live bubble, once
        clearInterval(thinkTimer); $("thinking").classList.add("hidden");
        renderChat(); sfx("chat");
        $("ai-progress").textContent = E.CIVDEF[msg.civ].leader + " spoke, their model words above. Due decisions next.";
        await sleep(delay);
      },
      onExecute: id => { turnSnapshot = snapshotUnits();
        $("ai-progress").textContent = E.CIVDEF[id].name + " is moving..."; },
      onWildStart: () => { turnSnapshot = snapshotUnits(); $("ai-progress").textContent = "THE HOLLOW is moving..."; },
      onWildDone: async events => {
        await playActions(playbackActions(turnSnapshot, events, E.WILD));
        events.filter(e => e.kind === "bad").forEach(e => notify(e.text));
        renderTop(); drawMap(); },
      onLeaderDone: async (id, r) => {
        streamingChat = null;
        $("thinking").classList.add("hidden");
        r.events.forEach(e => {
          if (e.kind === "capture") sfx("capture");
          if (e.kind === "war") sfx("war");
          if (["war", "capture", "peace"].includes(e.kind)) notify(e.text);
        });
        renderTop(); renderChat(); drawMap();
        await playActions(playbackActions(turnSnapshot, r.events, id));
        $("ai-progress").textContent = E.CIVDEF[id].name + " done.";
        await sleep(Math.floor(delay / 2));
      } });
  } catch (e) {
    notify("Turn hit a problem: " + e.message + ". Your turn start autosave is in Save.");
  } finally {
    busy = false; currentAbort = null; playbackGhost = null; streamingChat = null;
    $("btn-end").disabled = !!st.over; $("btn-next").disabled = false;
    $("btn-skip-ai").classList.add("hidden"); clearInterval(thinkTimer); $("thinking").classList.add("hidden");
    $("ai-progress").textContent = "";
  }
  const timed = [1, 2, 3].map(i => st.modelDebug && st.modelDebug[i])
    .filter(d => d && d.turn === turnBefore && d.chatMs != null);
  if (timed.length) $("ai-progress").textContent = "Turn " + turnBefore + " model time: " +
    timed.map(d => d.model + " chat " + (d.chatMs / 1000).toFixed(1) + "s" +
      (d.chatTiming ? " (first token " + (d.chatTiming.firstTokenMs == null ? "never" : secs(d.chatTiming.firstTokenMs)) +
        (d.chatTiming.loadMs == null ? "" : ", load " + secs(d.chatTiming.loadMs)) +
        (d.chatTiming.tokensPerSec == null ? "" : ", " + d.chatTiming.tokensPerSec.toFixed(1) + " tok/s") + ")" : "") +
      (d.decisionMs == null ? "" : ", decisions " + (d.decisionMs / 1000).toFixed(1) + "s")).join(" · ") +
    ". Full prompts in Relations.";
  sel = null; reachCache = []; undoStack = null; undoHistory = []; $("btn-undo").disabled = true; $("btn-undo").textContent = "Undo last move"; autosave(); renderAll(); sfx("turn");
  if (!settings.reduced && !st.over) {
    const b = $("turn-banner"); b.textContent = "TURN " + st.turn + " · " + E.ERAS[E.civEra(st, 0)].toUpperCase();
    b.classList.remove("hidden"); setTimeout(() => b.classList.add("hidden"), 900);
  }
  const offers = st.offers.filter(o => o.to === 0);
  if (offers.length) notify(E.CIVDEF[offers[0].from].leader + " offers peace. Relations panel has the buttons.");
  markNav();
  if (st.over) endScreen(); else processPopups();
}
function tryEndTurn() {
  if (busy || !st || st.over) return;
  const issues = [], r = E.civRates(st, 0);
  E.civCities(st, 0).forEach(c => { const y = E.cityYields(st, c);
    if (y.disorder) issues.push(c.name + " is in disorder, output halved");
    if (!c.queue) issues.push(c.name + " builds nothing");
    if (c.loyalty < 40) issues.push(c.name + " loyalty " + c.loyalty + ", it may flip"); });
  if (!st.civs[0].research && E.availableTechs(st, 0).length) issues.push("no research picked, science just banks");
  if (r.goldNet < 0) issues.push("losing " + (-r.goldNet) + " gold a turn" +
    (st.civs[0].gold + r.goldNet < 0 ? ", treasury breaks this turn and a unit disbands" : ""));
  const waiting = (st.tradeOffers || []).filter(o => o.to === 0);
  if (waiting.length) issues.push(waiting.length + " deal offer" + (waiting.length > 1 ? "s" : "") + " waiting on the bargaining table");
  const idle = E.civUnits(st, 0).filter(u => u.moves > 0 && !u.fortified && !u.skipped && !u.job && !u.automate);
  if (idle.length) issues.push(idle.length + " unit" + (idle.length > 1 ? "s" : "") + " can still move");
  if (settings.confirm && issues.length)
    confirmModal("END THE TURN?", issues.map(esc).join("<br>"), "End it anyway", runEndTurn);
  else runEndTurn();
}
function warmSelectedModels() {
  // Background and sequential. Heavy sets still preload the first
  // leader; cold models are named, never silently skipped.
  const plan = E.warmupPlan([1, 2, 3].map(i => st.models[i]), modelInfo);
  const cold = plan.skipped.length ? " Left cold: " + plan.skipped.map(x => x.model).join(", ") +
    " (" + plan.skipped[0].reason + "). They load when their leader first speaks, roughly 30 to 90s each if heavy on CPU." : "";
  const list = plan.preload.filter(m => !warmed.has(m));
  if (!list.length) { if (cold && !busy) $("ai-progress").textContent = "First leader already preloaded this session." + cold; return; }
  list.forEach(m => warmed.add(m));
  const t0 = Date.now(); let current = list[0];
  const tick = () => { if (!busy) $("ai-progress").textContent =
    "Preloading " + current + " in the background, " + Math.floor((Date.now()-t0)/1000) +
    "s elapsed. Play now; ending the turn early means the first council may finish the load." + cold; };
  tick(); const timer = setInterval(tick, 500);
  (async () => { const done = [], failed = [];
    for (const m of list) { current = m; tick(); const mt = Date.now();
      try { const r = await fetch("/api/warmup", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: m }) });
        if (!r.ok) throw new Error("warmup " + r.status);
        done.push(m + " warm in " + ((Date.now()-mt)/1000).toFixed(1) + "s");
      } catch (e) { failed.push(m); warmed.delete(m); }
    }
    clearInterval(timer);
    if (!busy) $("ai-progress").textContent =
      (done.length ? done.join(" · ") + "." : "") +
      (failed.length ? " Preload failed: " + failed.join(", ") + ". First council will try the load and show timings; check Ollama." : "") + cold;
  })();
}
function enterGame(state) {
  st = state; sel = null; reachCache = []; busy = false; streamingChat = null;
  settings.cadence = st.cadence;
  $("chat-to").innerHTML = '<option value="">Everyone</option>' +
    [1,2,3].map(i => `<option value="${i}">${esc(E.CIVDEF[i].leader)}</option>`).join("");
  show("game"); fitCamera();
  cam.t = Math.max(cam.t, 46);
  const cap = E.civCities(st, 0)[0];
  if (cap) centreOn(cap.x, cap.y);
  panelOpen = null; $("panel").classList.add("hidden");
  ["map-wrap", "advisor", "bottom"].forEach(id => $(id).classList.remove("hidden"));
  $("popup").classList.add("hidden"); $("popup")._shown = null;
  treeEra = null; tradeDraft = null; lastIntel = null;
  autosave(); renderAll(); markNav();
  $("btn-end").disabled = !!st.over;
  if (st.over) endScreen(); else { warmSelectedModels(); processPopups(); }
}

/* ---- input ---- */
function tileAtEvent(ev) {
  const r = $("map").getBoundingClientRect();   // correct at any canvas size
  const sx = (ev.clientX - r.left) * ($("map").width / r.width);
  const sy = (ev.clientY - r.top) * ($("map").height / r.height);
  return { x: Math.floor((sx - cam.ox) / cam.t), y: Math.floor((sy - cam.oy) / cam.t), sx, sy };
}
function clickTile(x, y) {
  if (!st || busy || x < 0 || y < 0 || x >= st.w || y >= st.h) return;
  const u = sel && sel.kind === "unit" ? st.units.find(a => a.id === sel.id) : null;
  if (u && u.civ === 0 && reachCache.some(r => r.x === x && r.y === y)) {
    snapshot(); const from = { x: u.x, y: u.y }, r = E.moveUnit(st, u, x, y);
    if (r.ok) {
      st.tutorial.moved = true; sfx(r.ruin ? "ruin" : "move");
      if (r.ruin) { notify("Old Relay ruin: " + r.ruin.text + "."); flash(x, y, "RUIN", "#d99a00"); }
      if (!settings.reduced) moveAnim = { id: u.id, from, t0: performance.now(), dur: 260 };
      sel = { kind: "unit", id: u.id, x, y }; refreshReach(); autosave(); renderAll(); return;
    }
  }
  if (u && u.civ === 0 && E.attackTargets(st, u).some(t => t.x === x && t.y === y)) {
    notify("Preview is in the panel. Press Attack there to commit."); renderSelection(); return;
  }
  const city = E.cityAt(st, x, y), unit = E.unitAt(st, x, y);
  const visible = E.visibleSet(st).has(y*st.w+x);
  if (city && unit && visible && sel && sel.x === x && sel.y === y)
    sel = sel.kind === "city" ? { kind: "unit", id: unit.id, x, y } : { kind: "city", id: city.id, x, y };
  else if (unit && visible) sel = { kind: "unit", id: unit.id, x, y };
  else if (city && st.explored[y*st.w+x]) sel = { kind: "city", id: city.id, x, y };
  else sel = { kind: "tile", x, y };
  sfx("select"); refreshReach(); renderSelection(); drawMap();
}
function bindInput() {
  const cv = $("map"); let drag = null;
  cv.addEventListener("pointerdown", ev => { drag = { x: ev.clientX, y: ev.clientY, ox: cam.ox, oy: cam.oy, moved: false }; });
  cv.addEventListener("pointermove", ev => {
    if (drag && Math.abs(ev.clientX - drag.x) + Math.abs(ev.clientY - drag.y) > 6) {
      drag.moved = true; cam.ox = drag.ox + ev.clientX - drag.x; cam.oy = drag.oy + ev.clientY - drag.y; drawMap();
    } else if (st) {
      const t = tileAtEvent(ev);
      if (t.x >= 0 && t.y >= 0 && t.x < st.w && t.y < st.h) cv.title = tileText(t.x, t.y);
    }
  });
  cv.addEventListener("pointerup", ev => {
    if (drag && !drag.moved) { const t = tileAtEvent(ev); clickTile(t.x, t.y); }
    drag = null;
  });
  cv.addEventListener("wheel", ev => {
    ev.preventDefault(); if (!st) return;
    const t = tileAtEvent(ev), old = cam.t;
    cam.t = Math.max(14, Math.min(72, Math.round(cam.t * (ev.deltaY < 0 ? 1.15 : 0.87))));
    cam.ox = Math.round(t.sx - (t.sx - cam.ox) * cam.t / old);
    cam.oy = Math.round(t.sy - (t.sy - cam.oy) * cam.t / old);
    drawMap();
  }, { passive: false });
  cv.addEventListener("dblclick", ev => {
    if (!st || busy) return;
    const t = tileAtEvent(ev), city = E.cityAt(st, t.x, t.y);
    if (city && city.civ === 0) openCity(city.id);
  });
  $("minimap").onclick = ev => {
    const r = $("minimap").getBoundingClientRect();
    centreOn(Math.floor((ev.clientX - r.left) / r.width * st.w),
             Math.floor((ev.clientY - r.top) / r.height * st.h));
  };
  window.addEventListener("resize", () => { if (st) drawMap(); });
  document.addEventListener("keydown", ev => {
    const typing = /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName);
    if (ev.key === "Escape") {
      if (busy) { playbackSkip = true; playbackGhost = null; if (currentAbort) currentAbort.abort(); return; }
      if (!$("modal").classList.contains("hidden")) { closeModal(); return; }
      if (panelOpen) { closePanel(); return; }
      if (!typing) { sel = null; reachCache = []; if (st) { renderSelection(); drawMap(); } }
      return;
    }
    if (typing || !st || $("screen-game").classList.contains("hidden")) return;
    if (!$("modal").classList.contains("hidden")) return;
    const k = ev.key.toLowerCase();
    // Screen keys work from the map and from any other screen.
    if (k === "t") { openTree(); return; }
    if (k === "a") { openAdvisors(); return; }
    if (k === "y") { openCity(); return; }
    if (k === "b") { openTrade(); return; }
    if (k === "g") { openGraphs(); return; }
    if (k === "i") { openArchive(); return; }
    if (k === "v") { openAdvisors("victory"); return; }
    if (panelOpen) return;
    if (ev.key.startsWith("Arrow")) {          // map cursor without a mouse
      ev.preventDefault();
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[ev.key];
      if (ev.shiftKey) { cam.ox -= d[0] * cam.t * 3; cam.oy -= d[1] * cam.t * 3; drawMap(); return; }
      const base = sel && sel.x != null ? sel : (E.civCities(st, 0)[0] || { x: 0, y: 0 });
      const nx = Math.max(0, Math.min(st.w - 1, base.x + d[0]));
      const ny = Math.max(0, Math.min(st.h - 1, base.y + d[1]));
      const city = E.cityAt(st, nx, ny), unit = E.unitAt(st, nx, ny);
      const vis2 = E.visibleSet(st).has(ny * st.w + nx);
      sel = unit && vis2 ? { kind: "unit", id: unit.id, x: nx, y: ny }
        : city && st.explored[ny * st.w + nx] ? { kind: "city", id: city.id, x: nx, y: ny }
        : { kind: "tile", x: nx, y: ny };
      refreshReach(); centreIfOff(nx, ny); renderSelection(); drawMap(); return;
    }
    if (k === "+" || k === "=") { cam.t = Math.min(72, Math.round(cam.t * 1.18)); drawMap(); return; }
    if (k === "-" || k === "_") { cam.t = Math.max(14, Math.round(cam.t * 0.85)); drawMap(); return; }
    if (k === "0") { fitCamera(); drawMap(); return; }
    if ((ev.key === "Enter" || ev.key === " ") &&
        document.activeElement && document.activeElement.tagName === "BUTTON") return; // let the button work
    if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); tryEndTurn(); }
    else if (k === "n") nextUnit();
    else if (k === "u") $("btn-undo").click();
    else if (k === "m") { settings.music = !settings.music; saveSettings();
      settings.music ? startMusic() : stopMusic(); notify("Music " + (settings.music ? "on" : "off") + "."); }
    else if (k === "h") { settingsReturn = "game"; show("help"); }
    else if (k === "c") { const c = E.civCities(st, 0)[0]; if (c) centreOn(c.x, c.y); }
    else if (k === "f" || k === "s") {
      const u = sel && sel.kind === "unit" ? st.units.find(a2 => a2.id === sel.id) : null;
      if (u && u.civ === 0 && !busy) {
        if (k === "f") { u.fortified = true; u.moves = 0; } else u.skipped = true;
        refreshReach(); autosave(); renderAll();
      }
    }
  });
  const send = () => {
    const text = $("chat-input").value.trim(); if (!text || !st) return;
    const to = $("chat-to").value === "" ? null : Number($("chat-to").value);
    const m = E.recordPlayerChat(st, text, to);
    $("chat-input").value = ""; sfx("chat"); autosave(); renderChat(); renderTop();
    if (m && m.to) notify(E.CIVDEF[m.to].leader + " will answer at their council, before they move.");
  };
  $("btn-chat-send").onclick = send;
  $("chat-input").addEventListener("keydown", ev => { if (ev.key === "Enter") send(); });
}

/* ---- wire up ---- */
function init() {
  applyTextSize();
  bindInput();
  $("btn-new").onclick = () => { sfx("select"); renderSetup(); show("setup"); };
  $("btn-how").onclick = () => { settingsReturn = "home"; show("help"); };
  $("btn-settings").onclick = () => { settingsReturn = "home"; renderSettings(); show("settings"); };
  $("btn-load").onclick = () => savesModal();
  $("btn-continue").onclick = () => {
    try { enterGame(E.deserialize(localStorage.getItem("empire-autosave"))); }
    catch (e) { notify(e.message); }
  };
  $("btn-setup-back").onclick = () => show("home");
  $("btn-help-back").onclick = () => show(settingsReturn);
  $("btn-settings-back").onclick = () => { show(settingsReturn); if (settingsReturn === "game") renderAll(); };
  $("btn-seed-random").onclick = () => { $("setup-seed").value = String(Math.floor(Math.random()*900000)+100000); };
  $("btn-refresh-models").onclick = () => refreshModels();
  $("btn-start").onclick = () => {
    const chosen = {};
    [1,2,3].forEach(i => { chosen[i] = $("model-" + i) ? $("model-" + i).value : ""; });
    localStorage.setItem("empire-models", JSON.stringify(chosen));
    settings.cadence = $("setup-cadence").value; saveSettings();
    const scenText = ($("setup-scenario") || {}).value || "";
    let scenario = null;
    if (scenText.trim()) { const v = E.validateScenario(scenText);
      if (!v.ok) { notify(v.why); sfx("error"); return; } scenario = v.scenario; }
    sfx("founded");
    enterGame(E.newGame({ size: $("setup-size").value, difficulty: $("setup-difficulty").value,
      length: $("setup-length").value, cadence: $("setup-cadence").value,
      wilds: $("setup-wilds") ? $("setup-wilds").value : "on",
      victories: { science: $("vic-science").checked, culture: $("vic-culture").checked,
        domination: $("vic-domination").checked, diplomacy: $("vic-diplomacy").checked },
      scenario, seed: $("setup-seed").value.trim(), models: chosen }));
  };
  $("btn-end").onclick = tryEndTurn;
  $("btn-undo").onclick = () => { if (!undoHistory.length || busy) return;
    st = E.deserialize(undoHistory.pop()); undoStack = undoHistory[undoHistory.length - 1] || null;
    $("btn-undo").disabled = !undoHistory.length;
    $("btn-undo").textContent = undoHistory.length ? "Undo (" + undoHistory.length + ")" : "Undo last move";
    sel = null; reachCache = []; autosave(); renderAll(); notify("Taken back. The rivals saw nothing."); };
  $("btn-next").onclick = nextUnit;
  $("btn-skip-ai").onclick = () => { playbackSkip = true; playbackGhost = null; if (currentAbort) currentAbort.abort(); };
  $("btn-tech").onclick = () => openTree();
  $("btn-advisors").onclick = () => openAdvisors();
  $("btn-city").onclick = () => openCity();
  $("btn-trade").onclick = () => openTrade();
  $("btn-graphs").onclick = () => openGraphs();
  $("btn-archive").onclick = () => openArchive();
  $("btn-panel-close").onclick = closePanel;
  $("btn-relations").onclick = relationsModal;
  $("btn-saves").onclick = savesModal;
  $("btn-events").onclick = () => modal("EVENTS",
    st.events.slice(-80).reverse().map(e =>
      `<div class="card-row"><p><b>T${e.turn}</b> ${esc(e.text)}
       ${e.x != null ? `<button data-jump="${e.x},${e.y}">Show</button>` : ""}</p></div>`).join("") ||
    "<p>Nothing yet.</p>"),
    $("modal-body").querySelectorAll("[data-jump]").forEach(b => b.onclick = () => {
      const [x, y] = b.dataset.jump.split(",").map(Number); closeModal(); centreOn(x, y); flash(x, y, "", "#d99a00");
    });
  $("btn-game-settings").onclick = () => { settingsReturn = "game"; renderSettings(); show("settings"); };
  $("btn-menu").onclick = () => { autosave(); localStorage.removeItem("empire-session"); show("home"); };
  window.addEventListener("beforeunload", () => localStorage.removeItem("empire-session"));
  $("btn-modal-close").onclick = closeModal;
  $("modal").addEventListener("click", ev => { if (ev.target === $("modal")) closeModal(); });
  show("home");
  refreshModels();
  // Ambient map life at about 6 frames a second. Sprites make a frame
  // cheap, and it pauses for reduced motion, panels, modals, hidden
  // tabs and rival playback, so it never fights the game for the CPU.
  setInterval(() => {
    if (!st || settings.reduced || document.hidden || panelOpen || busy) return;
    if ($("screen-game").classList.contains("hidden")) return;
    if (!$("modal").classList.contains("hidden")) return;
    drawMap();
  }, 170);
}
window.addEventListener("error", e => { const n = $("notif");
  if (n && st) notify("Something broke in the interface: " + e.message + ". Autosave has your game."); });
document.addEventListener("DOMContentLoaded", init);
