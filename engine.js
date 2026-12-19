"use strict";
/* ARTIFICIAL EMPIRE engine. All math, rules and state live here.
   A model may talk and pick from legal options. It never writes state.
   UMD: works in the browser (window.Empire) and in Node tests. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Empire = factory();
})(typeof self !== "undefined" ? self : this, function () {

const VERSION = 4; // v4: roads/rail links, Legends, victory toggles, scenarios. v2 and v3 migrate
const SIZES = { small: { w: 22, h: 16, label: "Small 22 x 16" },
                standard: { w: 28, h: 20, label: "Standard 28 x 20" },
                large: { w: 34, h: 24, label: "Large 34 x 24" } };
const LENGTHS = { quick: 50, standard: 70, long: 90 };
const DIFFICULTY = {
  settler:  { label: "Settler",  aiProd: 0.85, aiGold: 20, note: "Rivals produce 15% slower" },
  standard: { label: "Standard", aiProd: 1.0,  aiGold: 30, note: "Rivals play by the same numbers as you" },
  emperor:  { label: "Emperor",  aiProd: 1.2,  aiGold: 60, note: "Rivals produce 20% faster and start with 60 gold" } };
const CADENCE = { quiet: 4, normal: 2, chatty: 1 };
const TERRAIN = {
  water:  { name: "Water",  f: 0, p: 0, g: 0, pass: false, cost: 1,  def: 1 },
  plains: { name: "Plains", f: 2, p: 1, g: 1, pass: true,  cost: 1,  def: 1 },
  forest: { name: "Forest", f: 1, p: 2, g: 0, pass: true,  cost: 2,  def: 1.3 },
  hills:  { name: "Hills",  f: 1, p: 2, g: 0, pass: true,  cost: 2,  def: 1.4 },
  desert: { name: "Desert", f: 0, p: 1, g: 1, pass: true,  cost: 1,  def: 1 } };
/* g is commerce, split by the sliders. It is not gold until the tax share
   says so. Resource access is by borders (see civResources): at this map
   scale a road-to-capital rule mostly punished the AI for traffic jams,
   so roads pay in movement and commerce instead. */
const RESOURCES = {
  wheat:  { name: "Wheat",  kind: "bonus",     f: 2, p: 0, g: 0, note: "+2 food when worked" },
  iron:   { name: "Iron",   kind: "strategic", f: 0, p: 2, g: 0, note: "Strategic. Swordsmen need it in your borders" },
  horses: { name: "Horses", kind: "strategic", f: 1, p: 1, g: 0, note: "Strategic. Horsemen and Oath Riders need it" },
  coal:   { name: "Coal",   kind: "strategic", f: 0, p: 2, g: 1, note: "Strategic. Furnace units need it" },
  gold:   { name: "Gold",   kind: "luxury",    f: 0, p: 0, g: 3, note: "Luxury. +1 happy face, +3 commerce when worked" },
  gems:   { name: "Gems",   kind: "luxury",    f: 0, p: 1, g: 2, note: "Luxury. +1 happy face" },
  spice:  { name: "Spice",  kind: "luxury",    f: 1, p: 0, g: 2, note: "Luxury. +1 happy face" },
  silk:   { name: "Silk",   kind: "luxury",    f: 0, p: 0, g: 2, note: "Luxury. +1 happy face" } };
const ERAS = ["Founding Age", "Forge Age", "Signal Age"];
/* Era gate: know 6 of the 7 required Founding techs, then 5 of the 6
   required Forge techs. Optional techs never count, so skipping the sea
   or the shrines is a real bet. needs is the primary prerequisite (the
   old UI reads it), reqs is the full list. */
const ERA_GATE = [6, 5];
const TECHS = [
  { id: "agri",    name: "Agriculture",      era: 0, cost: 24, desc: "+1 food in every city. Farms" },
  { id: "mining",  name: "Mining",           era: 0, cost: 24, desc: "+1 production in every city. Mines" },
  { id: "archery", name: "Archery",          era: 0, cost: 34, desc: "Archer, strength 4, half retaliation" },
  { id: "bronze",  name: "Bronze Working",   era: 0, cost: 38, reqs: ["mining"], desc: "Spearman. War Council government" },
  { id: "writing", name: "Writing",          era: 0, cost: 44, desc: "Library. The Relay Beacon" },
  { id: "trade",   name: "Trade",            era: 0, cost: 48, reqs: ["writing"], desc: "Market. Deals and gold per turn" },
  { id: "horse",   name: "Horseback Riding", era: 0, cost: 52, reqs: ["agri"], desc: "Horseman, needs Horses" },
  { id: "rites",   name: "Shrine Keeping",   era: 0, cost: 30, optional: true, desc: "Shrine. The Harvest Rings" },
  { id: "sailing", name: "Sailing",          era: 0, cost: 42, optional: true, reqs: ["trade"], desc: "Galley and Harbor in coastal cities" },
  { id: "constr",  name: "Construction",     era: 1, cost: 110, reqs: ["mining"], desc: "Walls and Pike Guard, no resource needed" },
  { id: "iron",    name: "Iron Working",     era: 1, cost: 135, reqs: ["bronze"], desc: "Swordsman, needs Iron. The Furnace Choir" },
  { id: "law",     name: "Law Codes",        era: 1, cost: 120, reqs: ["writing"], desc: "Courthouse, Monument. First to it earns a free tech" },
  { id: "coinage", name: "Coinage",          era: 1, cost: 140, reqs: ["trade"], desc: "Ledger Compact government. The Ledger Vault" },
  { id: "engineer",name: "Engineering",      era: 1, cost: 165, reqs: ["constr", "mining"], desc: "Aqueduct, cities past population 6" },
  { id: "oath",    name: "Oath Lords",       era: 1, cost: 185, reqs: ["horse", "law"], desc: "Oath Rider, needs Horses. The Oath Hall" },
  { id: "siege",   name: "Siege Craft",      era: 1, cost: 140, optional: true, reqs: ["constr", "archery"], desc: "Catapult. Bombardment cannot kill" },
  { id: "highrites",name:"High Rites",       era: 1, cost: 145, optional: true, reqs: ["rites", "writing"], desc: "Temple. The Quiet Gardens" },
  { id: "press",   name: "Relay Press",      era: 2, cost: 290, reqs: ["law", "coinage"], desc: "University" },
  { id: "forges",  name: "Deep Forges",      era: 2, cost: 320, reqs: ["iron", "engineer"], desc: "Workshop, rail on your roads. Coal shows its worth" },
  { id: "finance", name: "Counting Houses",  era: 2, cost: 300, reqs: ["coinage"], desc: "Bank" },
  { id: "charts",  name: "Star Charts",      era: 2, cost: 270, reqs: ["writing", "trade"], desc: "Relay Ship. The Star Harbor" },
  { id: "industry",name: "Furnace Lines",    era: 2, cost: 430, reqs: ["forges", "coinage"], desc: "Furnace Guard and Cannon, need Coal" },
  { id: "signals", name: "Signal Towers",    era: 2, cost: 470, reqs: ["press", "engineer"], desc: "Relay Federation, the Relay Array, council votes" },
  { id: "quiet",   name: "Quiet Service",    era: 2, cost: 250, optional: true, reqs: ["law", "press"], desc: "Espionage missions run cheaper and safer" },
  { id: "stages",  name: "Grand Stages",     era: 2, cost: 250, optional: true, reqs: ["press"], desc: "Theatre. Culture at full volume" } ];
TECHS.forEach(t => { t.reqs = t.reqs || []; t.needs = t.reqs[0] || null; t.optional = !!t.optional; });
const GOVERNMENTS = {
  hearth:  { name: "Hearth Rule", corruption: 1.3, support: 4, police: 2, weariness: 0,
    desc: "Where everyone starts. Loyal, leaky, cheap army" },
  council: { name: "War Council", tech: "bronze", corruption: 1, support: 7, police: 3, weariness: 0,
    desc: "No war weariness, big free army, garrisons keep order" },
  ledger:  { name: "Ledger Compact", tech: "coinage", corruption: 0.65, support: 0, police: 0, weariness: 1, commerce: 3, supportCost: 2,
    desc: "+3 commerce a city, low corruption, wars get unpopular, armies cost double" },
  relay:   { name: "Relay Federation", tech: "signals", corruption: 0.5, flat: 0.12, support: 9, police: 1, weariness: 1, fastWorkers: true,
    desc: "Flat low corruption everywhere, fast workers, wide empires finally pay" } };
const UNITS = {
  settler:   { name: "Settler",   str: 0, move: 2, cost: 34, desc: "Founds a city, at least 4 tiles from any city" },
  worker:    { name: "Worker",    str: 0, move: 2, cost: 22, desc: "Roads, farms and mines. Worker turns are the real currency" },
  scout:     { name: "Scout",     str: 1, move: 3, cost: 14, sight: 3, desc: "Fast, sees far, folds in a fight" },
  warrior:   { name: "Warrior",   str: 3, move: 2, cost: 18, desc: "Strength 3" },
  archer:    { name: "Archer",    str: 4, move: 2, cost: 26, tech: "archery", desc: "Strength 4, half retaliation" },
  spearman:  { name: "Spearman",  str: 5, move: 2, cost: 32, tech: "bronze", desc: "Strength 5, +2 against mounted units" },
  horseman:  { name: "Horseman",  str: 6, move: 3, cost: 44, tech: "horse", res: "horses", mounted: true, desc: "Strength 6, move 3. Needs Horses" },
  pikeman:   { name: "Pike Guard",str: 7, move: 2, cost: 44, tech: "constr", desc: "Strength 7, no resource needed. The bad spawn insurance" },
  swordsman: { name: "Swordsman", str: 8, move: 2, cost: 52, tech: "iron", res: "iron", desc: "Strength 8. Needs Iron" },
  catapult:  { name: "Catapult",  str: 2, move: 2, cost: 46, tech: "siege", bombard: 6, range: 2, desc: "Bombards at range 2. Cannot kill, softens anything" },
  knight:    { name: "Oath Rider",str: 9, move: 3, cost: 64, tech: "oath", res: "horses", mounted: true, desc: "Strength 9, move 3, zone of control. Needs Horses" },
  galley:    { name: "Galley",    str: 4, move: 3, cost: 38, tech: "sailing", domain: "water", coastal: true, bombard: 4, range: 1, desc: "Coastal cities only. Explores and shells the shore" },
  ship:      { name: "Relay Ship",str: 7, move: 4, cost: 66, tech: "charts", domain: "water", coastal: true, bombard: 7, range: 2, desc: "Fast hull, real guns, still cannot take a city" },
  guard:     { name: "Furnace Guard", str: 11, move: 2, cost: 72, tech: "industry", res: "coal", desc: "Strength 11. Needs Coal" },
  cannon:    { name: "Furnace Cannon", str: 3, move: 2, cost: 68, tech: "industry", res: "coal", bombard: 9, range: 2, desc: "Bombard 9 at range 2. Needs Coal" },
  raider:    { name: "Hollow Raider", str: 3, move: 2, cost: 0, wild: true, desc: "Camp raider. Hunts civilians first, pillages cities, never holds one" },
  raiderRider:{ name: "Hollow Rider", str: 5, move: 3, cost: 0, wild: true, mounted: true, desc: "Late camp rider. Fast, and a real threat to a lone worker" } };
const UPGRADES = { warrior: "pikeman", spearman: "pikeman", archer: "pikeman",
  pikeman: "guard", swordsman: "guard", horseman: "knight", catapult: "cannon", galley: "ship" };
/* Wonders and national projects live in BUILDINGS on purpose: one item
   registry, so the build menu, queues, saves and the reference panel can
   never disagree. wonder: once in the world. national: once per civ.
   project: Relay Array part, three of them win the science race. */
const BUILDINGS = {
  granary:  { name: "Granary",  cost: 30, upkeep: 1, desc: "+2 food" },
  shrine:   { name: "Shrine",   cost: 26, upkeep: 1, tech: "rites", culture: 1, happy: 1, desc: "+1 culture, +1 happy face" },
  barracks: { name: "Barracks", cost: 32, upkeep: 1, desc: "New land units here start veteran" },
  library:  { name: "Library",  cost: 38, upkeep: 1, tech: "writing", culture: 1, desc: "+50% science here, +1 culture" },
  market:   { name: "Market",   cost: 38, upkeep: 1, tech: "trade", desc: "+50% tax and luxury here, luxuries count double past the second" },
  walls:    { name: "Walls",    cost: 42, upkeep: 1, tech: "constr", desc: "+3 city defense, +8 city HP" },
  monument: { name: "Monument", cost: 40, upkeep: 1, tech: "law", culture: 1, desc: "+1 culture, score" },
  courthouse:{ name: "Courthouse", cost: 44, upkeep: 1, tech: "law", desc: "Halves corruption and waste here" },
  harbor:   { name: "Harbor",   cost: 40, upkeep: 1, tech: "sailing", coastal: true, desc: "+1 food on water tiles, veteran ships" },
  aqueduct: { name: "Aqueduct", cost: 48, upkeep: 1, tech: "engineer", desc: "Grow past population 6 without a river" },
  temple:   { name: "Temple",   cost: 52, upkeep: 1, tech: "highrites", culture: 2, happy: 1, desc: "+2 culture, +1 happy face" },
  workshop: { name: "Workshop", cost: 54, upkeep: 2, tech: "forges", desc: "+3 production" },
  university:{ name: "University", cost: 62, upkeep: 2, tech: "press", culture: 1, desc: "+50% science here again" },
  bank:     { name: "Bank",     cost: 62, upkeep: 2, tech: "finance", desc: "+50% tax here again" },
  theatre:  { name: "Theatre",  cost: 56, upkeep: 2, tech: "stages", culture: 3, happy: 1, desc: "+3 culture, +1 happy face" },
  beacon:   { name: "The Relay Beacon", cost: 105, upkeep: 0, tech: "writing", wonder: true, culture: 2, expires: "press", desc: "Wonder. +4 science in this city, +2 culture" },
  harvest:  { name: "The Harvest Rings", cost: 100, upkeep: 0, tech: "rites", wonder: true, culture: 2, expires: "engineer", desc: "Wonder. +1 food in every city you own" },
  choir:    { name: "The Furnace Choir", cost: 140, upkeep: 0, tech: "iron", wonder: true, culture: 2, expires: "industry", desc: "Wonder. Every new land unit starts veteran" },
  vault:    { name: "The Ledger Vault", cost: 140, upkeep: 0, tech: "coinage", wonder: true, culture: 2, desc: "Wonder. Interest: +1 gold a turn per 40 banked, up to +6" },
  gardens:  { name: "The Quiet Gardens", cost: 135, upkeep: 0, tech: "highrites", wonder: true, culture: 3, desc: "Wonder. +1 happy face in every city you own" },
  oathhall: { name: "The Oath Hall", cost: 150, upkeep: 0, tech: "oath", wonder: true, culture: 2, desc: "Wonder. +7 free unit support" },
  starharbor:{ name: "The Star Harbor", cost: 145, upkeep: 0, tech: "charts", wonder: true, coastal: true, culture: 2, desc: "Wonder, coastal. +2 commerce in coastal cities, ships heal fast" },
  spire:    { name: "The Signal Spire", cost: 190, upkeep: 0, tech: "signals", wonder: true, culture: 3, desc: "Wonder. +2 science in every city, you may call council votes" },
  secondrelay:{ name: "Second Relay", cost: 80, upkeep: 0, tech: "law", national: true, culture: 1, desc: "National project, needs 4 cities. A second capital for corruption" },
  wararchive:{ name: "War Archive", cost: 70, upkeep: 0, tech: "law", national: true, culture: 1, desc: "National project, needs 3 battles won. Units promote faster" },
  countingcourt:{ name: "Counting Court", cost: 80, upkeep: 0, tech: "finance", national: true, culture: 1, desc: "National project, needs 3 markets. +4 gold a turn" },
  arraycore:{ name: "Relay Array Core", cost: 265, upkeep: 0, tech: "signals", project: true, desc: "Science project part 1 of 3. Parts go in different cities" },
  arraymast:{ name: "Relay Array Mast", cost: 265, upkeep: 0, tech: "signals", project: true, desc: "Science project part 2 of 3" },
  arrayvoice:{ name: "Relay Array Voice", cost: 265, upkeep: 0, tech: "signals", project: true, desc: "Science project part 3 of 3. All three wins" } };
const WONDERS = Object.keys(BUILDINGS).filter(k => BUILDINGS[k].wonder);
const PROJECTS = Object.keys(BUILDINGS).filter(k => BUILDINGS[k].project);
const SPECIALISTS = { scientist: { name: "Scientist", sci: 3 }, tax: { name: "Tax Collector", gold: 3 },
  entertainer: { name: "Entertainer", happy: 2 } };
const MISSIONS = {
  investigate: { name: "Investigate", desc: "See their cities, builds and treasury. Always works" },
  stealTech:   { name: "Steal a tech", desc: "About 60% of its research value in gold, if you get away" },
  sabotage:    { name: "Sabotage production", desc: "Burns the banked production in their strongest build" },
  stealPlans:  { name: "Steal maps and plans", desc: "Their map and army positions, on the record" } };
const CIVDEF = [
  { name: "PARKS", leader: "You", color: "#0e7c86", shape: "circle",
    bonus: "+1 science in every city", personality: "the human player" },
  { name: "VULKAN", leader: "General Vex", color: "#c62f1d", shape: "triangle",
    bonus: "Military units +2 HP",
    personality: "aggressive, blunt, expansionist, holds grudges, trash talks like a general who has already drawn the map" },
  { name: "ORCHARD", leader: "Sister Mira", color: "#2e7d46", shape: "leaf",
    bonus: "+1 food in every city",
    personality: "peaceful builder, dry wit, defends fiercely, remembers kindness and betrayal in equal measure" },
  { name: "BASALT", leader: "King Duro", color: "#d99a00", shape: "square",
    bonus: "+1 gold in every city, markets first",
    personality: "opportunist, loves gold, attacks weakness, bargains hard and gloats when paid" },
  { name: "THE HOLLOW", leader: "No one", color: "#2b2118", shape: "cross",
    bonus: "Camps and raiders, outside every empire", personality: "the wild continent" } ];
const WILD = 4; // camps and raiders. Not a civ: no cities, gold, deals or chat seat
const STANCES = ["expand", "military", "economy", "war"];
const DIPLOMACY = ["none", "declare_war", "offer_peace", "accept_peace", "reject_peace", "tribute"];
const CITY_NAMES = [
  ["Kira City", "Relay", "Duo Town", "Signal", "Orchard Gate", "North Loop"],
  ["Vulkan Prime", "Ashford", "Ember", "Cinder", "Red March", "Furnace"],
  ["Orchard", "Mira's Rest", "Bloom", "Grove", "Quiet Field", "Sunroot"],
  ["Basalt", "Duro's Keep", "Goldvein", "Stonewall", "Ledger", "Tollgate"] ];

/* ---- deterministic rng ---- */
function hashSeed(s) {
  s = String(s == null ? "" : s); let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0) || 123456789;
}
function rngNext(box) { // box.r is the state
  box.r = (box.r + 0x6D2B79F5) >>> 0; let t = box.r;
  t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
function rand(st) { const b = { r: st.rng }; const v = rngNext(b); st.rng = b.r; return v; }
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const man = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

/* ---- map ---- */
function genMap(w, h, box) {
  const map = Array.from({ length: w * h }, () => ({ t: "water", res: null, river: false, road: false, imp: null }));
  const idx = (x, y) => y * w + x, inB = (x, y) => x >= 0 && y >= 0 && x < w && y < h;
  // One connected landmass, grown outward from the centre. Connectivity is
  // true by construction, then checked by tests anyway.
  const target = Math.round(w * h * 0.64);
  const land = new Set([idx(w >> 1, h >> 1)]);
  let frontier = [idx(w >> 1, h >> 1)];
  let guard = 0;
  while (land.size < target && frontier.length && guard++ < 200000) {
    const i = Math.floor(rngNext(box) * frontier.length);
    const c = frontier[i], cx = c % w, cy = (c / w) | 0;
    const dirs = [[1,0],[-1,0],[0,1],[0,-1]].filter(() => rngNext(box) < 0.85);
    let grew = false;
    for (const [dx, dy] of dirs) {
      const x = cx + dx, y = cy + dy;
      if (!inB(x, y) || x === 0 || y === 0 || x === w - 1 || y === h - 1) continue;
      // Bias against a solid rectangle: crowded tiles grow less often.
      let n = 0; for (const [ax, ay] of [[1,0],[-1,0],[0,1],[0,-1]])
        if (inB(x + ax, y + ay) && land.has(idx(x + ax, y + ay))) n++;
      if (n >= 3 && rngNext(box) < 0.55) continue;
      if (!land.has(idx(x, y))) { land.add(idx(x, y)); frontier.push(idx(x, y)); grew = true; }
      if (land.size >= target) break;
    }
    if (!grew && rngNext(box) < 0.5) frontier.splice(i, 1);
  }
  for (const i of land) {
    const x = i % w, y = (i / w) | 0, r = rngNext(box);
    const dry = (x + y) / (w + h); // one drier corner, so the map has geography
    map[i].t = r < 0.16 ? "forest" : r < 0.27 ? "hills" : r < 0.27 + dry * 0.12 ? "desert" : "plains";
  }
  // Smooth single odd tiles a little, then resources.
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const c = map[idx(x, y)]; if (c.t === "water") continue;
    const ns = [[1,0],[-1,0],[0,1],[0,-1]].map(([dx, dy]) => map[idx(x + dx, y + dy)].t);
    if (ns.filter(t => t === "forest").length >= 2 && rngNext(box) < 0.4) c.t = "forest";
    if (ns.filter(t => t === "water").length >= 2 && c.t === "desert") c.t = "plains";
  }
  // Rivers: boolean tile flag, not edges. Same numbers (+1 commerce,
  // fresh water, +25% defense), none of the renderer pain. Each river
  // walks downhill-ish from inland toward water with a drunk step.
  const landArr = [...land];
  for (let r = 0; r < Math.max(3, Math.round(w / 7)); r++) {
    let c = landArr[Math.floor(rngNext(box) * landArr.length)];
    for (let step = 0; step < Math.max(w, h); step++) {
      map[c].river = true;
      if (map[c].t === "desert" && rngNext(box) < 0.6) map[c].t = "plains";
      const cx = c % w, cy = (c / w) | 0;
      const ns = [[1,0],[-1,0],[0,1],[0,-1]].map(([dx, dy]) => ({ x: cx + dx, y: cy + dy }))
        .filter(n => inB(n.x, n.y));
      if (ns.some(n => map[idx(n.x, n.y)].t === "water") && step > 3) break;
      const opts = ns.filter(n => map[idx(n.x, n.y)].t !== "water" && !map[idx(n.x, n.y)].river);
      if (!opts.length) break;
      opts.sort((a, b) => (Math.min(a.x, w - a.x, a.y, h - a.y) + rngNext(box) * 5) -
                          (Math.min(b.x, w - b.x, b.y, h - b.y) + rngNext(box) * 5));
      c = idx(opts[0].x, opts[0].y);
    }
  }
  for (const i of land) {
    const c = map[i], roll = rngNext(box);
    if (roll > 0.13) continue;
    const q = rngNext(box);
    c.res = c.t === "plains" ? (q < 0.42 ? "wheat" : q < 0.68 ? "horses" : q < 0.84 ? "spice" : "silk")
      : c.t === "hills" ? (q < 0.4 ? "iron" : q < 0.58 ? "coal" : q < 0.79 ? "gold" : "gems")
      : c.t === "desert" ? (q < 0.5 ? "gold" : q < 0.75 ? "spice" : "coal")
      : (q < 0.45 ? "iron" : q < 0.7 ? "silk" : "coal");
  }
  return map;
}
function siteScore(st, x, y) {
  let s = 0;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    if (!inB(st, x + dx, y + dy)) { s -= 2; continue; }
    const t = tile(st, x + dx, y + dy), T = TERRAIN[t.t];
    if (t.t === "water") { s -= 1; continue; }
    s += T.f * 2 + T.p * 1.6 + T.g + (t.river ? 2.5 : 0) +
      (t.res ? (RESOURCES[t.res].kind === "strategic" ? 7 : RESOURCES[t.res].kind === "luxury" ? 5 : 4) : 0);
  }
  return s;
}
function pickStarts(st, box) {
  const cands = [];
  for (let y = 3; y < st.h - 3; y++) for (let x = 3; x < st.w - 3; x++)
    if (tile(st, x, y).t !== "water" && tile(st, x, y).t !== "desert")
      cands.push({ x, y, s: siteScore(st, x, y) });
  cands.sort((a, b) => b.s - a.s);
  const pool = cands.slice(0, Math.max(40, cands.length >> 1));
  let best = null;
  for (let trial = 0; trial < 400; trial++) {
    const picked = [pool[Math.floor(rngNext(box) * pool.length)]];
    while (picked.length < 4) {
      let bc = null, bv = -1e9;
      for (let k = 0; k < 60; k++) {
        const c = pool[Math.floor(rngNext(box) * pool.length)];
        const d = Math.min(...picked.map(p => man(p, c)));
        const v = d * 6 + c.s * 0.35 + rngNext(box) * 4;
        if (v > bv) { bv = v; bc = c; }
      }
      picked.push(bc);
    }
    let minD = 99, tot = 0;
    for (let i = 0; i < 4; i++) { tot += picked[i].s;
      for (let j = i + 1; j < 4; j++) minD = Math.min(minD, man(picked[i], picked[j])); }
    const spread = Math.max(...picked.map(p => p.s)) - Math.min(...picked.map(p => p.s));
    const v = minD * 20 + tot * 0.3 - spread * 1.5;
    if (!best || v > best.v) best = { v, picked, minD };
  }
  return best.picked;
}

/* ---- state helpers ---- */
const inB = (st, x, y) => x >= 0 && y >= 0 && x < st.w && y < st.h;
const tile = (st, x, y) => st.map[y * st.w + x];
const unitAt = (st, x, y) => st.units.find(u => u.x === x && u.y === y) || null;
const cityAt = (st, x, y) => st.cities.find(c => c.x === x && c.y === y) || null;
const civCities = (st, id) => st.cities.filter(c => c.civ === id);
const civUnits = (st, id) => st.units.filter(u => u.civ === id);
const campAt = (st, x, y) => (st.camps || []).find(c => c.x === x && c.y === y) || null;
const ruinAt = (st, x, y) => (st.ruins || []).find(r => r.x === x && r.y === y) || null;
function borderRadius(city) { return (city.culture || 0) >= 80 ? 4 : (city.culture || 0) >= 25 ? 3 : 2; }
function ownerAt(st, x, y) {
  let best = null, bd = 99, bc = -1;
  for (const c of st.cities) { const d = Math.abs(c.x - x) + Math.abs(c.y - y);
    if (d <= borderRadius(c) && (d < bd || (d === bd && (c.culture || 0) > bc))) {
      bd = d; bc = c.culture || 0; best = c.civ; } }
  return best;
}
function isCoastal(st, x, y) {
  return [[1,0],[-1,0],[0,1],[0,-1]].some(([dx, dy]) =>
    inB(st, x + dx, y + dy) && tile(st, x + dx, y + dy).t === "water");
}
function pushPopup(st, kind, text, data) {
  st.popups = st.popups || [];
  const pop = { turn: st.turn, kind, text, data: data || {} };
  st.popups.push(pop); if (st.popups.length > 80) st.popups.splice(0, st.popups.length - 80);
  return pop;
}
function addChat(st, msg) {
  const m = Object.assign({ turn: st.turn, kind: "leader" }, msg);
  st.chat.push(m); if (st.chat.length > 400) st.chat.splice(0, st.chat.length - 400);
  return m;
}
function addEvent(st, text, kind, x, y) {
  const e = { turn: st.turn, text, kind: kind || "info", x: x == null ? null : x, y: y == null ? null : y };
  st.events.push(e); if (st.events.length > 300) st.events.splice(0, st.events.length - 300);
  return e;
}
function remember(st, from, to, kind, text, delta) {
  st.memory.push({ turn: st.turn, from, to, kind, text });
  if (st.memory.length > 200) st.memory.shift();
  if (delta && from !== to) {
    st.relations[from][to] = clamp(st.relations[from][to] + delta, -100, 100);
    st.relations[to][from] = clamp(st.relations[to][from] + delta, -100, 100);
  }
}
function trigger(st, civ, reason) { if (civ > 0) st.triggers[civ] = reason; }

/* Iteration 12: victory toggles and JSON scenarios. Conquest, score and
   losing your last city always stand, or a game could have no ending.
   A scenario is data, never code: every field is whitelisted and clamped,
   unknown fields are refused out loud instead of half applied. */
const TOGGLEABLE = ["science", "culture", "domination", "diplomacy"];
function cleanVictories(v) {
  const out = { science: true, culture: true, domination: true, diplomacy: true };
  if (Array.isArray(v)) TOGGLEABLE.forEach(k => { out[k] = v.includes(k); });
  else if (v && typeof v === "object") TOGGLEABLE.forEach(k => { if (k in v) out[k] = !!v[k]; });
  return out;
}
function validateScenario(raw) {
  let o = raw;
  if (typeof raw === "string") { try { o = JSON.parse(raw); } catch (e) { return { ok: false, why: "Scenario is not readable JSON." }; } }
  if (!o || typeof o !== "object" || Array.isArray(o)) return { ok: false, why: "Scenario must be a JSON object." };
  const allowed = ["name","seed","size","length","difficulty","wilds","victories","startingGold","rivalGold","startingTechs","bonusUnits","note"];
  const bad = Object.keys(o).filter(k => !allowed.includes(k));
  if (bad.length) return { ok: false, why: "Unknown scenario field: " + bad.join(", ") + ". Allowed: " + allowed.join(", ") + "." };
  if (o.size && !SIZES[o.size]) return { ok: false, why: "size must be small, standard or large." };
  if (o.length && !LENGTHS[o.length]) return { ok: false, why: "length must be quick, standard or long." };
  if (o.difficulty && !DIFFICULTY[o.difficulty]) return { ok: false, why: "difficulty must be settler, standard or emperor." };
  if (o.wilds && !["on","off"].includes(o.wilds)) return { ok: false, why: "wilds must be on or off." };
  const techs = o.startingTechs || [];
  if (!Array.isArray(techs) || techs.some(t => !TECHS.some(x => x.id === t)))
    return { ok: false, why: "startingTechs must be engine tech ids, for example agri, mining, writing." };
  const units = o.bonusUnits || [];
  if (!Array.isArray(units) || units.length > 6 || units.some(u => !UNITS[u] || UNITS[u].wild || UNITS[u].domain === "water"))
    return { ok: false, why: "bonusUnits: up to 6 land unit ids, for example worker, scout." };
  const num = (v, d) => v == null ? d : clamp(Math.round(Number(v) || 0), 0, 600);
  return { ok: true, scenario: { name: String(o.name || "Custom scenario").slice(0, 60),
    seed: o.seed == null ? null : String(o.seed).slice(0, 24), size: o.size || null,
    length: o.length || null, difficulty: o.difficulty || null, wilds: o.wilds || null,
    victories: o.victories == null ? null : cleanVictories(o.victories),
    startingGold: num(o.startingGold, null), rivalGold: num(o.rivalGold, null),
    startingTechs: [...new Set(techs)], bonusUnits: units.slice(),
    note: String(o.note || "").slice(0, 200) } };
}
function newGame(opts) {
  opts = opts || {};
  let scenario = null;
  if (opts.scenario) { const v = validateScenario(opts.scenario);
    if (!v.ok) throw new Error(v.why); scenario = v.scenario;
    ["seed","size","length","difficulty","wilds"].forEach(k => { if (scenario[k] != null) opts[k] = scenario[k]; });
    if (scenario.victories) opts.victories = scenario.victories; }
  const size = SIZES[opts.size] ? opts.size : "standard";
  const seed = opts.seed == null || opts.seed === "" ? String(Math.floor(Math.random() * 900000) + 100000) : String(opts.seed);
  const box = { r: hashSeed(seed) };
  const st = {
    version: VERSION, turn: 1, seed, size, w: SIZES[size].w, h: SIZES[size].h,
    length: LENGTHS[opts.length] ? opts.length : "standard",
    maxTurns: LENGTHS[opts.length] || 70,
    difficulty: DIFFICULTY[opts.difficulty] ? opts.difficulty : "standard",
    cadence: CADENCE[opts.cadence] ? opts.cadence : "normal",
    models: Object.assign({ 1: "", 2: "", 3: "" }, opts.models || {}),
    rng: hashSeed(seed + ":play"), uid: 1, map: [], civs: [], cities: [], units: [],
    chat: [], events: [], memory: [], offers: [], triggers: {}, lastConsult: {}, modelHealth: {},
    deals: [], tradeOffers: [], popups: [], history: [], wonders: {}, intel: {}, firsts: {},
    council: { lastTurn: -99, lastVote: null },
    relations: Array.from({ length: 5 }, () => [0, 0, 0, 0, 0]),
    wars: Array.from({ length: 5 }, () => [false, false, false, false, false]),
    camps: [], ruins: [], wilds: opts.wilds === "off" ? "off" : "on",
    victories: cleanVictories(opts.victories), scenario: scenario ? scenario.name : null,
    explored: [], over: null, stats: { wars: 0, captures: 0, founded: 0, trades: 0,
      tradeOffers: 0, wonders: 0, jobs: 0, govSwitches: 0, sliderMoves: 0, missions: 0,
      rushes: 0, flips: 0, bombards: 0, promotions: 0, dealsBroken: 0,
      campsCleared: 0, ruinsFound: 0, raidersKilled: 0, pillages: 0, rails: 0, citizenRushes: 0, legends: 0 },
    tutorial: { moved: false, built: false, researched: false, chatted: false, ended: false, dismissed: false },
    setup: { size, length: opts.length || "standard", difficulty: opts.difficulty || "standard",
             cadence: opts.cadence || "normal", wilds: opts.wilds === "off" ? "off" : "on",
             seed, models: Object.assign({}, opts.models || {}),
             victories: cleanVictories(opts.victories), scenario: scenario || null } };
  st.map = genMap(st.w, st.h, box);
  st.explored = new Array(st.w * st.h).fill(false);
  st.civs = CIVDEF.slice(0, 4).map((d, i) => ({ id: i, gold: i === 0 ? 30 : DIFFICULTY[st.difficulty].aiGold,
    techs: [], research: null, researchQueue: [], scienceBank: 0, stance: "expand",
    target: null, alive: true, fallbackNote: null, sliders: { sci: 60, lux: 10 },
    government: "hearth", anarchy: 0, weariness: 0, reputationUntil: 0, battlesWon: 0,
    spyCooldown: {}, lastTradeOffer: {}, eraSeen: 0, legends: 0, legendsEarned: 0 }));
  const starts = pickStarts(st, box);
  // Fairness floor: every start gets a luxury and one early strategic
  // within reach, or resource gating decides the game at spawn. The
  // contested copies are the ones worth a war.
  starts.forEach((s0, i) => {
    const near = [];
    for (let y = 1; y < st.h - 1; y++) for (let x = 1; x < st.w - 1; x++) {
      const t = tile(st, x, y), d = Math.abs(x - s0.x) + Math.abs(y - s0.y);
      if (t.t !== "water" && d >= 2 && d <= 5) near.push({ t, x, y, d }); }
    near.sort((a, b) => a.d - b.d);
    const place = (res, terrains) => {
      if (near.some(n => n.t.res === res)) return;
      const spot = near.find(n => !n.t.res && terrains.includes(n.t.t)) || near.find(n => !n.t.res);
      if (spot) spot.t.res = res; };
    place(["silk", "gems", "spice", "gold"][i], ["plains", "hills", "forest"]);
    place(i % 2 ? "iron" : "horses", i % 2 ? ["hills", "forest"] : ["plains"]);
    if (!near.some(n => n.t.river) && !tile(st, s0.x, s0.y).river) {
      const spot = near.find(n => n.d <= 3); if (spot) spot.t.river = true; }
  });
  starts.forEach((s, i) => {
    foundCity(st, i, s.x, s.y, true);
    spawnUnit(st, i, "warrior", s.x, s.y);
    spawnUnit(st, i, "settler", s.x, s.y);
    if (i > 0) st.triggers[i] = "opening";
  });
  st.cities.forEach(c => { c.pop = 2; });
  if (scenario) {
    if (scenario.startingGold != null) st.civs[0].gold = scenario.startingGold;
    if (scenario.rivalGold != null) st.civs.slice(1).forEach(c => { c.gold = scenario.rivalGold; });
    st.civs[0].techs = scenario.startingTechs.slice();
    const cap = st.cities[0];
    scenario.bonusUnits.forEach(u => spawnUnit(st, 0, u, cap.x, cap.y));
  }
  if (st.wilds !== "off") placeWilds(st, box, starts);
  updateFog(st); snapshotHistory(st);
  addChat(st, { kind: "system", text: (scenario ? scenario.name + ". " + (scenario.note ? scenario.note + " " : "") : "") +
    "Turn 1. Four empires, one continent. Talk to a rival by name, or let the map do the talking." });
  return st;
}

/* ---- the Hollow: camps, raiders and Old Relay ruins ----
   Original names and numbers. Camps sit well away from every start, send
   a raider on a slow clock, and pay gold when cleared. Raiders hunt
   civilians, then cities, and pillage instead of capturing: pressure on
   expansion, never a fifth empire. Ruins pay one fixed reward each. */
function placeWilds(st, box, starts) {
  const land = [];
  for (let y = 1; y < st.h - 1; y++) for (let x = 1; x < st.w - 1; x++)
    if (tile(st, x, y).t !== "water" && !cityAt(st, x, y) && !unitAt(st, x, y))
      land.push({ x, y, r: rngNext(box) });
  land.sort((a, b) => a.r - b.r);
  const base = st.size === "small" ? 2 : st.size === "large" ? 4 : 3;
  const wantCamps = Math.max(1, base + (st.difficulty === "emperor" ? 1 : st.difficulty === "settler" ? -1 : 0));
  for (const minStart of [7, 6, 5]) {
    for (const s of land) {
      if (st.camps.length >= wantCamps) break;
      if (starts.some(a => man(a, s) < minStart) || st.camps.some(c => man(c, s) < 6) || campAt(st, s.x, s.y)) continue;
      st.camps.push({ id: st.uid++, x: s.x, y: s.y, hp: 14, maxHp: 14,
        name: ["Ash Hollow", "Red Hollow", "Salt Hollow", "Pine Hollow", "Broken Hollow"][st.camps.length % 5],
        lastSpawn: 0 });
    }
    if (st.camps.length >= wantCamps) break;
  }
  const wantRuins = st.size === "small" ? 5 : st.size === "large" ? 8 : 6;
  for (const s of land.slice().reverse()) {
    if (st.ruins.length >= wantRuins) break;
    if (starts.some(a => man(a, s) < 4) || st.camps.some(c => man(c, s) < 3) ||
        st.ruins.some(r => man(r, s) < 4) || campAt(st, s.x, s.y)) continue;
    st.ruins.push({ id: st.uid++, x: s.x, y: s.y,
      reward: ["gold", "map", "tech", "unit"][st.ruins.length % 4] });
  }
  st.camps.forEach(c => spawnUnit(st, WILD, "raider", c.x, c.y));
}
function claimRuin(st, u, out) {
  out = out || [];
  if (!u || u.civ === WILD) return null;
  const r = ruinAt(st, u.x, u.y); if (!r) return null;
  st.ruins = st.ruins.filter(x => x !== r); st.stats.ruinsFound++;
  const civ = st.civs[u.civ]; let text, detail = {};
  if (r.reward === "tech") {
    const t = availableTechs(st, u.civ).filter(x => x.era === 0).sort((a, b) => a.cost - b.cost)[0];
    if (t) { learnTech(st, u.civ, t, out, false); text = "the ruin kept " + t.name; detail.tech = t.id; }
    else { civ.scienceBank += 35; text = "the ruin kept notes worth 35 science"; detail.science = 35; }
  } else if (r.reward === "map") {
    if (u.civ === 0) { let n = 0;
      for (let y = r.y - 5; y <= r.y + 5; y++) for (let x = r.x - 5; x <= r.x + 5; x++)
        if (inB(st, x, y) && Math.abs(x - r.x) + Math.abs(y - r.y) <= 5 && !st.explored[y * st.w + x]) {
          st.explored[y * st.w + x] = true; n++; }
      text = "a carved map opened " + n + " tiles"; detail.tiles = n;
    } else { civ.gold += 22; text = "the ruin kept trade maps worth 22 gold"; detail.gold = 22; }
  } else if (r.reward === "unit") {
    const got = spawnUnit(st, u.civ, civ.techs.length >= 3 ? "warrior" : "scout", r.x, r.y);
    if (got) { got.moves = 0; text = "a " + UNITS[got.type].name + " was already living there, and joined";
      detail.unit = got.type; }
    else { civ.gold += 30; text = "the ruin kept 30 gold"; detail.gold = 30; }
  } else { const g = 28 + Math.floor(rand(st) * 25); civ.gold += g;
    text = "the ruin kept " + g + " gold"; detail.gold = g; }
  out.push(addEvent(st, CIVDEF[u.civ].name + " opened an Old Relay ruin: " + text + ".", "ruin", r.x, r.y));
  if (u.civ === 0) pushPopup(st, "ruin", "Old Relay ruin: " + text + ".", { x: r.x, y: r.y });
  return Object.assign({ reward: r.reward, text, x: r.x, y: r.y }, detail);
}
function runWildTurn(st, out) {
  out = out || [];
  if (st.wilds === "off" || st.over) return out;
  const every = st.difficulty === "emperor" ? 6 : st.difficulty === "settler" ? 11 : 8;
  (st.camps || []).forEach(c => {
    c.hp = Math.min(c.maxHp, c.hp + 1);
    const mine = civUnits(st, WILD).filter(u => man(u, c) <= 5).length;
    if (st.turn >= 6 && st.turn - (c.lastSpawn || 0) >= every && mine < 2 &&
        civUnits(st, WILD).length < st.camps.length * 2 + 2) {
      const type = st.turn >= 32 && st.difficulty !== "settler" ? "raiderRider" : "raider";
      if (spawnUnit(st, WILD, type, c.x, c.y)) { c.lastSpawn = st.turn;
        out.push(addEvent(st, c.name + " sent out a " + UNITS[type].name + ".", "raider", c.x, c.y)); }
    }
  });
  for (const u of civUnits(st, WILD)) {
    if (!st.units.includes(u) || st.over) continue;
    u.moves = UNITS[u.type].move;
    const civs = st.units.filter(e => e.civ !== WILD && UNITS[e.type].domain !== "water");
    const civilians = civs.filter(e => UNITS[e.type].str === 0 && man(u, e) <= 7)
      .sort((a, b) => man(u, a) - man(u, b));
    const cities = st.cities.slice().sort((a, b) => man(u, a) - man(u, b));
    const hit = () => {
      const ts = attackTargets(st, u).filter(t => (t.city || t.unit).civ !== WILD);
      ts.sort((a, b) => (a.unit && UNITS[a.unit.type].str === 0 ? 0 : a.city ? 1 : 2) -
                         (b.unit && UNITS[b.unit.type].str === 0 ? 0 : b.city ? 1 : 2));
      // Do not feed a healthy garrison for free. Civilians and cities are the job.
      const t = ts.find(t => t.city || UNITS[t.unit.type].str === 0 || t.unit.hp <= 5);
      return t ? attack(st, u, t.x, t.y, out).ok : false;
    };
    if (hit()) continue;
    const goal = civilians[0] || (cities[0] && man(u, cities[0]) <= 9 ? cities[0] : null);
    if (goal) {
      const spots = [[1,0],[-1,0],[0,1],[0,-1]].map(([dx, dy]) => ({ x: goal.x + dx, y: goal.y + dy }))
        .filter(s => inB(st, s.x, s.y) && TERRAIN[tile(st, s.x, s.y).t].pass && !unitAt(st, s.x, s.y) && !campAt(st, s.x, s.y))
        .sort((a, b) => man(u, a) - man(u, b));
      if (spots.length) stepToward(st, u, spots[0].x, spots[0].y);
      if (st.units.includes(u) && u.moves >= 1) hit();
    } else u.fortified = true;
  }
  updateFog(st); checkEnd(st);
  return out;
}
function foundCity(st, civ, x, y, capital) {
  const n = st.cities.filter(c => c.civ === civ).length + (st.stats.foundedBy && st.stats.foundedBy[civ] || 0);
  st.stats.foundedBy = st.stats.foundedBy || [0, 0, 0, 0];
  const name = CITY_NAMES[civ][st.stats.foundedBy[civ] % CITY_NAMES[civ].length] +
    (st.stats.foundedBy[civ] >= CITY_NAMES[civ].length ? " " + (st.stats.foundedBy[civ] - CITY_NAMES[civ].length + 2) : "");
  st.stats.foundedBy[civ]++;
  const city = { id: st.uid++, civ, x, y, pop: 1, food: 0, prodBank: 0,
    queue: civ === 0 ? null : "warrior", queueList: [], buildings: [], hp: 24,
    capital: !!capital, name, culture: 0, specialists: { scientist: 0, tax: 0, entertainer: 0 },
    worked: null, disorder: false, loyalty: 100, foreignCiv: null, anger: 0, foundedTurn: st.turn };
  st.cities.push(city); st.stats.founded++;
  return city;
}
function ownsBuilding(st, id, b) { return civCities(st, id).some(c => c.buildings.includes(b)); }
/* Obsolescence, lean: three early wonders stop paying their effect at a
   named tech the OWNER learns. The stones, culture and score stay. */
function wonderActive(st, id, b) {
  if (!ownsBuilding(st, id, b)) return false;
  const ex = BUILDINGS[b] && BUILDINGS[b].expires;
  return !(ex && st.civs[id].techs.includes(ex));
}
/* Road connection: a real path of road or rail tiles (your own city tiles
   count as joints) from this city to a seat, capital or Second Relay.
   Connected non capitals get +1 commerce and 25% less corruption. (First sims at +2 and 30% sped the whole tech tree by five turns.) */
function cityConnected(st, city) {
  const mine = civCities(st, city.civ);
  const seats = mine.filter(c => c.capital || c.buildings.includes("secondrelay"));
  if (!seats.length || seats.includes(city)) return seats.includes(city);
  const cityTiles = new Set(mine.map(c => c.y * st.w + c.x));
  const goal = new Set(seats.map(c => c.y * st.w + c.x));
  const seen = new Set([city.y * st.w + city.x]), q = [{ x: city.x, y: city.y }];
  while (q.length) {
    const c = q.shift();
    if (goal.has(c.y * st.w + c.x) && !(c.x === city.x && c.y === city.y)) return true;
    for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const x = c.x + dx, y = c.y + dy; if (!inB(st, x, y)) continue;
      const i = y * st.w + x, t = st.map[i];
      if (seen.has(i) || !(t.road || t.rail || cityTiles.has(i))) continue;
      seen.add(i); q.push({ x, y });
    }
  }
  return false;
}
function startLevel(st, civ, type, city) {
  if (UNITS[type].str === 0) return 0;
  if (UNITS[type].domain === "water") return city && city.buildings.includes("harbor") ? 1 : 0;
  return (city && city.buildings.includes("barracks")) || wonderActive(st, civ, "choir") ? 1 : 0;
}
function maxHpUnit(st, civ, type, city) {
  return 10 + (civ === 1 && UNITS[type].str > 0 ? 2 : 0) + startLevel(st, civ, type, city) * 2;
}
function unitLevel(u) { return u.level || 0; }
function passableFor(st, type, x, y) {
  const water = tile(st, x, y).t === "water";
  return UNITS[type].domain === "water" ? water : !water;
}
function nearestFree(st, x, y, type) {
  const seen = new Set([x + "," + y]), q = [{ x, y }];
  while (q.length) {
    const c = q.shift();
    if (inB(st, c.x, c.y) && (type ? passableFor(st, type, c.x, c.y) : TERRAIN[tile(st, c.x, c.y).t].pass) && !unitAt(st, c.x, c.y)) return c;
    for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const n = { x: c.x + dx, y: c.y + dy }, k = n.x + "," + n.y;
      if (inB(st, n.x, n.y) && !seen.has(k)) { seen.add(k); q.push(n); }
    }
  }
  return null;
}
function spawnUnit(st, civ, type, x, y, city) {
  const spot = nearestFree(st, x, y, type); if (!spot) return null;
  const hp = maxHpUnit(st, civ, type, city);
  const u = { id: st.uid++, civ, type, x: spot.x, y: spot.y, hp, maxHp: hp,
    moves: UNITS[type].move, fortified: false, skipped: false, xp: 0,
    level: startLevel(st, civ, type, city), job: null, automate: false, zocTurn: 0 };
  st.units.push(u); return u;
}
function visibleSet(st) {
  const vis = new Set();
  const add = (x, y, r) => { for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++)
    if (Math.abs(dx) + Math.abs(dy) <= r && inB(st, x + dx, y + dy)) vis.add((y + dy) * st.w + x + dx); };
  civUnits(st, 0).forEach(u => add(u.x, u.y, UNITS[u.type].sight || 2));
  civCities(st, 0).forEach(c => add(c.x, c.y, 3));
  return vis;
}
function updateFog(st) { visibleSet(st).forEach(i => { st.explored[i] = true; }); }

/* ---- economy ----
   Commerce is the one stream. Corruption takes a share, the sliders split
   the rest into science, luxury and tax, buildings multiply their stream,
   specialists add flat and ignore corruption. Production loses the same
   share to waste. That single loop is most of the depth. */
function tileYield(st, x, y, city) {
  const t = tile(st, x, y);
  if (t.t === "water") {
    if (![[1,0],[-1,0],[0,1],[0,-1]].some(([dx, dy]) =>
        inB(st, x + dx, y + dy) && tile(st, x + dx, y + dy).t !== "water"))
      return { f: 0, p: 0, g: 0 };
    return { f: 1 + (city && city.buildings.includes("harbor") ? 1 : 0), p: 0, g: 2 };
  }
  const T = TERRAIN[t.t], R = t.res ? RESOURCES[t.res] : { f: 0, p: 0, g: 0 };
  return { f: T.f + R.f + (t.imp === "farm" ? 1 : 0),
    p: T.p + R.p + (t.imp === "mine" ? (t.t === "hills" ? 2 : 1) : 0),
    g: T.g + R.g + (t.river ? 1 : 0) + (t.road ? 1 : 0) };
}
function civResources(st, id) {
  const counts = {}, seen = new Set();
  for (const c of civCities(st, id)) {
    const r = borderRadius(c);
    for (let y = Math.max(0, c.y - r); y <= Math.min(st.h - 1, c.y + r); y++)
      for (let x = Math.max(0, c.x - r); x <= Math.min(st.w - 1, c.x + r); x++) {
        const i = y * st.w + x, t = st.map[i];
        if (!t.res || seen.has(i) || ownerAt(st, x, y) !== id) continue;
        seen.add(i); counts[t.res] = (counts[t.res] || 0) + 1;
      }
  }
  const traded = [];
  for (const d of st.deals || []) {
    if (d.to === id) (d.offer.resources || []).forEach(r => { counts[r] = (counts[r] || 0) + 1; traded.push(r); });
    if (d.from === id) (d.ask.resources || []).forEach(r => { counts[r] = (counts[r] || 0) + 1; traded.push(r); });
  }
  const access = Object.keys(counts);
  return { counts, access, traded,
    surplus: access.filter(r => counts[r] >= 2 && RESOURCES[r].kind !== "bonus"),
    luxuries: access.filter(r => RESOURCES[r].kind === "luxury"),
    strategic: access.filter(r => RESOURCES[r].kind === "strategic") };
}
function culturePerTurn(st, city) {
  return (city.capital ? 1 : 0) +
    city.buildings.reduce((a, b) => a + (BUILDINGS[b].culture || 0), 0);
}
function civCulture(st, id) { return civCities(st, id).reduce((a, c) => a + (c.culture || 0), 0); }
function corruptionShare(st, city) {
  const civ = st.civs[city.civ], gov = GOVERNMENTS[civ.government] || GOVERNMENTS.hearth;
  const cities = civCities(st, city.civ);
  const seats = cities.filter(c => c.capital || c.buildings.includes("secondrelay"));
  if (city.capital || city.buildings.includes("secondrelay")) return 0;
  if (gov.flat != null) return city.buildings.includes("courthouse") ? gov.flat / 2 : gov.flat;
  const dist = seats.length ? Math.min(...seats.map(c => man(c, city))) : 6;
  const rank = cities.slice().sort((a, b) =>
    (seats.length ? Math.min(...seats.map(c => man(c, a))) : 0) -
    (seats.length ? Math.min(...seats.map(c => man(c, b))) : 0)).indexOf(city);
  let share = Math.min(0.55, (dist * 0.02 + Math.max(0, rank - 3) * 0.05) * gov.corruption);
  if (cityConnected(st, city)) share *= 0.75; // the road to the capital is an audit trail
  if (city.buildings.includes("courthouse")) share /= 2;
  return share;
}
function workableTiles(st, city) {
  const out = [];
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
    if ((!dx && !dy) || Math.abs(dx) + Math.abs(dy) > 2) continue;
    const x = city.x + dx, y = city.y + dy;
    if (!inB(st, x, y)) continue;
    const o = ownerAt(st, x, y);
    if (o !== city.civ) continue;
    const yv = tileYield(st, x, y, city);
    if (yv.f + yv.p + yv.g > 0) out.push({ x, y, yield: yv });
  }
  return out;
}
function specialistCount(city) {
  const sp = city.specialists || {};
  return (sp.scientist || 0) + (sp.tax || 0) + (sp.entertainer || 0);
}
function workedTiles(st, city) {
  const workers = Math.max(0, city.pop - specialistCount(city));
  const legal = workableTiles(st, city);
  if (city.worked && city.worked.length) {
    const picked = city.worked.map(w => legal.find(t => t.x === w.x && t.y === w.y)).filter(Boolean);
    const rest = legal.filter(t => !picked.includes(t))
      .sort((a, b) => (b.yield.f * 1.3 + b.yield.p * 1.2 + b.yield.g) - (a.yield.f * 1.3 + a.yield.p * 1.2 + a.yield.g));
    return picked.concat(rest).slice(0, workers);
  }
  return legal.sort((a, b) =>
    (b.yield.f * 1.3 + b.yield.p * 1.2 + b.yield.g) -
    (a.yield.f * 1.3 + a.yield.p * 1.2 + a.yield.g)).slice(0, workers);
}
function setWorkedTiles(st, city, list) {
  if (!list) { city.worked = null; return { ok: true, worked: workedTiles(st, city) }; }
  const legal = workableTiles(st, city);
  const clean = [];
  for (const w of list) if (legal.some(t => t.x === w.x && t.y === w.y) &&
      !clean.some(t => t.x === w.x && t.y === w.y)) clean.push({ x: w.x, y: w.y });
  city.worked = clean.slice(0, city.pop);
  return { ok: true, worked: workedTiles(st, city) };
}
function setSpecialists(st, city, sp) {
  const next = { scientist: 0, tax: 0, entertainer: 0 };
  let room = Math.max(0, city.pop - 1); // somebody always works a tile
  for (const k of Object.keys(next)) {
    next[k] = clamp(Math.floor((sp && sp[k]) || 0), 0, room); room -= next[k];
  }
  city.specialists = next;
  return { ok: true, specialists: next };
}
function setSliders(st, id, sci, lux) {
  const civ = st.civs[id];
  sci = clamp(Math.round(sci / 10) * 10, 0, 100);
  lux = clamp(Math.round(lux / 10) * 10, 0, 100 - sci);
  if (civ.sliders.sci !== sci || civ.sliders.lux !== lux) st.stats.sliderMoves++;
  civ.sliders = { sci, lux };
  return { ok: true, sliders: { sci, lux, tax: 100 - sci - lux } };
}
function setGovernment(st, id, govId, out) {
  out = out || [];
  const civ = st.civs[id], gov = GOVERNMENTS[govId];
  if (!gov) return { ok: false, why: "Unknown government" };
  if (civ.government === govId) return { ok: false, why: "Already " + gov.name };
  if (gov.tech && !civ.techs.includes(gov.tech))
    return { ok: false, why: "Needs " + TECHS.find(t => t.id === gov.tech).name };
  civ.government = govId; civ.anarchy = 1; st.stats.govSwitches++;
  out.push(addEvent(st, CIVDEF[id].name + " is in anarchy, becoming " + gov.name +
    ". No taxes or research this turn.", "info"));
  if (id === 0) pushPopup(st, "government", "Anarchy. " + gov.name + " takes hold next turn.", { government: govId });
  return { ok: true, government: govId, anarchy: 1 };
}
function cityHappiness(st, city, luxCommerce, res) {
  const civ = st.civs[city.civ], gov = GOVERNMENTS[civ.government] || GOVERNMENTS.hearth;
  res = res || civResources(st, city.civ);
  const luxCount = res.luxuries.length;
  // Marketplace table, short game version: 1, 2, 4, 6 happy faces.
  const luxHappy = city.buildings.includes("market")
    ? [0, 1, 2, 4, 6][Math.min(4, luxCount)] : luxCount;
  const garrison = st.units.filter(u => u.civ === city.civ && UNITS[u.type].str > 0 &&
    Math.abs(u.x - city.x) + Math.abs(u.y - city.y) <= 1).length;
  const happy = 3 + luxHappy + Math.floor((luxCommerce || 0) / 2) +
    city.buildings.reduce((a, b) => a + (BUILDINGS[b].happy || 0), 0) +
    (wonderActive(st, city.civ, "gardens") ? 1 : 0) +
    Math.min(gov.police || 0, garrison) +
    ((city.specialists || {}).entertainer || 0) * 2;
  const unhappy = city.pop + (city.anger > 0 ? 1 : 0) +
    (gov.weariness ? Math.floor((civ.weariness || 0) / 10) : 0) +
    (city.foreignCiv != null && city.foreignCiv !== city.civ ? 1 : 0) +
    (city.rushAnger || []).filter(t => t > st.turn).length;
  return { happy, unhappy, disorder: unhappy > happy, luxuries: luxCount, garrison };
}
function cityYields(st, city) {
  const civ = st.civs[city.civ], gov = GOVERNMENTS[civ.government] || GOVERNMENTS.hearth;
  const res = civResources(st, city.civ);
  let f = 2, p = 2, commerce = 3 + (city.capital ? 2 : 0) + (gov.commerce || 0);
  const worked = workedTiles(st, city);
  worked.forEach(t => { f += t.yield.f; p += t.yield.p; commerce += t.yield.g; });
  const c = tileYield(st, city.x, city.y, city);
  f += Math.min(1, c.f); p += Math.min(1, c.p); commerce += Math.min(2, c.g);
  if (civ.techs.includes("agri")) f += 1;
  if (civ.techs.includes("mining")) p += 1;
  if (civ.techs.includes("trade")) commerce += 1;
  if (civ.techs.includes("signals")) commerce += 1;
  if (city.civ === 2) f += 1;
  if (city.buildings.includes("granary")) f += 2;
  if (wonderActive(st, city.civ, "harvest")) f += 1;
  if (city.buildings.includes("workshop")) p += 3;
  if (isCoastal(st, city.x, city.y) && wonderActive(st, city.civ, "starharbor")) commerce += 2;
  const connected = cityConnected(st, city);
  if (connected && !city.capital) commerce += 1;
  const share = corruptionShare(st, city);
  const corruption = Math.floor(commerce * share), waste = Math.floor(p * share);
  commerce -= corruption; p = Math.max(1, p - waste);
  const sliders = civ.sliders || { sci: 60, lux: 10 };
  let sci = Math.round(commerce * sliders.sci / 100);
  const lux = Math.round(commerce * sliders.lux / 100);
  let gold = Math.max(0, commerce - sci - lux);
  if (city.buildings.includes("library")) sci += Math.max(1, Math.round(sci * 0.5));
  if (city.buildings.includes("university")) sci += Math.max(1, Math.round(sci * 0.5));
  if (city.buildings.includes("market")) gold += Math.max(1, Math.round(gold * 0.5));
  if (city.buildings.includes("bank")) gold += Math.max(1, Math.round(gold * 0.5));
  if (city.buildings.includes("beacon") && wonderActive(st, city.civ, "beacon")) sci += 4;
  if (wonderActive(st, city.civ, "spire")) sci += 2;
  if (city.civ === 0) sci += 1;
  if (city.civ === 3) gold += 1;
  const sp = city.specialists || {};
  sci += (sp.scientist || 0) * 3; gold += (sp.tax || 0) * 3;
  const mood = cityHappiness(st, city, lux + (city.buildings.includes("market") ? Math.round(lux * 0.5) : 0), res);
  if (mood.disorder) { p = Math.max(1, Math.ceil(p / 2)); sci = Math.ceil(sci / 2); gold = Math.ceil(gold / 2); }
  if (city.civ > 0) p = Math.max(1, Math.round(p * DIFFICULTY[st.difficulty].aiProd));
  if (civ.anarchy > 0) { sci = 0; gold = 0; }
  return { food: f, prod: p, sci, gold, foodNet: f - city.pop * 2, commerce,
    luxury: lux, corruption, waste, corruptionShare: share, culture: culturePerTurn(st, city),
    happy: mood.happy, unhappy: mood.unhappy, disorder: mood.disorder, luxuries: mood.luxuries,
    upkeep: city.buildings.reduce((a, b) => a + (BUILDINGS[b].upkeep || 0), 0), worked, connected };
}
function dealGoldPerTurn(st, id) {
  let net = 0;
  for (const d of st.deals || []) {
    if (d.from === id) net += (d.ask.gpt || 0) - (d.offer.gpt || 0);
    if (d.to === id) net += (d.offer.gpt || 0) - (d.ask.gpt || 0);
  }
  return net;
}
function civRates(st, id) {
  const civ = st.civs[id], gov = GOVERNMENTS[civ.government] || GOVERNMENTS.hearth;
  const r = { gold: 0, sci: 0, upkeep: 0, commerce: 0, culture: 0, corruption: 0,
    buildingUpkeep: 0, unitSupport: 0, deals: dealGoldPerTurn(st, id), disorder: 0 };
  civCities(st, id).forEach(c => { const y = cityYields(st, c);
    r.gold += y.gold; r.sci += y.sci; r.commerce += y.commerce; r.culture += y.culture;
    r.corruption += y.corruption; r.buildingUpkeep += y.upkeep; if (y.disorder) r.disorder++; });
  if (wonderActive(st, id, "vault")) r.gold += Math.min(6, Math.floor(Math.max(0, civ.gold) / 40));
  if (ownsBuilding(st, id, "countingcourt")) r.gold += 4;
  const units = civUnits(st, id);
  r.freeSupport = civCities(st, id).length * 2 + (gov.support || 0) +
    (wonderActive(st, id, "oathhall") ? 7 : 0);
  r.unitSupport = Math.max(0, units.length - r.freeSupport) * (gov.supportCost || 1);
  r.upkeep = r.buildingUpkeep + r.unitSupport;
  r.goldNet = r.gold - r.upkeep + r.deals;
  return r;
}
function itemDef(id) { return UNITS[id] || BUILDINGS[id] || null; }
/* Iteration 11: Array parts scale with game length like techs do. They did
   not, so a quick game asked for three unscaled production parts after Signal
   Towers landed near turn 46 of 50, and science simply could not happen.
   Standard is unchanged. Everything else keeps its printed cost. */
function itemCost(st, id) {
  const d = itemDef(id); if (!d) return null;
  return d.project ? Math.round(d.cost * Math.pow(st.maxTurns / 70, 1.4)) : d.cost;
}
function wonderOwner(st, id) {
  for (const c of st.cities) if (c.buildings.includes(id)) return { civ: c.civ, city: c };
  return null;
}
function canBuild(st, city, id) {
  const d = itemDef(id); if (!d) return { ok: false, why: "Unknown" };
  if (d.wild) return { ok: false, why: "The Hollow does not take orders" };
  if (BUILDINGS[id] && city.buildings.includes(id)) return { ok: false, why: "Already built" };
  if (d.tech && !st.civs[city.civ].techs.includes(d.tech))
    return { ok: false, why: "Needs " + TECHS.find(t => t.id === d.tech).name };
  if (d.wonder && wonderOwner(st, id))
    return { ok: false, why: CIVDEF[wonderOwner(st, id).civ].name + " already built it" };
  if ((d.national || d.project) && ownsBuilding(st, city.civ, id))
    return { ok: false, why: "Your empire already has one" };
  if (d.project && city.buildings.some(b => BUILDINGS[b].project))
    return { ok: false, why: "Array parts go in different cities" };
  if (id === "secondrelay" && civCities(st, city.civ).length < 4) return { ok: false, why: "Needs 4 cities" };
  if (id === "wararchive" && (st.civs[city.civ].battlesWon || 0) < 3) return { ok: false, why: "Needs 3 battles won" };
  if (id === "countingcourt" && civCities(st, city.civ).filter(c => c.buildings.includes("market")).length < 3)
    return { ok: false, why: "Needs 3 markets" };
  if (d.coastal && !isCoastal(st, city.x, city.y)) return { ok: false, why: "Coastal cities only" };
  if (d.res && !civResources(st, city.civ).access.includes(d.res))
    return { ok: false, why: "Needs " + RESOURCES[d.res].name + " in your borders or by trade" };
  if (id === "settler" && city.pop < 2) return { ok: false, why: "Needs population 2" };
  return { ok: true };
}
function productionQueue(st, city) {
  return (city.queue ? [city.queue] : []).concat(city.queueList || []);
}
function setProduction(st, city, id) {
  if (!id) { city.queue = null; city.queueList = []; return { ok: true }; }
  const can = canBuild(st, city, id); if (!can.ok) return can;
  city.queue = id; noteWonderRace(st, city, []);
  return { ok: true, queue: productionQueue(st, city) };
}
function queueProduction(st, city, id) {
  const can = canBuild(st, city, id); if (!can.ok) return can;
  city.queueList = city.queueList || [];
  if (!city.queue) city.queue = id;
  else if (city.queueList.length < 6) city.queueList.push(id);
  else return { ok: false, why: "Queue is full" };
  noteWonderRace(st, city, []);
  return { ok: true, queue: productionQueue(st, city) };
}
function rushCost(st, city) {
  if (!city.queue) return null;
  const d = itemDef(city.queue);
  if (d.wonder || d.project) return null;
  return Math.max(0, itemCost(st, city.queue) - city.prodBank) * 3 * (city.prodBank <= 0 ? 2 : 1);
}
function rushProduction(st, city, out) {
  out = out || [];
  const cost = rushCost(st, city);
  if (cost == null) return { ok: false, why: city.queue ? "Wonders and Array parts cannot be bought" : "Nothing in production" };
  if (st.civs[city.civ].gold < cost) return { ok: false, why: "Needs " + cost + " gold" };
  st.civs[city.civ].gold -= cost; city.prodBank = itemCost(st, city.queue); st.stats.rushes++;
  out.push(addEvent(st, city.name + " rushed " + itemDef(city.queue).name + " for " + cost + " gold.", "built", city.x, city.y));
  return { ok: true, cost };
}
/* Citizen rush: people instead of gold. One citizen is 20 production,
   the city keeps at least one citizen, wonders and Array parts refuse,
   and every citizen spent is an unhappy face for 10 turns. */
function citizenRushCost(st, city) {
  if (!city.queue) return null;
  const d = itemDef(city.queue);
  if (d.wonder || d.project) return null;
  const left = Math.max(0, itemCost(st, city.queue) - city.prodBank);
  return left ? Math.ceil(left / 20) : 0;
}
function rushWithCitizens(st, city, out) {
  out = out || [];
  const cost = citizenRushCost(st, city);
  if (cost == null) return { ok: false, why: city.queue ? "Wonders and Array parts cannot be rushed" : "Nothing in production" };
  if (!cost) return { ok: false, why: "Already paid for" };
  if (city.pop - cost < 1) return { ok: false, why: "Needs " + cost + " citizens and one left standing. Population " + city.pop };
  city.pop -= cost;
  city.rushAnger = (city.rushAnger || []).filter(t => t > st.turn)
    .concat(Array.from({ length: cost }, () => st.turn + 10));
  if (city.worked) city.worked = city.worked.slice(0, city.pop);
  setSpecialists(st, city, city.specialists || {});
  city.prodBank = itemCost(st, city.queue); st.stats.citizenRushes = (st.stats.citizenRushes || 0) + 1;
  out.push(addEvent(st, city.name + " spent " + cost + " citizen" + (cost > 1 ? "s" : "") +
    " to finish " + itemDef(city.queue).name + ". The city remembers for 10 turns.", "bad", city.x, city.y));
  return { ok: true, citizens: cost };
}
function noteWonderRace(st, city, out) {
  const id = city.queue;
  if (!id || !BUILDINGS[id] || !BUILDINGS[id].wonder) return;
  st.wonderStarts = st.wonderStarts || {};
  const key = id + ":" + city.civ;
  if (st.wonderStarts[key]) return;
  st.wonderStarts[key] = st.turn;
  out.push(addEvent(st, CIVDEF[city.civ].name + " has started " + BUILDINGS[id].name + " in " + city.name + ".", "wonder", city.x, city.y));
  pushPopup(st, "wonder_race", CIVDEF[city.civ].name + " started " + BUILDINGS[id].name + ".",
    { wonder: id, civ: city.civ, city: city.name });
  if (city.civ !== 0) trigger(st, city.civ, "a wonder race is on");
}
function civEra(st, id) {
  const civ = st.civs[id];
  const required = era => TECHS.filter(t => t.era === era && !t.optional && civ.techs.includes(t.id)).length;
  if (required(0) < ERA_GATE[0]) return 0;
  if (required(1) < ERA_GATE[1]) return 1;
  return 2;
}
function techCost(st, id, techId) {
  const t = TECHS.find(x => x.id === techId); if (!t) return null;
  const known = st.civs.filter(c => c.id !== id && c.alive && c.techs.includes(techId)).length;
  // Length scaling, iteration 8: sims showed 90 turn games ending near
  // 72 and 50 turn games ending only on score. Exponent 0.7 to 1.4
  // stretches the long tree and lets a quick game reach a real ending.
  // Standard 70 is unchanged to the gold piece.
  return Math.round(t.cost * Math.pow(st.maxTurns / 70, 1.4) * (1 - Math.min(0.36, known * 0.12)));
}
function availableTechs(st, id) {
  const civ = st.civs[id], era = civEra(st, id);
  return TECHS.filter(t => !civ.techs.includes(t.id) && t.era <= era &&
    t.reqs.every(r => civ.techs.includes(r)));
}
function queueTechPath(st, id, techId) {
  const civ = st.civs[id];
  if (!TECHS.some(t => t.id === techId)) return { ok: false, why: "Unknown tech" };
  if (civ.techs.includes(techId)) return { ok: false, why: "Already known" };
  const path = [], visiting = new Set();
  const add = tid => {
    if (civ.techs.includes(tid) || path.includes(tid) || visiting.has(tid)) return;
    visiting.add(tid);
    const t = TECHS.find(x => x.id === tid);
    // Era gates first: cheapest required techs of earlier eras until the
    // gate would open, counting what this path already plans to learn.
    for (let era = 0; era < t.era; era++) {
      const have = () => TECHS.filter(x => x.era === era && !x.optional &&
        (civ.techs.includes(x.id) || path.includes(x.id))).length;
      const options = TECHS.filter(x => x.era === era && !x.optional &&
        !civ.techs.includes(x.id) && x.id !== tid).sort((a, b) => a.cost - b.cost);
      for (const o of options) { if (have() >= ERA_GATE[era]) break; add(o.id); }
    }
    t.reqs.forEach(add);
    visiting.delete(tid);
    if (!path.includes(tid)) path.push(tid);
  };
  add(techId);
  civ.research = path[0] || null; civ.researchQueue = path.slice(1);
  return { ok: true, path, turns: path.reduce((a, t) => a + techCost(st, id, t), 0) };
}
function scoreBreakdown(st, id) {
  const cities = civCities(st, id), civ = st.civs[id];
  const b = {
    population: cities.reduce((a, c) => a + c.pop * 8, 0),
    cities: cities.length * 30,
    buildings: cities.reduce((a, c) => a + c.buildings.reduce((x, k) =>
      x + (BUILDINGS[k].wonder ? 55 : BUILDINGS[k].project ? 40 : BUILDINGS[k].national ? 30 : 13), 0), 0),
    culture: Math.min(180, Math.round(civCulture(st, id) / 3)),
    techs: civ.techs.length * 16,
    army: civUnits(st, id).filter(u => UNITS[u.type].str > 0).length * 6,
    gold: Math.min(60, Math.floor(Math.max(0, civ.gold) / 5)),
    diplomacy: civ.alive ? clamp(Math.round(st.relations[id].reduce((a, v, i) =>
      a + (i === id || i > 3 || !st.civs[i].alive ? 0 : Math.max(0, v)), 0) / 2), 0, 60) : 0 };
  b.total = Object.values(b).reduce((a, v) => a + v, 0);
  return b;
}
const score = (st, id) => scoreBreakdown(st, id).total;
function power(st, id) {
  return civUnits(st, id).reduce((a, u) => a + UNITS[u.type].str + unitLevel(u), 0) + civCities(st, id).length * 6;
}

/* ---- workers ---- */
const JOBS = { road: { name: "Road", turns: 1 }, farm: { name: "Farm", turns: 2 },
  mine: { name: "Mine", turns: 2 }, rail: { name: "Rail", turns: 2 } };
function legalJobs(st, u) {
  if (!u || u.type !== "worker") return [];
  const t = tile(st, u.x, u.y), civ = st.civs[u.civ], out = [];
  if (t.t === "water") return out;
  if (!t.road) out.push("road");
  if (t.road && !t.rail && civ.techs.includes("forges")) out.push("rail");
  if (!t.imp && civ.techs.includes("agri") && (t.t === "plains" || (t.t === "desert" && t.river))) out.push("farm");
  if (!t.imp && civ.techs.includes("mining") && ["hills", "forest", "desert"].includes(t.t)) out.push("mine");
  return out;
}
function startWorkerJob(st, u, kind) {
  if (!legalJobs(st, u).includes(kind)) return { ok: false, why: "That job does not fit this tile, tech or unit" };
  if (u.moves < 1) return { ok: false, why: "No moves left" };
  const t = tile(st, u.x, u.y);
  u.job = { kind, x: u.x, y: u.y, turns: JOBS[kind].turns + (t.t === "hills" && kind !== "road" ? 1 : 0) };
  u.moves = 0; u.fortified = false;
  return { ok: true, job: u.job };
}
function advanceJobs(st, id, out) {
  const fast = (GOVERNMENTS[st.civs[id].government] || {}).fastWorkers ? 2 : 1;
  for (const u of civUnits(st, id)) {
    if (!u.job) continue;
    if (u.x !== u.job.x || u.y !== u.job.y) { u.job = null; continue; }
    u.job.turns -= fast; u.moves = 0;
    if (u.job.turns > 0) continue;
    const t = tile(st, u.x, u.y), kind = u.job.kind;
    if (kind === "road") t.road = true;
    else if (kind === "rail") { t.rail = true; st.stats.rails = (st.stats.rails || 0) + 1; }
    else if (!t.imp) t.imp = kind;
    u.job = null; st.stats.jobs++;
    if (id === 0) out.push(addEvent(st, "Worker finished a " + kind + ".", "built", u.x, u.y));
  }
}
function transferCity(st, city, to, out, why) {
  const old = city.civ;
  st.units = st.units.filter(u => !(u.x === city.x && u.y === city.y && u.civ === old));
  city.civ = to; city.queue = to === 0 ? null : "warrior"; city.queueList = [];
  city.prodBank = 0; city.worked = null; city.loyalty = why === "flip" ? 75 : 55;
  city.foreignCiv = why === "flip" ? null : old; city.anger = why === "flip" ? 0 : 5;
  city.specialists = { scientist: 0, tax: 0, entertainer: 0 };
  // Iteration 11: a captured city does not keep the old empire's culture.
  // Keeping it handed the conqueror borders, score and loyalty for free,
  // which is most of why one war snowballed into the whole map in sims.
  // A flipped city chose you, so it keeps half.
  city.culture = why === "flip" ? Math.floor((city.culture || 0) / 2) : 0;
  Object.keys(st.wonders || {}).forEach(k => {
    if (city.buildings.includes(k)) st.wonders[k] = { civ: to, city: city.name, turn: st.wonders[k].turn }; });
  if (!civCities(st, old).length) eliminate(st, old, out);
  return old;
}
function loyaltyStep(st, city, out) {
  if (city.capital) { city.loyalty = 100; return; }
  const rivals = st.cities.filter(c => c.civ !== city.civ && man(c, city) <= 7)
    .sort((a, b) => ((b.culture || 0) - man(b, city) * 8) - ((a.culture || 0) - man(a, city) * 8));
  const press = rivals[0];
  const garrison = st.units.some(u => u.civ === city.civ && UNITS[u.type].str > 0 &&
    Math.abs(u.x - city.x) + Math.abs(u.y - city.y) <= 1);
  let delta = 2 + (garrison ? 2 : 0) + (culturePerTurn(st, city) > 0 ? 1 : 0) -
    (city.disorder ? 4 : 0) - (city.foreignCiv != null ? 2 : 0);
  if (press && (press.culture || 0) > (city.culture || 0) + 30) delta -= 4;
  city.loyalty = clamp((city.loyalty == null ? 100 : city.loyalty) + delta, 0, 100);
  if (city.anger > 0) city.anger--;
  if (city.loyalty >= 85) city.foreignCiv = null;
  if (city.civ === 0 && city.loyalty < 30 && city.loyalty > 0)
    pushPopup(st, "loyalty", city.name + " is slipping away. Loyalty " + city.loyalty + ". Garrison, culture or happiness, pick one fast.",
      { city: city.name, loyalty: city.loyalty });
  if (city.loyalty <= 0 && press) {
    const to = press.civ, old = city.civ;
    transferCity(st, city, to, out, "flip"); st.stats.flips++;
    remember(st, to, old, "flip", city.name + " flipped to " + CIVDEF[to].name + " on culture alone", -12);
    out.push(addEvent(st, city.name + " flipped to " + CIVDEF[to].name + ". No shots, just culture.", "capture", city.x, city.y));
    pushPopup(st, "flip", city.name + " flipped to " + CIVDEF[to].name + ".", { city: city.name, civ: to, from: old });
    trigger(st, old, "a city flipped away from you");
  }
}
/* Legends: the great person, lean and deterministic. Battles, culture
   and wonders fill one meter; thresholds hand the empire a Legend to
   spend once. No random spawn, no unit to escort across a small map,
   which is why this beat air units at this scale. */
const LEGEND_AT = [34, 80, 140, 215];
function legendPoints(st, id) {
  return (st.civs[id].battlesWon || 0) * 2 + Math.floor(civCulture(st, id) / 50) +
    WONDERS.filter(w => ownsBuilding(st, id, w)).length * 6;
}
function checkLegends(st, id, out) {
  const civ = st.civs[id];
  while ((civ.legendsEarned || 0) < LEGEND_AT.length &&
      legendPoints(st, id) >= LEGEND_AT[civ.legendsEarned || 0]) {
    civ.legendsEarned = (civ.legendsEarned || 0) + 1; civ.legends = (civ.legends || 0) + 1;
    st.stats.legends = (st.stats.legends || 0) + 1;
    out.push(addEvent(st, "A Legend rises in " + CIVDEF[id].name + ". Battles, culture and wonders made a name.", "wonder"));
    addChat(st, { kind: "system", text: "A Legend rises in " + CIVDEF[id].name + "." });
    if (id === 0) pushPopup(st, "legend", "A Legend is yours to spend in any city screen: finish work, insight, songs or patronage.", {});
    trigger(st, id, "a Legend rose in your empire");
  }
}
function useLegend(st, id, choice, cityId, out) {
  out = out || [];
  const civ = st.civs[id];
  if (!(civ.legends > 0)) return { ok: false, why: "No Legend waiting" };
  const city = civCities(st, id).find(c => c.id === cityId) || civCities(st, id)[0];
  if (!city) return { ok: false, why: "No city" };
  if (choice === "work") {
    if (!city.queue) return { ok: false, why: city.name + " is building nothing to finish" };
    city.prodBank += 70;
  } else if (choice === "insight") civ.scienceBank += Math.round(90 * Math.pow(st.maxTurns / 70, 1.4));
  else if (choice === "songs") city.culture = (city.culture || 0) + 60;
  else if (choice === "patronage") civ.gold += 100;
  else return { ok: false, why: "work, insight, songs or patronage" };
  civ.legends--;
  out.push(addEvent(st, CIVDEF[id].name + " spent a Legend on " + choice +
    (choice === "work" || choice === "songs" ? " in " + city.name : "") + ".", "wonder", city.x, city.y));
  return { ok: true, choice, city: city.name };
}
function learnTech(st, id, t, out, free) {
  const civ = st.civs[id], eraBefore = civEra(st, id);
  if (civ.techs.includes(t.id)) return;
  const expiring = WONDERS.filter(w => BUILDINGS[w].expires === t.id && ownsBuilding(st, id, w));
  civ.techs.push(t.id);
  expiring.forEach(w => {
    out.push(addEvent(st, BUILDINGS[w].name + " goes quiet. " + t.name +
      " replaced its effect; the stones and culture stay.", "wonder"));
    pushPopup(st, "wonder_expired", BUILDINGS[w].name + " expired at " + t.name + ". Culture and score stay, the effect ends.", { wonder: w, civ: id });
    trigger(st, id, "a wonder of yours went quiet");
  });
  out.push(addEvent(st, CIVDEF[id].name + " discovered " + t.name + (free ? " free, first to the Law Codes." : "."), id === 0 ? "tech" : "info"));
  if (id === 0) pushPopup(st, "tech", t.name + " discovered. " + t.desc + ".", { tech: t.id, era: t.era });
  const eraAfter = civEra(st, id);
  if (eraAfter > eraBefore) {
    civ.eraSeen = eraAfter;
    out.push(addEvent(st, CIVDEF[id].name + " entered the " + ERAS[eraAfter] + ".", "era"));
    pushPopup(st, "era", CIVDEF[id].name + " entered the " + ERAS[eraAfter] + ".", { civ: id, era: eraAfter });
    if (id !== 0) trigger(st, id, "you entered a new era");
  }
  if (t.id === "law" && !st.firsts.law) {
    st.firsts.law = id;
    const bonus = availableTechs(st, id).sort((a, b) => a.cost - b.cost)[0];
    if (bonus) learnTech(st, id, bonus, out, true);
  }
}
function economy(st, id, out) {
  const civ = st.civs[id]; if (!civ.alive) return;
  st.deals = (st.deals || []).filter(d => d.ends >= st.turn);
  for (let i = id + 1; i < 4; i++)
    if (!st.wars[id][i] && st.civs[i].alive && st.relations[id][i] < 20)
      st.relations[id][i] = st.relations[i][id] = st.relations[id][i] + 1;
  const atWar = [0,1,2,3].some(i => i !== id && st.wars[id][i] && st.civs[i].alive);
  civ.weariness = atWar ? (civ.weariness || 0) + 1 : Math.max(0, (civ.weariness || 0) - 3);
  advanceJobs(st, id, out);
  checkLegends(st, id, out);
  const rates = civRates(st, id);
  civ.gold += rates.goldNet;
  if (civ.gold < 0) {
    civ.gold = 0;
    const mil = civUnits(st, id).filter(u => UNITS[u.type].str > 0);
    if (mil.length > 2) { const gone = mil[mil.length - 1];
      st.units = st.units.filter(u => u !== gone);
      out.push(addEvent(st, CIVDEF[id].name + " could not pay upkeep. A " + UNITS[gone.type].name + " disbanded.", "bad", gone.x, gone.y));
      if (id === 0) pushPopup(st, "bankruptcy", "Upkeep broke the treasury. A unit disbanded. Move the sliders.", {}); }
  }
  civ.scienceBank += rates.sci;
  for (let chain = 0; chain < 2 && civ.research; chain++) {
    const t = TECHS.find(x => x.id === civ.research);
    if (!t || civ.techs.includes(t.id)) { civ.research = (civ.researchQueue || []).shift() || null; continue; }
    if (civ.scienceBank < techCost(st, id, t.id)) break;
    civ.scienceBank -= techCost(st, id, t.id); civ.research = null;
    learnTech(st, id, t, out, false);
    civ.researchQueue = (civ.researchQueue || []).filter(q => !civ.techs.includes(q));
    civ.research = civ.researchQueue.shift() || null;
  }
  if (civ.anarchy > 0) civ.anarchy--;
  for (const city of civCities(st, id)) {
    if (city.civ !== id) continue; // flipped mid loop
    const y = cityYields(st, city);
    const wasDisorder = city.disorder;
    city.disorder = y.disorder;
    if (y.disorder && !wasDisorder) {
      out.push(addEvent(st, city.name + " is in disorder. " + y.unhappy + " unhappy against " + y.happy + " happy.", "bad", city.x, city.y));
      if (id === 0) pushPopup(st, "disorder", city.name + " is in disorder. Luxury slider, shrine, entertainer or a garrison.",
        { city: city.name, happy: y.happy, unhappy: y.unhappy });
    }
    city.culture = (city.culture || 0) + y.culture;
    city.hp = Math.min(city.buildings.includes("walls") ? 32 : 24, city.hp + 2);
    if (!y.disorder) city.food += y.foodNet;
    const cap = (city.buildings.includes("aqueduct") || tile(st, city.x, city.y).river) ? 9 : 6;
    const need = 12 + city.pop * 9;
    if (city.food >= need && city.pop < cap) { city.food -= need; city.pop++;
      out.push(addEvent(st, city.name + " grew to population " + city.pop + ".", "info", city.x, city.y));
      if (id === 0 && (city.pop >= 5 || city.pop === cap))
        pushPopup(st, "growth", city.name + " reached population " + city.pop +
          (city.pop === cap && cap === 6 ? ". An aqueduct or a river takes it further." : "."),
          { city: city.name, pop: city.pop }); }
    if (city.food < 0) city.food = 0;
    loyaltyStep(st, city, out);
    if (city.civ !== id) continue;
    noteWonderRace(st, city, out);
    if (city.queue && !canBuild(st, city, city.queue).ok) { city.queue = null; city.prodBank = 0; }
    while (!city.queue && (city.queueList || []).length) {
      const next = city.queueList.shift();
      if (canBuild(st, city, next).ok) city.queue = next;
    }
    if (!city.queue) continue;
    city.prodBank += y.prod;
    const d = itemDef(city.queue), dcost = itemCost(st, city.queue);
    if (city.prodBank >= dcost) {
      const item = city.queue;
      if (BUILDINGS[item]) {
        city.prodBank -= dcost; city.buildings.push(item); city.queue = null;
        if (item === "walls") city.hp += 8;
        if (d.wonder) {
          st.wonders[item] = { civ: id, city: city.name, turn: st.turn }; st.stats.wonders++;
          // Lost race: half the banked shields come back as gold.
          for (const other of st.cities) if (other !== city && other.queue === item) {
            const refund = Math.floor(other.prodBank / 2);
            st.civs[other.civ].gold += refund; other.queue = null; other.prodBank = 0;
            out.push(addEvent(st, other.name + " lost the race for " + d.name + ". " + refund + " gold salvaged.", "wonder", other.x, other.y));
            if (other.civ === 0) pushPopup(st, "wonder_lost", "Lost " + d.name + ". " + refund + " gold salvaged from the site.", { wonder: item, refund });
            trigger(st, other.civ, "you lost a wonder race");
          }
          pushPopup(st, "wonder", CIVDEF[id].name + " completed " + d.name + " in " + city.name + ".",
            { wonder: item, civ: id, city: city.name });
          addChat(st, { kind: "system", text: d.name + " rises in " + city.name + "." });
          trigger(st, id, "you completed a wonder");
        } else if (id === 0 && (d.national || d.project || d.cost >= 50))
          pushPopup(st, "production", city.name + " finished " + d.name + ".", { city: city.name, item });
        out.push(addEvent(st, city.name + " finished " + d.name + ".", d.wonder ? "wonder" : id === 0 ? "built" : "info", city.x, city.y));
      } else {
        const u = spawnUnit(st, id, item, city.x, city.y, city);
        if (u) { city.prodBank -= dcost; city.queue = null; u.moves = 0;
          out.push(addEvent(st, city.name + " trained a " + d.name + ".", id === 0 ? "built" : "info", city.x, city.y)); }
      }
      while (!city.queue && (city.queueList || []).length) {
        const next = city.queueList.shift();
        if (canBuild(st, city, next).ok) city.queue = next;
      }
    }
  }
  civUnits(st, id).forEach(u => {
    if (u.fortified || ownerAt(st, u.x, u.y) === id ||
        (UNITS[u.type].domain === "water" && wonderActive(st, id, "starharbor")))
      u.hp = Math.min(u.maxHp, u.hp + 1);
  });
}

/* ---- movement and combat ---- */
function hasPassage(st, a, b) {
  return (st.deals || []).some(d => ((d.from === a && d.to === b) || (d.from === b && d.to === a)) &&
    (d.offer.passage || d.ask.passage));
}
function moveCost(st, u, x, y) {
  const t = tile(st, x, y);
  if (UNITS[u.type].domain === "water") return 1;
  if (t.road || t.rail) { // your roads, open roads, or a passage deal. Not an invader's highway
    const o = ownerAt(st, x, y);
    // Rail is a quarter move, never free: a move 2 unit rides 8 tiles,
    // which is a redeployment on a small map, not teleportation.
    if (o == null || o === u.civ || hasPassage(st, u.civ, o)) return t.rail ? 0.25 : 0.5;
  }
  return TERRAIN[t.t].cost;
}
function applyZoc(st, u) {
  // Lean zone of control: hostile mounted units sting a unit that ends a
  // move beside them. One point, never lethal, once a turn.
  if (u.zocTurn === st.turn || UNITS[u.type].domain === "water") return 0;
  const sting = st.units.some(e => e.civ !== u.civ && st.wars[u.civ][e.civ] &&
    UNITS[e.type].mounted && Math.abs(e.x - u.x) + Math.abs(e.y - u.y) === 1);
  if (!sting) return 0;
  u.zocTurn = st.turn; u.hp = Math.max(1, u.hp - 1); return 1;
}
function gainXp(st, u, n, out) {
  if (!u || UNITS[u.type].str === 0) return;
  u.xp = (u.xp || 0) + n * (ownsBuilding(st, u.civ, "wararchive") ? 2 : 1);
  const want = u.xp >= 5 ? 2 : u.xp >= 2 ? 1 : 0;
  if (want > (u.level || 0)) {
    u.level = want; u.maxHp += 2; u.hp = Math.min(u.maxHp, u.hp + 2); st.stats.promotions++;
    if (out) out.push(addEvent(st, CIVDEF[u.civ].name + " " + UNITS[u.type].name +
      " promoted to " + (want === 2 ? "elite" : "veteran") + ".", "combat", u.x, u.y));
  }
}
function pathTo(st, u, tx, ty, ignoreUnits) {
  // Dijkstra over terrain costs. Returns {cost, path:[{x,y}...]} or null.
  const key = (x, y) => y * st.w + x;
  const dist = new Map([[key(u.x, u.y), 0]]), prev = new Map();
  const open = [{ x: u.x, y: u.y, d: 0 }];
  while (open.length) {
    open.sort((a, b) => a.d - b.d);
    const c = open.shift();
    if (c.d > (dist.get(key(c.x, c.y)) ?? 1e9)) continue;
    if (c.x === tx && c.y === ty) break;
    for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const x = c.x + dx, y = c.y + dy;
      if (!inB(st, x, y) || !passableFor(st, u.type, x, y) || campAt(st, x, y)) continue;
      const isTarget = x === tx && y === ty;
      const occ = unitAt(st, x, y), city = cityAt(st, x, y);
      if (!ignoreUnits && occ && !isTarget) continue;
      if (occ && isTarget && !ignoreUnits) continue;
      if (city && city.civ !== u.civ && !isTarget) continue;
      if (city && city.civ !== u.civ && isTarget) continue;
      const d = c.d + moveCost(st, u, x, y);
      if (d < (dist.get(key(x, y)) ?? 1e9)) {
        dist.set(key(x, y), d); prev.set(key(x, y), c); open.push({ x, y, d });
      }
    }
  }
  if (!dist.has(key(tx, ty))) return null;
  const path = []; let c = { x: tx, y: ty };
  while (!(c.x === u.x && c.y === u.y)) { path.unshift({ x: c.x, y: c.y }); c = prev.get(key(c.x, c.y)); if (!c) return null; }
  return { cost: dist.get(key(tx, ty)), path };
}
function reachable(st, u) {
  // One Dijkstra from the unit, not one per candidate tile. Same pass,
  // occupancy and city rules as pathTo, asserted equal in the tests.
  const key = (x, y) => y * st.w + x;
  const dist = new Map([[key(u.x, u.y), 0]]), prev = new Map();
  const open = [{ x: u.x, y: u.y, d: 0 }];
  while (open.length) {
    let bi = 0; for (let i = 1; i < open.length; i++) if (open[i].d < open[bi].d) bi = i;
    const c = open.splice(bi, 1)[0];
    if (c.d > (dist.get(key(c.x, c.y)) ?? 1e9) || c.d > u.moves) continue;
    for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const x = c.x + dx, y = c.y + dy;
      if (!inB(st, x, y) || !passableFor(st, u.type, x, y) || campAt(st, x, y)) continue;
      if (unitAt(st, x, y) || (cityAt(st, x, y) && cityAt(st, x, y).civ !== u.civ)) continue;
      const d = c.d + moveCost(st, u, x, y);
      if (d <= u.moves && d < (dist.get(key(x, y)) ?? 1e9)) {
        dist.set(key(x, y), d); prev.set(key(x, y), c); open.push({ x, y, d });
      }
    }
  }
  const out = [];
  for (const [k, cost] of dist) {
    const x = k % st.w, y = Math.floor(k / st.w);
    if (x === u.x && y === u.y) continue;
    const path = []; let c = { x, y };
    while (!(c.x === u.x && c.y === u.y)) { path.unshift({ x: c.x, y: c.y }); c = prev.get(key(c.x, c.y)); }
    out.push({ x, y, cost, path });
  }
  return out;
}
function attackTargets(st, u) {
  if (UNITS[u.type].str === 0 || u.moves < 1) return [];
  const out = [];
  for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
    const x = u.x + dx, y = u.y + dy; if (!inB(st, x, y)) continue;
    const occ = unitAt(st, x, y), city = cityAt(st, x, y), camp = campAt(st, x, y);
    if (camp && u.civ !== WILD) out.push({ x, y, camp });
    else if (city && city.civ !== u.civ) out.push({ x, y, city });
    else if (occ && occ.civ !== u.civ) out.push({ x, y, unit: occ });
  }
  return out;
}
function combatPreview(st, att, x, y) {
  const city = cityAt(st, x, y), occ = unitAt(st, x, y), camp = campAt(st, x, y);
  let aStr = UNITS[att.type].str + unitLevel(att) * 0.75;
  if ((att.type === "spearman" || att.type === "pikeman") && occ && UNITS[occ.type].mounted) aStr += 2;
  aStr *= 0.7 + 0.3 * att.hp / att.maxHp;
  let dStr, name, notes = [];
  if (camp && att.civ !== WILD) {
    dStr = 4.5; name = camp.name + " camp (" + camp.hp + " HP)"; notes.push("clear it for gold");
  } else if (city && city.civ !== att.civ) {
    dStr = 4 + Math.floor(city.pop / 3) + (city.buildings.includes("walls") ? 3 : 0);
    if (occ && occ.civ === city.civ) { dStr += UNITS[occ.type].str * 0.5; notes.push("garrison helps"); }
    if (city.buildings.includes("walls")) notes.push("walls");
    name = city.name + " (" + city.hp + " HP)";
  } else if (occ) {
    dStr = (UNITS[occ.type].str + unitLevel(occ) * 0.75) * TERRAIN[tile(st, x, y).t].def *
      (occ.fortified ? 1.25 : 1) * (tile(st, x, y).river && !tile(st, att.x, att.y).river ? 1.25 : 1);
    if (tile(st, x, y).river && !tile(st, att.x, att.y).river) notes.push("river defense");
    if (unitLevel(occ)) notes.push(unitLevel(occ) === 2 ? "elite" : "veteran");
    dStr *= 0.7 + 0.3 * occ.hp / occ.maxHp;
    if (TERRAIN[tile(st, x, y).t].def > 1) notes.push(TERRAIN[tile(st, x, y).t].name + " defense");
    if (occ.fortified) notes.push("fortified");
    name = UNITS[occ.type].name + " (" + occ.hp + " HP)";
  } else return null;
  const dmg = clamp(Math.round(5.5 * aStr / Math.max(1, dStr)), 1, 9);
  let retal = occ && !(city && city.civ !== att.civ) && UNITS[occ.type].str === 0 ? 0
    : clamp(Math.round(3 * dStr / Math.max(1, aStr)), 0, 7);
  if (att.type === "archer") retal = Math.floor(retal / 2);
  return { name, dmg, dmgLow: Math.max(1, dmg - 1), dmgHigh: dmg + 1, retal,
    notes, camp: !!camp, declaresWar: !camp && att.civ !== WILD &&
      (city && city.civ !== att.civ ? city : occ).civ !== WILD &&
      !st.wars[att.civ][(city && city.civ !== att.civ ? city : occ).civ] };
}
function declareWar(st, a, b, out, why) {
  if (a === b || st.wars[a][b] || !st.civs[a].alive || !st.civs[b].alive) return false;
  st.wars[a][b] = st.wars[b][a] = true; st.stats.wars++;
  const broken = (st.deals || []).filter(d => (d.from === a && d.to === b) || (d.from === b && d.to === a));
  if (broken.length) { // one betrayal, twenty turns of nobody trusting your per turn money
    st.deals = st.deals.filter(d => !broken.includes(d));
    st.civs[a].reputationUntil = st.turn + 20; st.stats.dealsBroken += broken.length;
    remember(st, a, b, "broken", CIVDEF[a].name + " broke " + broken.length + " deal(s) by declaring war", -15);
  }
  st.tradeOffers = (st.tradeOffers || []).filter(o => !((o.from === a && o.to === b) || (o.from === b && o.to === a)));
  pushPopup(st, "war", CIVDEF[a].name + " declared war on " + CIVDEF[b].name + ".", { from: a, to: b });
  st.offers = st.offers.filter(o => !((o.from === a && o.to === b) || (o.from === b && o.to === a)));
  remember(st, a, b, "war", CIVDEF[a].name + " declared war on " + CIVDEF[b].name + (why ? " (" + why + ")" : ""), -35);
  out.push(addEvent(st, CIVDEF[a].name + " declared war on " + CIVDEF[b].name + ".", "war"));
  addChat(st, { kind: "system", text: "War: " + CIVDEF[a].name + " against " + CIVDEF[b].name + "." });
  trigger(st, b, "war declared on you"); trigger(st, a, "war");
  return true;
}
function makePeace(st, a, b, out) {
  st.wars[a][b] = st.wars[b][a] = false;
  st.offers = st.offers.filter(o => !((o.from === a && o.to === b) || (o.from === b && o.to === a)));
  remember(st, a, b, "peace", CIVDEF[a].name + " and " + CIVDEF[b].name + " made peace", 18);
  out.push(addEvent(st, CIVDEF[a].name + " and " + CIVDEF[b].name + " made peace.", "peace"));
  addChat(st, { kind: "system", text: "Peace between " + CIVDEF[a].name + " and " + CIVDEF[b].name + "." });
}
function eliminate(st, id, out) {
  st.civs[id].alive = false;
  st.units = st.units.filter(u => u.civ !== id);
  st.offers = st.offers.filter(o => o.from !== id && o.to !== id);
  st.deals = (st.deals || []).filter(d => d.from !== id && d.to !== id);
  st.tradeOffers = (st.tradeOffers || []).filter(o => o.from !== id && o.to !== id);
  for (let i = 0; i < 4; i++) st.wars[id][i] = st.wars[i][id] = false;
  out.push(addEvent(st, CIVDEF[id].name + " has fallen. Every city is gone.", "war"));
  addChat(st, { kind: "system", text: CIVDEF[id].name + " has fallen." });
}
function attack(st, att, x, y, out) {
  out = out || [];
  if (UNITS[att.type].str === 0) return { ok: false, why: "Civilians cannot attack" };
  if (Math.abs(x - att.x) + Math.abs(y - att.y) !== 1 || att.moves < 1) return { ok: false, why: "Not in range" };
  const prev = combatPreview(st, att, x, y); if (!prev) return { ok: false, why: "Nothing to attack" };
  const city = cityAt(st, x, y), occ = unitAt(st, x, y), camp = campAt(st, x, y);
  const defCiv = camp ? WILD : (city && city.civ !== att.civ ? city : occ).civ;
  const wildFight = att.civ === WILD || defCiv === WILD;
  if (!wildFight && !st.wars[att.civ][defCiv]) declareWar(st, att.civ, defCiv, out, "first strike");
  const dmg = clamp(prev.dmg + Math.round((rand(st) - 0.5) * 2), 1, 10);
  const retal = prev.retal;
  att.hp -= retal; att.moves = 0; att.fortified = false;
  const result = { ok: true, dmg, retal, x, y, captured: null, killed: false, attackerDied: att.hp <= 0 };
  if (camp) {
    camp.hp -= dmg;
    out.push(addEvent(st, CIVDEF[att.civ].name + " " + UNITS[att.type].name + " hit " + camp.name +
      " camp for " + dmg + ". Camp at " + Math.max(0, camp.hp) + " HP.", "combat", x, y));
    if (camp.hp <= 0 && att.hp > 0) {
      st.camps = st.camps.filter(c => c !== camp); st.stats.campsCleared++;
      const gold = 35 + civEra(st, att.civ) * 15; st.civs[att.civ].gold += gold;
      result.killed = true; result.campCleared = camp.name; result.gold = gold;
      st.civs[att.civ].battlesWon = (st.civs[att.civ].battlesWon || 0) + 1;
      out.push(addEvent(st, camp.name + " cleared by " + CIVDEF[att.civ].name + ". " + gold + " gold in the tents.", "capture", x, y));
      if (att.civ === 0) pushPopup(st, "camp", camp.name + " cleared. " + gold + " gold, and the road is safer.", { x, y });
      trigger(st, att.civ, "you cleared a Hollow camp");
    } else if (camp.hp <= 0) camp.hp = 1;
  } else if (city && city.civ !== att.civ) {
    city.hp -= dmg;
    out.push(addEvent(st, CIVDEF[att.civ].name + " " + UNITS[att.type].name + " hit " + city.name +
      " for " + dmg + ". City at " + Math.max(0, city.hp) + " HP.", "combat", x, y));
    if (!wildFight) remember(st, att.civ, defCiv, "attack", CIVDEF[att.civ].name + " attacked " + city.name, -6);
    trigger(st, defCiv, att.civ === WILD ? "raiders hit your city" : "your city was attacked");
    if (att.civ === WILD && city.hp <= 0) {
      // Pillaged, never captured. The raider leaves with what it can carry.
      const stolen = Math.min(40, st.civs[defCiv].gold);
      st.civs[defCiv].gold -= stolen; city.pop = Math.max(1, city.pop - 1); city.hp = 9;
      city.prodBank = Math.floor(city.prodBank / 2); st.stats.pillages++; result.pillaged = city.name;
      att.hp = 0;
      out.push(addEvent(st, city.name + " pillaged by the Hollow. " + stolen + " gold gone, a citizen lost.", "bad", x, y));
      if (defCiv === 0) pushPopup(st, "pillage", city.name + " was pillaged. Garrison it or clear the camp.", { city: city.name, x, y });
    } else
    if (city.hp <= 0 && att.hp > 0 && UNITS[att.type].domain !== "water") {
      const old = city.civ;
      if (occ) st.units = st.units.filter(u => u !== occ);
      city.hp = 10; city.pop = Math.max(1, city.pop - 1);
      transferCity(st, city, att.civ, out, "capture");
      st.civs[att.civ].battlesWon = (st.civs[att.civ].battlesWon || 0) + 1;
      st.stats.captures++; result.captured = city.name;
      remember(st, att.civ, old, "capture", CIVDEF[att.civ].name + " captured " + city.name, -30);
      out.push(addEvent(st, city.name + " captured by " + CIVDEF[att.civ].name + ".", "capture", x, y));
      addChat(st, { kind: "system", text: city.name + " falls to " + CIVDEF[att.civ].name + "." });
      trigger(st, old, "you lost a city");
      pushPopup(st, "capture", city.name + " captured by " + CIVDEF[att.civ].name + ".", { city: city.name, civ: att.civ, from: old });
    } else if (city.hp <= 0) city.hp = 1; // dead attackers and ships capture nothing
  } else if (occ) {
    occ.hp -= dmg;
    out.push(addEvent(st, CIVDEF[att.civ].name + " " + UNITS[att.type].name + " hit a " +
      UNITS[occ.type].name + " for " + dmg + ".", "combat", x, y));
    if (!wildFight) remember(st, att.civ, defCiv, "attack", CIVDEF[att.civ].name + " attacked " + CIVDEF[defCiv].name + " troops", -4);
    if (defCiv !== WILD) trigger(st, defCiv, att.civ === WILD ? "raiders hit your people" : "your troops were attacked");
    if (occ.hp <= 0) { st.units = st.units.filter(u => u !== occ); result.killed = true;
      if (defCiv === WILD) st.stats.raidersKilled++;
      if (att.civ !== WILD) st.civs[att.civ].battlesWon = (st.civs[att.civ].battlesWon || 0) + 1;
      if (defCiv !== WILD) st.civs[defCiv].weariness = (st.civs[defCiv].weariness || 0) + 2; }
    else gainXp(st, occ, 1, out);
  }
  if (att.hp > 0) gainXp(st, att, result.killed || result.captured ? 2 : 1, out);
  if (att.hp <= 0) { st.units = st.units.filter(u => u !== att);
    if (att.civ === WILD && !result.pillaged) st.stats.raidersKilled++;
    if (att.civ !== WILD) st.civs[att.civ].weariness = (st.civs[att.civ].weariness || 0) + 2; }
  result.attackerDied = att.hp <= 0;
  updateFog(st); checkEnd(st);
  return result;
}
function moveUnit(st, u, x, y) {
  const p = pathTo(st, u, x, y);
  if (!p || p.cost > u.moves || unitAt(st, x, y)) return { ok: false, why: "No legal path within movement" };
  const from = { x: u.x, y: u.y };
  u.x = x; u.y = y; u.moves -= p.cost; u.fortified = false; u.job = null; // path length, not Manhattan
  const zoc = applyZoc(st, u);
  const ruinEvents = [], ruin = claimRuin(st, u, ruinEvents);
  updateFog(st);
  return { ok: true, cost: p.cost, path: p.path, from, zoc, ruin, events: ruinEvents };
}
function bombardTargets(st, u) {
  const d = UNITS[u.type]; if (!d.bombard || u.moves < 1) return [];
  const out = [];
  for (let y = u.y - d.range; y <= u.y + d.range; y++)
    for (let x = u.x - d.range; x <= u.x + d.range; x++) {
      if (!inB(st, x, y) || (x === u.x && y === u.y) ||
          Math.abs(x - u.x) + Math.abs(y - u.y) > d.range) continue;
      const city = cityAt(st, x, y), occ = unitAt(st, x, y);
      if (city && city.civ !== u.civ) out.push({ x, y, city });
      else if (occ && occ.civ !== u.civ) out.push({ x, y, unit: occ });
    }
  return out;
}
function bombard(st, u, x, y, out) {
  out = out || [];
  const d = UNITS[u.type];
  if (!d.bombard) return { ok: false, why: "That unit has no bombardment" };
  if (u.moves < 1 || Math.abs(x - u.x) + Math.abs(y - u.y) > d.range || (x === u.x && y === u.y))
    return { ok: false, why: "Out of range" };
  const city = cityAt(st, x, y), occ = unitAt(st, x, y);
  const target = city && city.civ !== u.civ ? city : occ && occ.civ !== u.civ ? occ : null;
  if (!target) return { ok: false, why: "Nothing to bombard" };
  if (target.civ !== WILD && u.civ !== WILD && !st.wars[u.civ][target.civ]) declareWar(st, u.civ, target.civ, out, "first shells");
  const def = target === city ? 4 + (city.buildings.includes("walls") ? 3 : 0)
    : Math.max(1, UNITS[occ.type].str * TERRAIN[tile(st, x, y).t].def);
  const dmg = clamp(Math.round(4.5 * (d.bombard + unitLevel(u)) / def) + Math.round((rand(st) - 0.5) * 2), 1, 8);
  u.moves = 0; u.fortified = false; st.stats.bombards++;
  target.hp = Math.max(1, target.hp - dmg); // non lethal, always. Somebody still has to walk in
  out.push(addEvent(st, CIVDEF[u.civ].name + " " + d.name + " bombarded " +
    (target === city ? city.name : "a " + UNITS[occ.type].name) + " for " + dmg + ".", "combat", x, y));
  if (target.civ !== WILD) { remember(st, u.civ, target.civ, "attack", CIVDEF[u.civ].name + " bombarded " + CIVDEF[target.civ].name, -4);
    trigger(st, target.civ, "you were bombarded"); }
  gainXp(st, u, 1, out); updateFog(st);
  return { ok: true, dmg, x, y, targetHp: target.hp };
}
function upgradeCost(st, u) {
  const to = UPGRADES[u.type]; if (!to) return null;
  return Math.max(10, Math.round((UNITS[to].cost - UNITS[u.type].cost) * 1.5) + 10);
}
function upgradeUnit(st, u, out) {
  out = out || [];
  const to = UPGRADES[u.type];
  if (!to) return { ok: false, why: "No upgrade path" };
  const d = UNITS[to];
  if (d.tech && !st.civs[u.civ].techs.includes(d.tech))
    return { ok: false, why: "Needs " + TECHS.find(t => t.id === d.tech).name };
  if (d.res && !civResources(st, u.civ).access.includes(d.res))
    return { ok: false, why: "Needs " + RESOURCES[d.res].name };
  if (ownerAt(st, u.x, u.y) !== u.civ && d.domain !== "water")
    return { ok: false, why: "Upgrade inside your own borders" };
  const cost = upgradeCost(st, u);
  if (st.civs[u.civ].gold < cost) return { ok: false, why: "Needs " + cost + " gold" };
  st.civs[u.civ].gold -= cost;
  const frac = u.hp / u.maxHp;
  u.type = to; u.maxHp = 10 + (u.civ === 1 ? 2 : 0) + unitLevel(u) * 2;
  u.hp = Math.max(1, Math.round(u.maxHp * frac)); u.moves = 0;
  out.push(addEvent(st, CIVDEF[u.civ].name + " upgraded a unit to " + d.name + " for " + cost + " gold.", "built", u.x, u.y));
  return { ok: true, type: to, cost };
}
function canFound(st, x, y) {
  if (!TERRAIN[tile(st, x, y).t].pass) return { ok: false, why: "Land only" };
  if (campAt(st, x, y)) return { ok: false, why: "Clear the Hollow camp first" };
  if (st.cities.some(c => Math.abs(c.x - x) + Math.abs(c.y - y) < 4))
    return { ok: false, why: "Needs 4 tiles from every city" };
  return { ok: true };
}
function foundWithSettler(st, u, out) {
  out = out || [];
  if (u.type !== "settler") return { ok: false };
  const c = canFound(st, u.x, u.y); if (!c.ok) return c;
  const city = foundCity(st, u.civ, u.x, u.y, false);
  st.units = st.units.filter(x => x !== u);
  out.push(addEvent(st, CIVDEF[u.civ].name + " founded " + city.name + ".", "founded", city.x, city.y));
  updateFog(st);
  return { ok: true, city };
}
function snapshotHistory(st) {
  st.history = st.history || [];
  if (st.history.length && st.history[st.history.length - 1].turn === st.turn) return;
  st.history.push({ turn: st.turn, civs: [0,1,2,3].map(id => ({ id,
    score: score(st, id), power: power(st, id), gold: st.civs[id].gold,
    sci: st.civs[id].alive ? civRates(st, id).sci : 0, culture: civCulture(st, id),
    cities: civCities(st, id).length, techs: st.civs[id].techs.length,
    pop: civCities(st, id).reduce((a, c) => a + c.pop, 0) })) });
  if (st.history.length > 140) st.history.shift();
}
function landShares(st) {
  const owned = [0,0,0,0]; let land = 0;
  for (let y = 0; y < st.h; y++) for (let x = 0; x < st.w; x++) {
    if (tile(st, x, y).t === "water") continue;
    land++; const o = ownerAt(st, x, y); if (o != null) owned[o]++;
  }
  return { land, owned, share: owned.map(n => land ? n / land : 0) };
}
function projectedVotes(st) {
  const votes = [0,0,0,0], ballots = {};
  for (const c of st.civs.filter(c => c.alive)) {
    let best = c.id, bv = 38; // iteration 11: at 25, healed relations plus one deal handed passive empires the council
    for (const o of st.civs.filter(o => o.alive && o.id !== c.id)) {
      const v = st.relations[c.id][o.id] - (st.wars[c.id][o.id] ? 80 : 0) +
        (st.deals || []).filter(d => (d.from === c.id && d.to === o.id) || (d.from === o.id && d.to === c.id)).length * 12;
      if (v > bv) { bv = v; best = o.id; }
    }
    votes[best]++; ballots[c.id] = best;
  }
  return { votes, ballots };
}
function callCouncil(st, id, out) {
  out = out || [];
  if (st.victories && !st.victories.diplomacy)
    return { ok: false, why: "Council victory is switched off in this game" };
  if (!st.civs[id].techs.includes("signals") && !ownsBuilding(st, id, "spire"))
    return { ok: false, why: "Needs Signal Towers or the Signal Spire" };
  if (st.turn - (st.council.lastTurn || -99) < 10)
    return { ok: false, why: "The council already met. Ten turns between votes" };
  st.council.lastTurn = st.turn;
  const { votes, ballots } = projectedVotes(st);
  const alive = st.civs.filter(c => c.alive).length;
  st.council.lastVote = { turn: st.turn, caller: id, votes, ballots };
  out.push(addEvent(st, CIVDEF[id].name + " called a council vote: " +
    votes.map((v, i) => CIVDEF[i].name + " " + v).join(", ") + ".", "peace"));
  pushPopup(st, "council", "Council vote: " + votes.map((v, i) => CIVDEF[i].name + " " + v).join(", ") + ".", { votes });
  const winner = votes.findIndex(v => v > alive / 2);
  if (winner >= 0 && !st.over)
    st.over = { winner, kind: "diplomacy", text: "The council chose " + CIVDEF[winner].name + ". Relations were the army." };
  return { ok: true, votes, ballots, winner: winner >= 0 ? winner : null };
}
function victoryProgress(st) {
  const shares = landShares(st);
  const pops = [0,1,2,3].map(i => civCities(st, i).reduce((a, c) => a + c.pop, 0));
  const totalPop = pops.reduce((a, b) => a + b, 0) || 1;
  const cultures = [0,1,2,3].map(i => civCulture(st, i));
  // Culture compounds late, so linear goals were fantasy in quick games
  // (sims topped near 370 against 521) and soft in long ones.
  const cultureGoal = st.maxTurns <= 50 ? 340 : st.maxTurns >= 90 ? 1320 : 820;
  const cultureRatio = st.maxTurns <= 50 ? 1.6 : 1.8;
  const votes = projectedVotes(st).votes;
  return { cultureGoal, cultureRatio, land: shares.land, civs: [0,1,2,3].map(id => {
    const nextCulture = Math.max(1, ...cultures.filter((c, i) => i !== id));
    return { id, alive: st.civs[id].alive, score: score(st, id),
      conquest: { rivalsLeft: st.civs.filter(c => c.alive && c.id !== id).length },
      domination: { land: shares.share[id], pop: pops[id] / totalPop, needLand: 0.52, needPop: 0.55,
        pct: Math.min(1, Math.min(shares.share[id] / 0.52, (pops[id] / totalPop) / 0.55)) },
      culture: { total: cultures[id], goal: cultureGoal, ratio: cultures[id] / nextCulture,
        pct: Math.min(1, Math.min(cultures[id] / cultureGoal, (cultures[id] / nextCulture) / cultureRatio)) },
      science: { parts: PROJECTS.filter(p => ownsBuilding(st, id, p)).length, of: 3,
        pct: PROJECTS.filter(p => ownsBuilding(st, id, p)).length / 3,
        unlocked: st.civs[id].techs.includes("signals") },
      diplomacy: { votes: votes[id], of: st.civs.filter(c => c.alive).length,
        canCall: st.civs[id].techs.includes("signals") || ownsBuilding(st, id, "spire") },
      era: civEra(st, id), techs: st.civs[id].techs.length };
  }) };
}
function checkEnd(st) {
  snapshotHistory(st);
  if (st.over) return st.over;
  const alive = st.civs.filter(c => c.alive);
  if (!st.civs[0].alive) {
    st.over = { winner: alive.slice().sort((a, b) => score(st, b.id) - score(st, a.id))[0].id,
      kind: "defeat", text: "Your last city fell." };
    return st.over;
  }
  if (alive.length === 1) {
    st.over = { winner: alive[0].id, kind: "conquest", text: "Every rival empire is gone." };
    return st.over;
  }
  const vp = victoryProgress(st);
  for (const v of vp.civs) {
    if (!v.alive) continue;
    if ((!st.victories || st.victories.science) && v.science.parts >= 3) { st.over = { winner: v.id, kind: "science",
      text: "The Relay Array speaks, and the continent listens to " + CIVDEF[v.id].name + "." }; break; }
    if ((!st.victories || st.victories.culture) && v.culture.total >= vp.cultureGoal && v.culture.ratio >= vp.cultureRatio) {
      st.over = { winner: v.id, kind: "culture",
        text: CIVDEF[v.id].name + " won the culture war. Borders followed the songs." }; break; }
    if ((!st.victories || st.victories.domination) && v.domination.land >= 0.52 && v.domination.pop >= 0.55) {
      st.over = { winner: v.id, kind: "domination",
        text: CIVDEF[v.id].name + " holds the land and the people. The rest is paperwork." }; break; }
  }
  if (!st.over && st.turn > st.maxTurns) {
    const ranked = alive.slice().sort((a, b) => score(st, b.id) - score(st, a.id));
    st.over = { winner: ranked[0].id, kind: "score",
      text: "The age ended at turn " + st.maxTurns + ". Highest score wins, diplomacy included." };
  }
  return st.over;
}
function demographics(st) {
  const shares = landShares(st);
  const rows = [0,1,2,3].map(id => {
    const cities = civCities(st, id), rates = st.civs[id].alive ? civRates(st, id) : { commerce: 0, sci: 0 };
    const pop = cities.reduce((a, c) => a + c.pop, 0);
    const moods = cities.map(c => cityYields(st, c));
    return { id, name: CIVDEF[id].name, alive: st.civs[id].alive, population: pop,
      cities: cities.length, land: shares.owned[id], landShare: shares.share[id],
      production: moods.reduce((a, y) => a + y.prod, 0), commerce: rates.commerce,
      science: rates.sci, culture: civCulture(st, id), power: power(st, id),
      approval: pop ? Math.round(100 * clamp(moods.reduce((a, y) => a + Math.min(y.happy, y.unhappy), 0) /
        Math.max(1, moods.reduce((a, y) => a + y.unhappy, 0)), 0, 1)) : 0,
      literacy: pop ? Math.round(100 * cities.filter(c => c.buildings.includes("library"))
        .reduce((a, c) => a + c.pop, 0) / pop) : 0,
      score: score(st, id), techs: st.civs[id].techs.length, era: civEra(st, id) };
  });
  for (const k of ["population","land","production","commerce","science","culture","power","approval","literacy","score"]) {
    const order = rows.slice().sort((a, b) => b[k] - a[k]);
    rows.forEach(r => { r.ranks = r.ranks || {}; r.ranks[k] = order.indexOf(r) + 1; });
  }
  return { rows, topCities: st.cities.slice()
    .sort((a, b) => (b.pop * 10 + (b.culture || 0) / 5) - (a.pop * 10 + (a.culture || 0) / 5))
    .slice(0, 5).map(c => ({ name: c.name, civ: c.civ, pop: c.pop, culture: c.culture || 0,
      buildings: c.buildings.length })) };
}
function advisors(st, id) {
  id = id == null ? 0 : id;
  const civ = st.civs[id], cities = civCities(st, id), rates = civRates(st, id);
  const res = civResources(st, id), vp = victoryProgress(st);
  const cityRows = cities.map(c => { const y = cityYields(st, c);
    return { id: c.id, name: c.name, x: c.x, y: c.y, pop: c.pop, hp: c.hp, capital: c.capital,
      foodNet: y.foodNet, prod: y.prod, commerce: y.commerce, sci: y.sci, gold: y.gold,
      corruption: y.corruption, waste: y.waste, culture: c.culture || 0, culturePerTurn: y.culture,
      happy: y.happy, unhappy: y.unhappy, disorder: y.disorder, loyalty: c.loyalty,
      queue: productionQueue(st, c), prodBank: c.prodBank, buildings: c.buildings.slice(),
      specialists: Object.assign({}, c.specialists), upkeep: y.upkeep, connected: y.connected }; });
  const warn = [];
  if (rates.disorder) warn.push(rates.disorder + " cit" + (rates.disorder > 1 ? "ies" : "y") + " in disorder");
  if (rates.goldNet < 0) warn.push("losing " + (-rates.goldNet) + " gold a turn");
  if (!civ.research && availableTechs(st, id).length) warn.push("no research picked");
  if (cities.some(c => !c.queue)) warn.push("a city builds nothing");
  if (cities.some(c => (c.loyalty == null ? 100 : c.loyalty) < 40)) warn.push("a city may flip");
  if (civ.anarchy) warn.push("anarchy: no taxes or research");
  return {
    domestic: { cities: cityRows, rates, gold: civ.gold, sliders: Object.assign({ tax: 100 - civ.sliders.sci - civ.sliders.lux }, civ.sliders),
      government: civ.government, governments: Object.keys(GOVERNMENTS), anarchy: civ.anarchy,
      weariness: civ.weariness || 0, warnings: warn },
    science: { era: civEra(st, id), eraName: ERAS[civEra(st, id)], research: civ.research,
      queue: (civ.researchQueue || []).slice(), bank: civ.scienceBank, perTurn: rates.sci,
      known: civ.techs.slice(), available: availableTechs(st, id).map(t => t.id),
      costs: Object.fromEntries(TECHS.map(t => [t.id, techCost(st, id, t.id)])),
      warnings: !civ.research && availableTechs(st, id).length ? ["no research picked"] : [] },
    military: { units: civUnits(st, id).map(u => ({ id: u.id, type: u.type, x: u.x, y: u.y,
        hp: u.hp, maxHp: u.maxHp, level: unitLevel(u), xp: u.xp || 0, job: u.job, automate: !!u.automate })),
      power: power(st, id), freeSupport: rates.freeSupport, unitSupport: rates.unitSupport,
      rivals: [0,1,2,3].filter(i => i !== id).map(i => ({ id: i, power: power(st, i),
        units: civUnits(st, i).length, war: st.wars[id][i],
        intel: !!((st.intel || {})[id + ":" + i] && st.intel[id + ":" + i] >= st.turn) })),
      warnings: rates.unitSupport > 8 ? ["support is " + rates.unitSupport + " gold a turn"] : [] },
    foreign: { rivals: [0,1,2,3].filter(i => i !== id).map(i => ({ id: i, alive: st.civs[i].alive,
        relations: st.relations[id][i], war: st.wars[id][i], era: civEra(st, i),
        government: st.civs[i].government, reputationBroken: (st.civs[i].reputationUntil || 0) > st.turn,
        passage: hasPassage(st, id, i),
        reasons: st.memory.filter(m => (m.from === id && m.to === i) || (m.from === i && m.to === id)).slice(-3) })),
      offers: (st.tradeOffers || []).filter(o => o.to === id), council: st.council,
      votes: projectedVotes(st), warnings: (st.tradeOffers || []).some(o => o.to === id) ? ["a trade offer is waiting"] : [] },
    trade: { resources: res, deals: (st.deals || []).filter(d => d.from === id || d.to === id),
      goldPerTurn: rates.deals,
      rivals: [0,1,2,3].filter(i => i !== id && st.civs[i].alive).map(i => ({ id: i,
        surplus: civResources(st, i).surplus,
        techsYouLack: st.civs[i].techs.filter(t => !civ.techs.includes(t)),
        techsTheyLack: civ.techs.filter(t => !st.civs[i].techs.includes(t)), gold: st.civs[i].gold })),
      warnings: !res.strategic.length ? ["no strategic resource. Pike Guards carry the army"] : [] },
    culture: { total: civCulture(st, id), perTurn: rates.culture, goal: vp.cultureGoal,
      cities: cityRows.map(c => ({ name: c.name, culture: c.culture, perTurn: c.culturePerTurn, loyalty: c.loyalty })),
      wonders: Object.assign({}, st.wonders), progress: vp.civs[id],
      warnings: cityRows.some(c => c.loyalty < 40) ? ["loyalty trouble on a border"] : [] },
    victory: vp, demographics: demographics(st) };
}

/* ---- diplomacy actions (legal set, shared by human, heuristic, model) ---- */
function legalDiplomacy(st, id, target) {
  if (target == null || target === id || !st.civs[target] || !st.civs[target].alive) return ["none"];
  const out = ["none"];
  if (!st.wars[id][target]) out.push("declare_war");
  if (st.wars[id][target] && !st.offers.some(o => o.from === id && o.to === target)) out.push("offer_peace");
  if (st.offers.some(o => o.from === target && o.to === id)) out.push("accept_peace", "reject_peace");
  if (st.civs[id].gold >= 20) out.push("tribute");
  return out;
}
function applyDiplomacy(st, id, action, target, out) {
  out = out || [];
  if (!legalDiplomacy(st, id, target).includes(action)) return { ok: false, why: "Not a legal action now" };
  if (action === "declare_war") declareWar(st, id, target, out);
  else if (action === "offer_peace") {
    st.offers.push({ from: id, to: target, turn: st.turn });
    out.push(addEvent(st, CIVDEF[id].name + " offered peace to " + CIVDEF[target].name + ".", "peace"));
    addChat(st, { kind: "system", text: CIVDEF[id].leader + " offers peace to " + CIVDEF[target].name + "." });
    trigger(st, target, "a peace offer is waiting");
  } else if (action === "accept_peace") makePeace(st, id, target, out);
  else if (action === "reject_peace") {
    st.offers = st.offers.filter(o => !(o.from === target && o.to === id));
    remember(st, id, target, "snub", CIVDEF[id].name + " rejected a peace offer", -8);
    out.push(addEvent(st, CIVDEF[id].name + " rejected the peace offer.", "war"));
  } else if (action === "tribute") {
    st.civs[id].gold -= 20; st.civs[target].gold += 20;
    remember(st, id, target, "tribute", CIVDEF[id].name + " paid 20 gold tribute to " + CIVDEF[target].name, 16);
    out.push(addEvent(st, CIVDEF[id].name + " paid 20 gold to " + CIVDEF[target].name + ".", "peace"));
    trigger(st, target, "you were paid tribute");
  }
  return { ok: true };
}
function recordPlayerChat(st, text, to) {
  text = String(text || "").trim().slice(0, 300); if (!text) return null;
  if (to == null) { // address by name or @name
    const low = text.toLowerCase();
    for (let i = 1; i < 4; i++) {
      const names = [CIVDEF[i].leader.toLowerCase(), CIVDEF[i].leader.split(" ").pop().toLowerCase(), CIVDEF[i].name.toLowerCase()];
      if (names.some(n => low.includes(n))) { to = i; break; }
    }
  }
  const m = addChat(st, { kind: "player", civ: 0, to: to == null ? null : to, text });
  st.tutorial.chatted = true;
  if (to != null && to > 0) {
    trigger(st, to, "the player spoke to you directly");
    const low = text.toLowerCase();
    if (/\b(attack|destroy|crush|war|kill|take your|coming for)\b/.test(low))
      remember(st, 0, to, "threat", "PARKS threatened " + CIVDEF[to].name + " in chat", -8);
    else if (/\b(peace|friend|ally|trade|respect|deal)\b/.test(low))
      remember(st, 0, to, "kind", "PARKS spoke well to " + CIVDEF[to].name, 4);
    else if (/\b(stupid|weak|pathetic|coward|fool|trash)\b/.test(low))
      remember(st, 0, to, "insult", "PARKS insulted " + CIVDEF[to].name + " in chat", -6);
  }
  return m;
}

/* ---- the bargaining table ----
   One schema for everything fungible: {gold, gpt, techs:[], resources:[],
   map, passage, alliance: targetId|null, peace}. Ongoing parts (gpt,
   resources, passage) run 6 turns. The engine prices every item; a model
   never sets a number, it only reacts in chat to what the ledger did. */
function cleanItems(items) {
  items = items || {};
  return { gold: Math.max(0, Math.floor(items.gold || 0)), gpt: Math.max(0, Math.floor(items.gpt || 0)),
    techs: [...new Set(items.techs || [])], resources: [...new Set(items.resources || [])],
    map: !!items.map, passage: !!items.passage, peace: !!items.peace,
    alliance: items.alliance == null ? null : items.alliance };
}
function tradeValue(st, giver, receiver, items) {
  const it = cleanItems(items); let v = it.gold + it.gpt * 6;
  for (const t of it.techs) { const d = TECHS.find(x => x.id === t);
    if (d && !st.civs[receiver].techs.includes(t)) v += Math.round(d.cost * 0.85); }
  for (const r of it.resources) if (RESOURCES[r])
    v += RESOURCES[r].kind === "strategic" ? 80 : 55;
  if (it.map) v += 40;
  if (it.passage) v += 30;
  if (it.peace) v += 50;
  if (it.alliance != null) v += 90;
  return v;
}
function validateTrade(st, from, to, offer, ask) {
  offer = cleanItems(offer); ask = cleanItems(ask);
  if (from === to || !st.civs[from] || !st.civs[to] || !st.civs[from].alive || !st.civs[to].alive)
    return { ok: false, why: "No such empire" };
  const side = (giver, receiver, it) => {
    if (it.gold > st.civs[giver].gold) return CIVDEF[giver].name + " does not have that gold";
    if (it.gpt > 12) return "Gold per turn caps at 12";
    if ((st.civs[giver].reputationUntil || 0) > st.turn && (it.gpt || it.resources.length))
      return CIVDEF[giver].name + " broke a deal. Lump sums only until turn " + st.civs[giver].reputationUntil;
    for (const t of it.techs) {
      if (!st.civs[giver].techs.includes(t)) return CIVDEF[giver].name + " does not know " + t;
      if (st.civs[receiver].techs.includes(t)) return CIVDEF[receiver].name + " already knows " + t;
    }
    const res = civResources(st, giver);
    for (const r of it.resources)
      if (!res.surplus.includes(r)) return CIVDEF[giver].name + " has no surplus " + (RESOURCES[r] ? RESOURCES[r].name : r);
    if (it.alliance != null && (it.alliance === giver || it.alliance === receiver ||
        !st.civs[it.alliance] || !st.civs[it.alliance].alive)) return "That alliance target makes no sense";
    return null;
  };
  const bad = side(from, to, offer) || side(to, from, ask);
  if (bad) return { ok: false, why: bad };
  if (!tradeValue(st, from, to, offer) && !tradeValue(st, to, from, ask))
    return { ok: false, why: "An empty table" };
  return { ok: true, offer, ask,
    offerValue: tradeValue(st, from, to, offer), askValue: tradeValue(st, to, from, ask) };
}
function applyTrade(st, from, to, offer, ask, out) {
  out = out || [];
  const give = (giver, receiver, it) => {
    st.civs[giver].gold -= it.gold; st.civs[receiver].gold += it.gold;
    it.techs.forEach(t => { const d = TECHS.find(x => x.id === t);
      if (d) learnTech(st, receiver, d, out, false); });
    if (it.map && receiver === 0)
      civCities(st, giver).forEach(c => { for (let y = c.y - 4; y <= c.y + 4; y++)
        for (let x = c.x - 4; x <= c.x + 4; x++) if (inB(st, x, y)) st.explored[y * st.w + x] = true; });
    if (it.map) st.intel[receiver + ":" + giver] = st.turn + 20;
  };
  give(from, to, offer); give(to, from, ask);
  if (offer.peace || ask.peace) makePeace(st, from, to, out);
  const ongoing = offer.gpt || ask.gpt || offer.resources.length || ask.resources.length ||
    offer.passage || ask.passage;
  let deal = null;
  if (ongoing) {
    deal = { id: st.uid++, from, to, turn: st.turn, ends: st.turn + 6, offer, ask };
    st.deals.push(deal);
  }
  const ally = offer.alliance != null ? offer.alliance : ask.alliance;
  remember(st, from, to, "trade", CIVDEF[from].name + " and " + CIVDEF[to].name + " closed a deal" +
    (deal ? " for 6 turns" : ""), 10);
  st.stats.trades++;
  out.push(addEvent(st, CIVDEF[from].name + " and " + CIVDEF[to].name + " closed a deal.", "peace"));
  if (ally != null) { // an alliance is a war with a receipt
    declareWar(st, from, ally, out, "alliance"); declareWar(st, to, ally, out, "alliance");
  }
  trigger(st, to, "a deal just closed"); trigger(st, from, "a deal just closed");
  return { ok: true, accepted: true, deal };
}
function proposeTrade(st, from, to, offer, ask, out) {
  out = out || [];
  const v = validateTrade(st, from, to, offer, ask);
  if (!v.ok) return v;
  if (to === 0) { // the human decides, in a popup, not in this function
    const pending = { id: st.uid++, from, to, turn: st.turn, offer: v.offer, ask: v.ask,
      offerValue: v.offerValue, askValue: v.askValue };
    st.tradeOffers.push(pending); st.stats.tradeOffers++;
    pushPopup(st, "deal_offer", CIVDEF[from].leader + " proposes a deal. Their side is worth about " +
      v.offerValue + ", yours about " + v.askValue + ".", { offerId: pending.id, from });
    trigger(st, from, "you made the player an offer");
    addChat(st, { kind: "system", text: CIVDEF[from].name + " put a deal on the table. See the bargaining table." });
    return { ok: true, pending, offerValue: v.offerValue, askValue: v.askValue };
  }
  // AI pricing from the ledger: personality, relations, war, reputation.
  let factor = to === 3 ? 1.1 : to === 1 ? 1.0 : 0.95;
  factor -= clamp(st.relations[to][from], -60, 60) / 300;
  if (st.wars[to][from] && !(v.offer.peace || v.ask.peace)) factor += 0.5;
  if ((st.civs[from].reputationUntil || 0) > st.turn) factor += 0.25;
  const accepted = v.offerValue >= v.askValue * factor;
  if (!accepted) {
    remember(st, from, to, "snub", CIVDEF[to].name + " rejected a deal from " + CIVDEF[from].name, -3);
    trigger(st, to, "you rejected a cheap deal");
    return { ok: true, accepted: false, offerValue: v.offerValue, askValue: v.askValue,
      why: CIVDEF[to].leader + " prices that at about " + Math.round(v.askValue * factor) };
  }
  const r = applyTrade(st, from, to, v.offer, v.ask, out);
  return Object.assign(r, { offerValue: v.offerValue, askValue: v.askValue });
}
function respondTrade(st, offerId, accept, out) {
  out = out || [];
  const o = (st.tradeOffers || []).find(x => x.id === offerId);
  if (!o) return { ok: false, why: "That offer is gone" };
  st.tradeOffers = st.tradeOffers.filter(x => x !== o);
  if (!accept) {
    remember(st, o.to, o.from, "snub", CIVDEF[o.to].name + " rejected a deal", -4);
    trigger(st, o.from, "your deal was rejected");
    return { ok: true, accepted: false };
  }
  const v = validateTrade(st, o.from, o.to, o.offer, o.ask);
  if (!v.ok) return v; // gold moved since the offer: revalidate, never mint
  return applyTrade(st, o.from, o.to, v.offer, v.ask, out);
}
function cancelDeal(st, id, dealId, out) {
  out = out || [];
  const d = (st.deals || []).find(x => x.id === dealId && (x.from === id || x.to === id));
  if (!d) return { ok: false, why: "No such deal" };
  st.deals = st.deals.filter(x => x !== d);
  const other = d.from === id ? d.to : d.from;
  st.civs[id].reputationUntil = st.turn + 20; st.stats.dealsBroken++;
  remember(st, id, other, "broken", CIVDEF[id].name + " tore up a deal early", -18);
  trigger(st, other, "a deal with you was broken");
  return { ok: true };
}

/* ---- espionage: gold into information or tempo, priced off the target ---- */
function missionCost(st, from, target, kind) {
  const cities = civCities(st, target);
  const discount = st.civs[from].techs.includes("quiet") ? 0.7 : 1;
  const base = kind === "investigate" ? 25 + cities.length * 5
    : kind === "stealPlans" ? 55
    : kind === "sabotage" ? 40 + Math.max(0, ...cities.map(c => c.prodBank))
    : kind === "stealTech" ? Math.round(0.6 * Math.max(40,
        ...st.civs[target].techs.filter(t => !st.civs[from].techs.includes(t))
          .map(t => TECHS.find(x => x.id === t).cost), 40))
    : null;
  return base == null ? null : Math.round(base * discount);
}
function espionage(st, from, target, kind, opts) {
  opts = opts || {}; const out = opts.out || [];
  if (!MISSIONS[kind] || from === target || !st.civs[target] || !st.civs[target].alive)
    return { ok: false, why: "No such mission" };
  if ((st.civs[from].spyCooldown[target] || 0) > st.turn)
    return { ok: false, why: "Your last agent there was caught. Wait until turn " + st.civs[from].spyCooldown[target] };
  const cost = missionCost(st, from, target, kind) * (opts.safe ? 2 : 1);
  if (st.civs[from].gold < cost) return { ok: false, why: "Needs " + cost + " gold", cost };
  if (kind === "stealTech" && !st.civs[target].techs.some(t => !st.civs[from].techs.includes(t)))
    return { ok: false, why: "They know nothing you do not", cost };
  st.civs[from].gold -= cost; st.stats.missions++;
  const chance = kind === "investigate" ? 1
    : (opts.safe ? 0.82 : 0.62) + (st.civs[from].techs.includes("quiet") ? 0.08 : 0);
  if (rand(st) > chance) {
    st.civs[from].spyCooldown[target] = st.turn + 5;
    remember(st, from, target, "spy", CIVDEF[target].name + " caught a " + CIVDEF[from].name + " agent", -14);
    trigger(st, target, "you caught a spy");
    out.push(addEvent(st, CIVDEF[target].name + " caught an agent. The chat will hear about it.", "bad"));
    return { ok: true, success: false, caught: true, cost };
  }
  const result = { ok: true, success: true, cost, kind };
  if (kind === "investigate" || kind === "stealPlans") {
    st.intel[from + ":" + target] = st.turn + (kind === "stealPlans" ? 10 : 6);
    result.intel = { gold: st.civs[target].gold, techs: st.civs[target].techs.slice(),
      government: st.civs[target].government, sliders: Object.assign({}, st.civs[target].sliders),
      cities: civCities(st, target).map(c => ({ name: c.name, x: c.x, y: c.y, pop: c.pop,
        queue: c.queue, prodBank: c.prodBank, buildings: c.buildings.slice(), culture: c.culture })),
      units: kind === "stealPlans" ? civUnits(st, target).map(u => ({ type: u.type, x: u.x, y: u.y, hp: u.hp })) : undefined };
    if (from === 0) civCities(st, target).forEach(c => {
      for (let y = c.y - 3; y <= c.y + 3; y++) for (let x = c.x - 3; x <= c.x + 3; x++)
        if (inB(st, x, y)) st.explored[y * st.w + x] = true; });
  } else if (kind === "stealTech") {
    const options = st.civs[target].techs.filter(t => !st.civs[from].techs.includes(t));
    const stolen = options[Math.floor(rand(st) * options.length)];
    const t = TECHS.find(x => x.id === stolen);
    learnTech(st, from, t, out, false); result.tech = t.id;
  } else if (kind === "sabotage") {
    const city = civCities(st, target).slice().sort((a, b) => b.prodBank - a.prodBank)[0];
    if (city) { result.city = city.name; result.burned = city.prodBank; city.prodBank = 0;
      trigger(st, target, "a build was sabotaged"); }
  }
  return result;
}

/* ---- heuristic governors: the shipped game with zero models ---- */
/* No canned leader lines, by rule (Ian, Dec 11): if a line did not
   come from a model, the leader says nothing. Governors move silently. */
function pick(st, arr) { return arr[Math.floor(rand(st) * arr.length) % arr.length]; }
function nearestRival(st, id) {
  let best = null;
  for (let i = 0; i < 4; i++) { if (i === id || !st.civs[i].alive) continue;
    let d = 999;
    civCities(st, id).forEach(a => civCities(st, i).forEach(b => { d = Math.min(d, man(a, b)); }));
    if (!best || d < best.d) best = { id: i, d }; }
  return best;
}
function heuristicOrders(st, id, reason) {
  const civ = st.civs[id], cities = civCities(st, id), army = civUnits(st, id).filter(u => UNITS[u.type].str > 0 && UNITS[u.type].domain !== "water");
  const atWar = [0,1,2,3].filter(i => i !== id && st.wars[id][i] && st.civs[i].alive);
  const offer = st.offers.find(o => o.to === id);
  let stance = civ.stance, target = civ.target, diplomacy = "none", mood = null;
  if (offer) {
    target = offer.from;
    const losing = power(st, id) < power(st, target) * 1.1;
    diplomacy = (id === 2 || losing || st.relations[id][target] > -25 ||
      power(st, id) < power(st, target) * 1.6) ? "accept_peace" : "reject_peace";
    mood = diplomacy === "accept_peace" ? "peace" : "war";
    stance = diplomacy === "accept_peace" ? "economy" : "war";
  } else if (atWar.length) {
    target = atWar.sort((a, b) => power(st, a) - power(st, b))[0];
    stance = "war"; mood = /attacked|lost/.test(reason || "") ? "hurt" : "war";
    const warStart = st.memory.filter(m => m.kind === "war" &&
      ((m.from === id && m.to === target) || (m.from === target && m.to === id))).pop();
    const longWar = warStart && st.turn - warStart.turn > 12;
    if ((st.turn > 20 && power(st, id) < power(st, target) * 0.6) || longWar) diplomacy = "offer_peace";
  } else {
    let near = nearestRival(st, id);
    const ranked0 = st.civs.filter(c => c.alive && c.id !== id)
      .sort((a, b) => score(st, b.id) - score(st, a.id))[0];
    if (ranked0 && st.turn > st.maxTurns * 0.45 && score(st, ranked0.id) > score(st, id) + 110)
      near = { id: ranked0.id, d: 0 };
    const wantCities = 4;
    if (cities.length < wantCities && st.turn < st.maxTurns - 12) stance = "expand";
    else if (army.length < cities.length * 2 + 1) stance = "military";
    else stance = id === 3 ? "economy" : id === 2 ? "economy" : "military";
    // Picking a fight: Vex early and often, Duro only at weakness, Mira almost never.
    if (near && st.turn >= 14 && army.length >= 4) {
      const weak = power(st, near.id) < power(st, id) * 0.95;
      const grudge = st.relations[id][near.id] < -25;
      const leader = score(st, near.id) > score(st, id) + 110 && st.turn > st.maxTurns * 0.45;
      if ((id === 1 && ((power(st, id) > power(st, near.id) * 1.15) || grudge || leader)) ||
          (id === 3 && (weak && power(st, near.id) < power(st, id) * 0.7 || grudge || leader)) ||
          (id === 2 && st.relations[id][near.id] < -60)) {
        stance = "war"; target = near.id; diplomacy = "declare_war"; mood = "war";
      }
    }
    if (target != null && (!st.civs[target] || !st.civs[target].alive)) target = near ? near.id : null;
    if (target == null && near) target = near.id;
  }
  if (!mood) mood = reason === "opening" ? "open"
    : /spoke/.test(reason || "") ? "reply"
    : /tribute/.test(reason || "") ? "paid"
    : /attacked|lost/.test(reason || "") ? "hurt" : stance;
  // Silent by rule: governor orders never carry a chat line.
  return { chat: null, stance, diplomacy, target: target == null ? null : target, source: "heuristic" };
}

function aiResearch(st, id, force) {
  const civ = st.civs[id]; if (civ.research) return;
  // A model leader owns this choice. Science banks safely until its next
  // council; force is the governor fallback after failure or benching.
  if (id > 0 && st.models[id] && !force) return;
  if ((civ.researchQueue || []).length) { civ.research = civ.researchQueue.shift(); return; }
  const order = id === 1 ? ["mining","bronze","archery","agri","horse","writing","trade","iron","constr","siege","law","engineer","oath","coinage","forges","industry","press","finance","charts","signals","rites","sailing","highrites","quiet","stages"]
    : id === 2 ? ["agri","rites","writing","trade","mining","sailing","archery","bronze","horse","law","highrites","coinage","constr","engineer","iron","press","stages","signals","finance","charts","forges","oath","siege","industry","quiet"]
    : id === 3 ? ["mining","writing","trade","sailing","agri","bronze","archery","horse","coinage","law","constr","iron","engineer","oath","finance","press","signals","charts","forges","industry","siege","rites","highrites","quiet","stages"]
    : ["agri","mining","writing","trade","archery","bronze","horse","rites","sailing","law","constr","coinage","iron","engineer","siege","oath","press","signals","forges","finance","charts","industry","highrites","stages","quiet"];
  const avail = availableTechs(st, id).map(t => t.id);
  civ.research = order.find(t => avail.includes(t)) || avail[0] || null;
}
function aiGovern(st, id, out, allow) {
  allow = allow || { government: true, sliders: true };
  const civ = st.civs[id], rates = civRates(st, id);
  const atWar = [0,1,2,3].some(i => i !== id && st.wars[id][i] && st.civs[i].alive);
  // Governments: timed, not twitchy. Anarchy costs a real turn.
  if (allow.government && !civ.anarchy && st.turn > 4) {
    let want = null;
    if (civ.techs.includes("signals") && (id === 2 || civCities(st, id).length >= 5) && !atWar) want = "relay";
    else if (civ.techs.includes("coinage") && !atWar && id !== 1) want = "ledger";
    else if (civ.techs.includes("bronze") && (atWar || id === 1 || civ.government === "hearth")) want = "council";
    if (want && want !== civ.government &&
        !(civ.government === "ledger" && want === "council" && (civ.weariness || 0) < 18) &&
        !(civ.government === "relay"))
      setGovernment(st, id, want, out);
  }
  // Sliders answer the treasury and the streets, in that order.
  if (!allow.sliders) { /* model economy choice stands */ }
  else if (rates.disorder || civCities(st, id).some(c => c.pop >= 8)) setSliders(st, id, 50, 20);
  else if (rates.goldNet < -2 || civ.gold < 15) setSliders(st, id, 40, 10);
  else if (civ.gold > 160 && rates.goldNet > 0) setSliders(st, id, 70, 10);
  else if (atWar) setSliders(st, id, 50, 10);
  else setSliders(st, id, 60, 10);
  for (const city of civCities(st, id)) {
    const y = cityYields(st, city);
    if (y.disorder && city.pop >= 4) setSpecialists(st, city, { entertainer: 1 });
    else if (!y.disorder && specialistCount(city)) setSpecialists(st, city, {});
  }
}
function aiProduction(st, id) {
  const civ = st.civs[id], cities = civCities(st, id);
  const units = civUnits(st, id);
  const mil = units.filter(u => UNITS[u.type].str > 0 && UNITS[u.type].domain !== "water");
  let settlers = units.filter(u => u.type === "settler").length + cities.filter(c => c.queue === "settler").length;
  let workers = units.filter(u => u.type === "worker").length + cities.filter(c => c.queue === "worker").length;
  let ships = units.filter(u => UNITS[u.type].domain === "water").length +
    cities.filter(c => c.queue && UNITS[c.queue] && UNITS[c.queue].domain === "water").length;
  let siege = units.filter(u => UNITS[u.type].bombard && UNITS[u.type].domain !== "water").length;
  const strongest = cities.slice().sort((a, b) => cityYields(st, b).prod - cityYields(st, a).prod)[0];
  const wonderPrefs = id === 1 ? ["choir","oathhall","beacon","spire"]
    : id === 2 ? ["harvest","gardens","beacon","spire","starharbor"]
    : id === 3 ? ["vault","beacon","starharbor","spire","oathhall"]
    : ["beacon","harvest","vault","spire","gardens"];
  for (const city of cities) {
    if (city.queue && canBuild(st, city, city.queue).ok &&
        !(civ.stance === "war" && BUILDINGS[city.queue] && !BUILDINGS[city.queue].wonder && city.prodBank < 8)) continue;
    city.queue = null;
    const y = cityYields(st, city);
    const best = ["guard","knight","swordsman","pikeman","horseman","spearman","archer","warrior"]
      .find(u => canBuild(st, city, u).ok);
    const garrison = units.some(u => Math.abs(u.x - city.x) + Math.abs(u.y - city.y) <= 1 && UNITS[u.type].str > 0);
    const wantCities = st.size === "large" ? 5 : 4;
    let want = null;
    const pick = list => list.find(b => canBuild(st, city, b).ok);
    // The Array, if the game went that long and nobody is shelling us.
    if ((!st.victories || st.victories.science) && civ.techs.includes("signals") && civ.stance !== "war" && mil.length >= cities.length)
      want = pick(PROJECTS.filter(p => !cities.some(c => c.queue === p)));
    if (!want && !garrison) want = best;
    if (!want && city === strongest && cities.length >= 2 && civ.stance !== "war" &&
        mil.length >= cities.length && st.turn > 7 && st.turn < st.maxTurns - 10 &&
        !cities.some(c => c.queue && BUILDINGS[c.queue] && BUILDINGS[c.queue].wonder))
      want = pick(wonderPrefs);
    if (!want && civ.stance === "expand" && cities.length + settlers < wantCities && city.pop >= 2 && st.turn < st.maxTurns - 10)
      want = "settler";
    if (!want && workers < Math.ceil(cities.length / 2) && civ.stance !== "war" && st.turn < st.maxTurns - 12)
      want = "worker";
    if (!want && y.disorder) want = pick(["shrine","temple","theatre","market"]);
    if (!want && city.pop >= 5 && !tile(st, city.x, city.y).river) want = pick(["aqueduct"]);
    if (!want && y.corruptionShare > 0.18) want = pick(["courthouse"]);
    if (!want && (civ.stance !== "war" || mil.length >= cities.length * 2))
      want = pick(id === 2 ? ["granary","shrine","library","market"]
        : id === 3 ? ["market","granary","library","harbor"] : ["granary","library","barracks","market"]);
    if (!want && ships < 1 && isCoastal(st, city.x, city.y) && civ.stance !== "war")
      want = pick(["ship","galley"]);
    if (!want && (civ.stance === "war" || civ.stance === "military") &&
        mil.length < cities.length * 2 + (id === 1 ? 6 : 3))
      want = siege < 1 && canBuild(st, city, "catapult").ok && st.turn > 18 ? "catapult"
        : siege < 2 && canBuild(st, city, "cannon").ok ? "cannon" : best;
    if (!want) {
      const list = id === 2 ? ["temple","walls","theatre","university","monument","aqueduct","courthouse","harbor","bank","workshop","barracks","secondrelay"]
        : id === 3 ? ["bank","harbor","courthouse","university","workshop","walls","countingcourt","monument","aqueduct","barracks","secondrelay"]
        : id === 1 ? ["barracks","walls","workshop","courthouse","wararchive","monument","aqueduct","university","bank","harbor","secondrelay"]
        : ["university","courthouse","walls","workshop","bank","theatre","monument","aqueduct","harbor","secondrelay","barracks"];
      want = pick(list) || (mil.length < cities.length * 2 + 2 ? best : null);
    }
    if (want && canBuild(st, city, want).ok) {
      city.queue = want; noteWonderRace(st, city, []);
      if (want === "settler") settlers++;
      if (want === "worker") workers++;
      if (UNITS[want] && UNITS[want].domain === "water") ships++;
      if (UNITS[want] && UNITS[want].bombard) siege++;
    }
  }
}
function aiTrade(st, id, out) {
  const civ = st.civs[id];
  // Answer anything addressed to us first (the sim player included).
  for (const o of (st.tradeOffers || []).filter(o => o.to === id))
    respondTrade(st, o.id, o.offerValue >= o.askValue * 0.9, out);
  if (st.turn < 6 || (st.turn + id * 2) % 11 !== 0) return;
  const partners = [0,1,2,3].filter(i => i !== id && st.civs[i].alive && !st.wars[id][i])
    .sort((a, b) => st.relations[id][b] - st.relations[id][a]);
  for (const to of partners) {
    if (st.turn - (civ.lastTradeOffer[to] || -99) < 24) continue;
    const theirs = st.civs[to];
    const guarded = ["iron", "siege", "oath", "industry", "signals"];
    const sellable = civ.techs.filter(t => !theirs.techs.includes(t) && !guarded.includes(t))
      .sort((a, b) => TECHS.find(x => x.id === a).cost - TECHS.find(x => x.id === b).cost);
    const buyable = theirs.techs.filter(t => !civ.techs.includes(t) && !guarded.includes(t))
      .sort((a, b) => TECHS.find(x => x.id === a).cost - TECHS.find(x => x.id === b).cost);
    civ.lastTradeOffer[to] = st.turn;
    if (sellable.length && theirs.gold >= 45) {
      const value = tradeValue(st, id, to, { techs: [sellable[0]] });
      const gold = Math.min(theirs.gold - 10, Math.round(value * 0.72));
      const gpt = clamp(Math.ceil((value * 0.98 - gold) / 6), 0, 5);
      const r = proposeTrade(st, id, to, { techs: [sellable[0]] }, { gold, gpt }, out);
      if (r.ok) return;
    }
    if (buyable.length && civ.gold >= 45) {
      const value = tradeValue(st, to, id, { techs: [buyable[0]] });
      const gold = Math.min(civ.gold - 10, Math.round(value * 0.7));
      const gpt = clamp(Math.ceil((value * 1.18 - gold) / 6), 0, 6);
      const r = proposeTrade(st, id, to, { gold, gpt }, { techs: [buyable[0]] }, out);
      if (r.ok) return;
    }
    const surplus = civResources(st, id).surplus.filter(r => !civResources(st, to).access.includes(r));
    if (surplus.length && theirs.gold >= 20) {
      const r = proposeTrade(st, id, to, { resources: [surplus[0]] }, { gold: 15, gpt: 3 }, out);
      if (r.ok) return;
    }
    if (!hasPassage(st, id, to) && st.relations[id][to] > 0) {
      const r = proposeTrade(st, id, to, { passage: true }, { passage: true }, out);
      if (r.ok) return;
    }
  }
  // Rich and curious is a foreign policy.
  if (civ.gold > 170) { // iteration 11: the old 220 gate died when governors started spending
    const leader = [0,1,2,3].filter(i => i !== id && st.civs[i].alive)
      .sort((a, b) => score(st, b) - score(st, a))[0];
    if (leader != null && st.civs[leader].techs.some(t => !civ.techs.includes(t)))
      espionage(st, id, leader, "stealTech", { out });
  }
  if ((!st.victories || st.victories.diplomacy) && (civ.techs.includes("signals") || ownsBuilding(st, id, "spire")) &&
      projectedVotes(st).votes[id] > st.civs.filter(c => c.alive).length / 2)
    callCouncil(st, id, out);
}
/* Cheapest road line from an unconnected city to a seat, priced so
   existing roads are nearly free. Returns the tiles still missing road.
   Land only, never through a rival city. */
function roadPlan(st, id) {
  const mine = civCities(st, id);
  const seats = mine.filter(c => c.capital || c.buildings.includes("secondrelay"));
  const loose = mine.filter(c => !cityConnected(st, c));
  if (!seats.length || !loose.length) return [];
  const city = loose[0], goal = seats.slice().sort((a, b) => man(city, a) - man(city, b))[0];
  const key = (x, y) => y * st.w + x;
  const dist = new Map([[key(city.x, city.y), 0]]), prev = new Map(), open = [{ x: city.x, y: city.y, d: 0 }];
  while (open.length) {
    open.sort((a, b) => a.d - b.d); const c = open.shift();
    if (c.x === goal.x && c.y === goal.y) break;
    if (c.d > dist.get(key(c.x, c.y))) continue;
    for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const x = c.x + dx, y = c.y + dy; if (!inB(st, x, y)) continue;
      const t = tile(st, x, y); if (t.t === "water") continue;
      const cc = cityAt(st, x, y); if (cc && cc.civ !== id) continue;
      const d = c.d + (t.road || cc ? 0.1 : TERRAIN[t.t].cost);
      if (d < (dist.get(key(x, y)) ?? 1e9)) { dist.set(key(x, y), d);
        prev.set(key(x, y), c); open.push({ x, y, d }); }
    }
  }
  if (!dist.has(key(goal.x, goal.y))) return [];
  const path = []; let c = { x: goal.x, y: goal.y };
  while (!(c.x === city.x && c.y === city.y)) { path.push(c); c = prev.get(key(c.x, c.y)); if (!c) return []; }
  return path.reverse().filter(q => !tile(st, q.x, q.y).road && !cityAt(st, q.x, q.y));
}
function runWorkers(st, id, onlyAutomated) {
  for (const u of civUnits(st, id).filter(u => u.type === "worker" && !u.job && u.moves > 0 &&
      (!onlyAutomated || u.automate))) {
    const here = legalJobs(st, u);
    const city = civCities(st, id).slice().sort((a, b) => man(u, a) - man(u, b))[0];
    if (!city) continue;
    // Link the empire before polishing it: a connected city pays commerce
    // and keeps its taxes. Workers take different tiles on the line.
    const plan = roadPlan(st, id).filter(q =>
      !(unitAt(st, q.x, q.y) && unitAt(st, q.x, q.y) !== u) &&
      !civUnits(st, id).some(w => w !== u && w.job && w.job.x === q.x && w.job.y === q.y));
    // One worker on the road line, the rest keep farming. All workers on
    // roads starved the builder civs in sims and fed the conqueror.
    const roadCrew = civUnits(st, id).filter(w => w.type === "worker" && !w.job)
      .sort((x, y) => x.id - y.id)[0];
    if (plan.length && roadCrew && u.id === roadCrew.id) {
      const q = plan.slice().sort((a, b) => man(u, a) - man(u, b))[0];
      if (u.x !== q.x || u.y !== q.y) stepToward(st, u, q.x, q.y);
      if (u.x === q.x && u.y === q.y && u.moves > 0 && legalJobs(st, u).includes("road")) {
        startWorkerJob(st, u, "road"); continue;
      }
      if (man(u, q) <= 2) continue; // en route, do not wander off
    }
    // Best unimproved owned tile near any city, resources first.
    let best = null;
    for (const c of civCities(st, id))
      for (let y = c.y - 2; y <= c.y + 2; y++) for (let x = c.x - 2; x <= c.x + 2; x++) {
        if (!inB(st, x, y) || tile(st, x, y).t === "water" || ownerAt(st, x, y) !== id) continue;
        const t = tile(st, x, y);
        const probe = { type: "worker", civ: id, x, y };
        const jobs = legalJobs(st, probe);
        if (!jobs.length) continue;
        if (unitAt(st, x, y) && unitAt(st, x, y) !== u) continue;
        const v = (t.res ? 30 : 0) + (t.imp ? 0 : 14) + (t.road ? 0 : 6) +
          (jobs.includes("rail") ? 11 : 0) -
          (Math.abs(x - u.x) + Math.abs(y - u.y)) * 3;
        if (!best || v > best.v) best = { x, y, v, jobs };
      }
    if (!best) { u.fortified = true; continue; }
    if (u.x !== best.x || u.y !== best.y) stepToward(st, u, best.x, best.y);
    if (u.x === best.x && u.y === best.y && u.moves > 0) {
      const jobs = legalJobs(st, u);
      const kind = jobs.includes("farm") ? "farm" : jobs.includes("mine") ? "mine"
        : jobs.includes("rail") ? "rail" : jobs[0];
      if (kind) startWorkerJob(st, u, kind);
    } else if (here.length && ownerAt(st, u.x, u.y) === id && u.moves > 0) {
      // Traffic ate the plan. Improve where you stand.
      startWorkerJob(st, u, here.includes("farm") ? "farm" : here.includes("mine") ? "mine" : here[0]);
    }
  }
}
function stepToward(st, u, tx, ty) {
  let p = pathTo(st, u, tx, ty) || pathTo(st, u, tx, ty, true);
  if (!p || !p.path.length) return false;
  let moved = false;
  for (const step of p.path) {
    const cost = moveCost(st, u, step.x, step.y);
    if (cost > u.moves || unitAt(st, step.x, step.y)) break;
    const city = cityAt(st, step.x, step.y);
    if (city && city.civ !== u.civ) break;
    u.x = step.x; u.y = step.y; u.moves -= cost; u.fortified = false; moved = true;
    if (u.civ !== WILD) claimRuin(st, u, []);
  }
  if (moved) applyZoc(st, u);
  return moved;
}
function bestCitySite(st, u) {
  let best = null;
  for (let y = 1; y < st.h - 1; y++) for (let x = 1; x < st.w - 1; x++) {
    if (tile(st, x, y).t === "water" || !canFound(st, x, y).ok || unitAt(st, x, y)) continue;
    const v = siteScore(st, x, y) - man(u, { x, y }) * 1.1;
    if (!best || v > best.v) best = { x, y, v };
  }
  return best;
}
function executeCivTurn(st, id, out, opts) {
  opts = opts || {};
  out = out || [];
  const civ = st.civs[id]; if (!civ.alive || st.over) return out;
  const governor = id === 0 || !st.models[id] || !!opts.governorFallback;
  aiResearch(st, id, governor);
  aiGovern(st, id, out, governor ? null : { government: false, sliders: false });
  aiProduction(st, id);
  economy(st, id, out);
  civUnits(st, id).forEach(u => { u.moves = u.job ? 0 : UNITS[u.type].move; u.skipped = false; });
  aiResearch(st, id, governor); aiProduction(st, id); aiTrade(st, id, out);
  if (st.over) return out;
  // Gold sitting in a pile is a unit somebody else has. Iteration 11 sims:
  // the gold civ ended near 212 gold against a 330 spend gate, so its whole
  // bonus sat idle and score capped it. Spend past 210, keep an 80 reserve.
  if (civ.gold > 210) {
    const old = civUnits(st, id).find(u => UPGRADES[u.type] && ownerAt(st, u.x, u.y) === id);
    if (!old || !upgradeUnit(st, old, out).ok) {
      const c = civCities(st, id).find(c => c.queue && rushCost(st, c) && rushCost(st, c) < civ.gold - 80);
      if (c) rushProduction(st, c, out);
    }
  }
  // Spend a Legend like the leader you are. Never hoard one.
  if (civ.legends > 0) {
    const busy = civCities(st, id).filter(c => c.queue)
      .sort((a, b) => itemCost(st, b.queue) - itemCost(st, a.queue))[0];
    const choice = id === 2 ? "songs" : id === 3 && civ.gold < 120 ? "patronage"
      : busy && (BUILDINGS[busy.queue] && (BUILDINGS[busy.queue].wonder || BUILDINGS[busy.queue].project) || id === 1)
        ? "work" : "insight";
    useLegend(st, id, choice, busy ? busy.id : null, out);
  }
  // Citizen rush, sparingly: war, a big calm city, one citizen, a unit.
  // Never in disorder, never below population 5 after, never twice while
  // the anger is still on the books.
  if ([0,1,2,3].some(i => i !== id && st.wars[id][i] && st.civs[i].alive)) {
    const c = civCities(st, id).find(c => c.pop >= 7 && c.queue && UNITS[c.queue] &&
      citizenRushCost(st, c) === 1 && !cityYields(st, c).disorder &&
      st.units.some(e => e.civ < 4 && st.wars[id][e.civ] && UNITS[e.type].str > 0 && man(e, c) <= 3) &&
      !(c.rushAnger || []).some(t => t > st.turn));
    if (c) rushWithCitizens(st, c, out);
  }
  const warTargets = [0,1,2,3].filter(i => i !== id && st.wars[id][i] && st.civs[i].alive);
  const target = warTargets.includes(civ.target) ? civ.target : warTargets[0];
  // Settlers first.
  for (const u of civUnits(st, id).filter(u => u.type === "settler")) {
    if (canFound(st, u.x, u.y).ok && siteScore(st, u.x, u.y) >= 14) { foundWithSettler(st, u, out); continue; }
    const site = bestCitySite(st, u);
    if (site) { stepToward(st, u, site.x, site.y);
      if (canFound(st, u.x, u.y).ok && man(u, site) <= 1) foundWithSettler(st, u, out); }
  }
  runWorkers(st, id, false);
  // Ships: shell a coastal war target, else work the coast. No transports
  // on one continent, by design. The sea is exploration and guns.
  for (const u of civUnits(st, id).filter(u => UNITS[u.type].domain === "water")) {
    const ts = bombardTargets(st, u).filter(t => st.wars[id][(t.city || t.unit).civ]);
    if (ts.length) { bombard(st, u, ts[0].x, ts[0].y, out); continue; }
    const goalCity = target != null ? civCities(st, target).find(c => isCoastal(st, c.x, c.y)) : null;
    const anchor = goalCity || civCities(st, id)[0];
    if (!anchor) continue;
    let best = null;
    for (let y = 0; y < st.h; y++) for (let x = 0; x < st.w; x++) {
      if (tile(st, x, y).t !== "water" || unitAt(st, x, y)) continue;
      const d = Math.abs(x - anchor.x) + Math.abs(y - anchor.y);
      const v = goalCity ? -d : -Math.abs(d - 4) + ((x * 7 + y * 13 + st.turn) % 5);
      if (!best || v > best.v) best = { x, y, v };
    }
    if (best) stepToward(st, u, best.x, best.y);
    const ts2 = bombardTargets(st, u).filter(t => st.wars[id][(t.city || t.unit).civ]);
    if (ts2.length && u.moves >= 1) bombard(st, u, ts2[0].x, ts2[0].y, out);
  }
  const cities = civCities(st, id);
  const garrisons = new Set();
  cities.forEach(c => {
    const near = civUnits(st, id).filter(u => UNITS[u.type].str > 0 && UNITS[u.type].domain !== "water" && !garrisons.has(u.id))
      .sort((a, b) => man(a, c) - man(b, c))[0];
    if (near && man(near, c) <= 2) garrisons.add(near.id);
  });
  for (const u of civUnits(st, id).filter(u => UNITS[u.type].str > 0 && UNITS[u.type].domain !== "water")) {
    if (!st.units.includes(u) || st.over) continue;
    const tryAttack = () => {
      const ts = attackTargets(st, u).filter(t => !t.camp &&
        st.wars[id][(t.city || t.unit).civ]);
      if (!ts.length) return false;
      ts.sort((a, b) => (b.city ? 2 : 0) - (a.city ? 2 : 0));
      return attack(st, u, ts[0].x, ts[0].y, out).ok;
    };
    // The Hollow first when it is close: protect civilians, take ruins,
    // clear a camp that is feeding raiders into your borders.
    const wildT = attackTargets(st, u).filter(t => t.camp || (t.unit && t.unit.civ === WILD));
    if (wildT.length && u.hp > 4) { attack(st, u, wildT[0].x, wildT[0].y, out); continue; }
    const prey = (st.units.filter(e => e.civ === WILD && man(u, e) <= 5)
      .map(e => ({ x: e.x, y: e.y, v: 30 - man(u, e) * 3 })))
      .concat((st.camps || []).filter(c => man(u, c) <= 6 && u.hp >= 7)
        .map(c => ({ x: c.x, y: c.y, v: 18 - man(u, c) * 2 })))
      .concat((st.ruins || []).filter(r => man(u, r) <= 6)
        .map(r => ({ x: r.x, y: r.y, v: (u.type === "scout" ? 34 : 14) - man(u, r) * 2, ruin: true })))
      .sort((a, b) => b.v - a.v)[0];
    if (prey && u.hp > 4 && (!garrisons.has(u.id) || man(u, prey) <= 3 || prey.ruin)) {
      if (prey.ruin) stepToward(st, u, prey.x, prey.y);
      else { const spots = [[1,0],[-1,0],[0,1],[0,-1]].map(([dx, dy]) => ({ x: prey.x + dx, y: prey.y + dy }))
        .filter(s2 => inB(st, s2.x, s2.y) && TERRAIN[tile(st, s2.x, s2.y).t].pass && !unitAt(st, s2.x, s2.y) && !campAt(st, s2.x, s2.y))
        .sort((a, b) => man(u, a) - man(u, b));
        if (spots.length) stepToward(st, u, spots[0].x, spots[0].y);
        const wt = attackTargets(st, u).filter(t => t.camp || (t.unit && t.unit.civ === WILD));
        if (wt.length && u.moves >= 1) attack(st, u, wt[0].x, wt[0].y, out); }
      continue;
    }
    if (u.hp <= 3) { const home = cities.slice().sort((a, b) => man(u, a) - man(u, b))[0];
      if (home) stepToward(st, u, home.x, home.y); u.fortified = true; continue; }
    if (UNITS[u.type].bombard) {
      const ts = bombardTargets(st, u).filter(t => st.wars[id][(t.city || t.unit).civ])
        .sort((a, b) => (b.city ? 2 : 0) - (a.city ? 2 : 0));
      if (ts.length) { bombard(st, u, ts[0].x, ts[0].y, out); continue; }
    }
    if (tryAttack()) continue;
    if (garrisons.has(u.id) && !warTargets.length) { u.fortified = true; continue; }
    if (garrisons.has(u.id)) {
      const home = cities.slice().sort((a, b) => man(u, a) - man(u, b))[0];
      const threat = (home && home.capital) || st.units.some(e => st.wars[id][e.civ] && home && man(e, home) <= 6); // capitals keep a garrison; roads made invaders faster
      if (!threat && cities.length > 1) { /* release garrison to the front */ }
      else { u.fortified = true; continue; }
    }
    if (target != null && civCities(st, target).length) {
      const home0 = cities[0] || u;
      const goal = civCities(st, target).slice().sort((a, b) => man(home0, a) - man(home0, b))[0];
      // Walk to a free tile beside the goal city, then hit it.
      const spots = [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,-1],[1,-1],[-1,1]]
        .map(([dx, dy]) => ({ x: goal.x + dx, y: goal.y + dy }))
        .filter(s => inB(st, s.x, s.y) && TERRAIN[tile(st, s.x, s.y).t].pass && !unitAt(st, s.x, s.y))
        .sort((a, b) => man(u, a) - man(u, b));
      if (spots.length) stepToward(st, u, spots[0].x, spots[0].y);
      if (u.moves >= 1) tryAttack();
    } else {
      // Peace: drift toward the nearest rival border and hold, so contact happens.
      const near = nearestRival(st, id);
      if (near && civCities(st, near.id).length) {
        const goal = civCities(st, near.id).slice().sort((a, b) => man(u, a) - man(u, b))[0];
        if (man(u, goal) > 5) stepToward(st, u, goal.x, goal.y);
        else u.fortified = true;
      }
    }
  }
  updateFog(st); checkEnd(st);
  return out;
}

/* ---- the leader loop: plain chat first, then a tiny decision ----
   Ian, Dec 11: answering in chat is the easiest job, so it is its own
   plain text call, streamed, with real board context. No JSON to emit
   before a word can show. Then a second small call, same conversation
   prefix so Ollama can reuse the warm prompt, asks only for legal
   one plain option id. If chat fails, the leader says NOTHING and the
   governor moves them. No canned line ever stands in for a model. */
function boardContext(st, id, reason) {
  /* Prompt diet, Dec 11: token injection is the CPU hurdle, so this is
     only live board facts in compact notation. Empty, default and
     irrelevant fields are omitted, never spelled out as none or zero.
     Turn 1 has almost nothing in it because almost nothing has happened. */
  const civ = st.civs[id];
  const ranked = st.civs.filter(c => c.alive).map(c => c.id).sort((a,b) => score(st,b) - score(st,a));
  const pos = o => o.x + "," + o.y;
  const cities = civCities(st, id), units = civUnits(st, id);
  const why = String(reason || "");
  const lines = ["T" + st.turn + "/" + st.maxTurns + ", " + st.w + "x" + st.h +
    (why && why !== "regular council" ? ". " + why : "")];
  const mine = [CIVDEF[id].name + " #" + (ranked.indexOf(id) + 1) + "/" + ranked.length,
    "score " + score(st,id), "gold " + civ.gold, civ.stance];
  if (civEra(st,id)) mine.push(ERAS[civEra(st,id)]);
  if (civ.government && civ.government !== "hearth")
    mine.push((GOVERNMENTS[civ.government] || {}).name || civ.government);
  if (civCulture(st,id)) mine.push("culture " + civCulture(st,id));
  if (civ.techs.length) mine.push(civ.techs.length + " techs");
  if (civ.research) mine.push("researching " +
    ((TECHS.find(t => t.id === civ.research) || {}).name || civ.research));
  lines.push(mine.join(", "));
  if (cities.length) lines.push("Cities: " + cities.slice(0,8).map(c => c.name + " " + pos(c) +
    " p" + c.pop + (c.hp < 24 ? " hp" + c.hp : "") +
    (c.queue ? " >" + ((BUILDINGS[c.queue] || UNITS[c.queue] || {}).name || c.queue) : "")).join("; ") +
    (cities.length > 8 ? "; +" + (cities.length-8) : ""));
  if (units.length) lines.push("Pieces: " + units.slice(0,16).map(u =>
    ((UNITS[u.type] || {}).name || u.type) + " " + pos(u) +
    (u.maxHp && u.hp < u.maxHp ? " hp" + u.hp : "") + (u.fortified ? " F" : "")).join("; ") +
    (units.length > 16 ? "; +" + (units.length-16) : ""));
  const dist = c => cities.length ? Math.min(...cities.map(m => Math.abs(m.x-c.x) + Math.abs(m.y-c.y))) : 0;
  const rivals = [0,1,2,3].filter(i => i !== id && st.civs[i].alive);
  const fallen = [0,1,2,3].filter(i => i !== id && !st.civs[i].alive);
  if (rivals.length) lines.push("Rivals: " + rivals.map(i => {
    let r = i + " " + CIVDEF[i].name + (i === 0 ? " human" : "") +
      " s" + score(st,i) + " p" + power(st,i);
    if (st.relations[id][i]) r += " r" + st.relations[id][i];
    if (st.wars[id][i]) {
      r += " WAR";
      const near = civCities(st,i).slice().sort((a,b) => dist(a) - dist(b))[0];
      if (near) r += ", nearest city " + near.name + " " + pos(near);
    }
    return r; }).join("; ") + (rivals.some(i => st.wars[id][i]) ? "" : "; peace"));
  if (!rivals.some(i => st.wars[id][i])) {
    const near = rivals.flatMap(i => civCities(st,i)).sort((a,b) => dist(a) - dist(b))[0];
    if (near && cities.length) lines.push("Nearest rival city: " + near.name + " " + pos(near) +
      " (" + CIVDEF[near.civ].name + ")");
  }
  if (fallen.length) lines.push("Fallen: " + fallen.map(i => CIVDEF[i].name).join(", "));
  /* Ledger only when it can change the line or the orders: an active
     deal or peace offer, the trigger is about it, unlinked cities, or
     a culture race that is actually close. */
  const extra = [];
  (st.deals || []).filter(d => d.from === id || d.to === id).slice(0,4).forEach(d =>
    extra.push("deal with " + CIVDEF[d.from === id ? d.to : d.from].name + " until turn " + d.ends));
  const offer = st.offers.find(o => o.to === id);
  if (offer) extra.push(CIVDEF[offer.from].name + " id" + offer.from + " offered peace");
  if (/raider|camp|Hollow/i.test(why) && (st.camps || []).length) extra.push("camps " + st.camps.length);
  if (/ruin|Relay/i.test(why) && (st.ruins || []).length) extra.push("ruins " + st.ruins.length);
  const linked = cities.filter(c => cityConnected(st, c)).length;
  if (cities.length > 1 && linked < cities.length) extra.push("linked " + linked + "/" + cities.length);
  const goal = victoryProgress(st).cultureGoal;
  if (goal && (/culture|flip/i.test(why) || civCulture(st,id) >= goal / 2))
    extra.push("culture goal " + goal);
  if (extra.length) lines.push(extra.join("; "));
  const mem = st.memory.filter(m => m.from === id || m.to === id).slice(-4);
  if (mem.length) lines.push("Recent: " + mem.map(m => "T" + m.turn + " " +
    String(m.text).slice(0,110)).join("; "));
  const chat = st.chat.filter(m => !(m.kind === "system" &&
    (/^SYSTEM:/.test(m.text) || /Four empires, one continent\. Talk to a rival/.test(m.text)))).slice(-6);
  if (chat.length) lines.push("Chat:\n" + chat.map(m =>
    (m.kind === "system" ? "WORLD" : m.kind === "player" ? "PARKS" : CIVDEF[m.civ].leader) +
    ": " + String(m.text).slice(0,140)).join("\n"));
  return lines.join("\n");
}
function leaderPrompt(st, id, reason) {
  const traits = ["", "aggressive, blunt, grudging", "peaceful builder, dry wit, fierce defender",
    "gold hungry opportunist, hard bargainer"][id] || CIVDEF[id].personality;
  return [
    { role: "system", content:
      "You are " + CIVDEF[id].leader + " of " + CIVDEF[id].name + " in Artificial Empire, " +
      "a Civ like turn game of cities, units, tech, trade and war. PARKS is human. Traits: " +
      traits + ". Talk to win, using only given facts. Reply 1 to 2 short sentences, " +
      "plain text, no JSON." },
    { role: "user", content: boardContext(st, id, reason) + "\nSay your chat line." } ];
}
/* ---- decision tree ----
   No standard board pre prompt. Chat is social. Each model decision is
   a separate case containing only the rules, facts and legal options
   that can change that choice. Engine categories need no model call:
   their inputs are local, deterministic or already set by strategy. */
const DECISION_TREE = {
  chat: { owner: "model", due: "council cadence or trigger", context: "lean board, wars, place, recent chat",
    output: "1 to 2 sentences", fallback: "silent leader" },
  diplomacy: { owner: "model", due: "peace offer, losing or long war, clear war opportunity",
    context: "one rival, power, score, relations, distance", output: "pick id", fallback: "heuristic diplomacy" },
  government: { owner: "model", due: "legal governments or war state changes",
    context: "cities, units, corruption, commerce, weariness, disorder", output: "pick id", fallback: "aiGovern" },
  research: { owner: "model", due: "no research and a tech is available",
    context: "era, science, stance, war, resources, legal tech costs", output: "pick id", fallback: "leader tech order" },
  strategy: { owner: "model", due: "turn 6, then 8 turns, or war state changes",
    context: "place, cities, army, rival power and distance, late victory progress",
    output: "pick id", fallback: "heuristic stance" },
  economy: { owner: "model", due: "turn 8, then 10 turns, or treasury/disorder state changes",
    context: "gold, rates, upkeep, disorder, estimated slider presets", output: "pick id", fallback: "aiGovern sliders" },
  production: { owner: "engine", due: "every city turn", context: "strategy, queue, yields, garrison, wonders",
    output: "city queue", fallback: "aiProduction" },
  expansion: { owner: "engine", due: "settler exists", context: "site score and distance",
    output: "move or found", fallback: "bestCitySite" },
  workers: { owner: "engine", due: "worker exists", context: "roads, tiles, jobs", output: "job", fallback: "runWorkers" },
  military: { owner: "engine", due: "every unit turn", context: "strategy target, legal moves and attacks",
    output: "move, fortify, bombard or attack", fallback: "executeCivTurn" },
  trade: { owner: "engine", due: "priced offer clock", context: "engine values, relations, gold",
    output: "propose or instant priced answer", fallback: "aiTrade" },
  espionage: { owner: "engine", due: "rich and target has tech", context: "gold, cost, chance",
    output: "mission", fallback: "aiTrade" },
  legends_rush_upgrades: { owner: "engine", due: "resource available", context: "gold, queues, threat",
    output: "spend or hold", fallback: "executeCivTurn" },
  victory_push: { owner: "model strategy plus engine", due: "late strategy review",
    context: "victory percentages in strategy; production builds the path", output: "stance", fallback: "heuristic stance" }
};
function decisionState(st, id) {
  return st.civs[id].decisionState = st.civs[id].decisionState || {};
}
function warIds(st, id) { return [0,1,2,3].filter(i => i !== id && st.wars[id][i] && st.civs[i].alive); }
function legalGovernments(st, id) {
  return Object.keys(GOVERNMENTS).filter(g => !GOVERNMENTS[g].tech ||
    st.civs[id].techs.includes(GOVERNMENTS[g].tech));
}
function governmentSig(st, id) { return legalGovernments(st,id).join(",") + "|" + (warIds(st,id).length ? "war" : "peace"); }
function rivalDistance(st, id, i) {
  let d = 999; civCities(st,id).forEach(a => civCities(st,i).forEach(b => { d = Math.min(d, man(a,b)); }));
  return d === 999 ? null : d;
}
function diplomacyData(st, id) {
  const offer = st.offers.find(o => o.to === id);
  if (offer) return { kind: "peace_offer", target: offer.from,
    options: [{ id: "accept_peace", label: "accept peace" }, { id: "reject_peace", label: "reject, war continues" }] };
  const wars = warIds(st, id);
  if (wars.length) {
    const target = wars.slice().sort((a,b) => power(st,a) - power(st,b))[0];
    const start = st.memory.filter(m => m.kind === "war" &&
      ((m.from === id && m.to === target) || (m.from === target && m.to === id))).pop();
    const length = start ? st.turn - start.turn : 0;
    if ((st.turn > 20 && power(st,id) < power(st,target) * 0.6) || length > 12)
      return { kind: "end_war", target, length,
        options: [{ id: "none", label: "keep fighting" }, { id: "offer_peace", label: "offer peace" }] };
    return null;
  }
  const army = civUnits(st,id).filter(u => UNITS[u.type].str > 0 && UNITS[u.type].domain !== "water");
  if (st.turn < 14 || army.length < 4) return null;
  let near = nearestRival(st, id);
  const leader = st.civs.filter(c => c.alive && c.id !== id).sort((a,b) => score(st,b.id) - score(st,a.id))[0];
  if (leader && st.turn > st.maxTurns * 0.45 && score(st,leader.id) > score(st,id) + 110) near = { id: leader.id };
  if (!near) return null;
  const i = near.id, weak = power(st,i) < power(st,id) * 0.95;
  const grudge = st.relations[id][i] < -25;
  const runaway = score(st,i) > score(st,id) + 110 && st.turn > st.maxTurns * 0.45;
  const clear = id === 1 ? (power(st,id) > power(st,i) * 1.15 || grudge || runaway)
    : id === 3 ? ((weak && power(st,i) < power(st,id) * 0.7) || grudge || runaway)
    : st.relations[id][i] < -60;
  return clear ? { kind: "war_opportunity", target: i,
    options: [{ id: "none", label: "stay at peace" }, { id: "declare_war", label: "declare war" }] } : null;
}
function dueDecisions(st, id, reason) {
  const civ = st.civs[id], d = decisionState(st,id), due = [];
  const dip = diplomacyData(st,id);
  if (dip && (dip.kind === "peace_offer" || !d.diplomacyTurn ||
      st.turn - d.diplomacyTurn >= 6 || d.diplomacySig !== dip.kind + ":" + dip.target))
    due.push("diplomacy");
  if (st.turn > 4 && !civ.anarchy && legalGovernments(st,id).length > 1 &&
      d.governmentSig !== governmentSig(st,id)) due.push("government");
  if (!civ.research && availableTechs(st,id).length) due.push("research");
  const sig = warIds(st,id).join(",");
  if ((d.strategySig != null && d.strategySig !== sig) || (sig && d.strategySig == null) ||
      (st.turn >= 6 && (!d.strategyTurn || st.turn - d.strategyTurn >= 8))) due.push("strategy");
  const rates = civRates(st,id);
  const urgent = rates.disorder ? "disorder" : rates.goldNet < -2 || civ.gold < 15 ? "treasury" : "calm";
  if (st.turn >= 8 && (!d.economyTurn || st.turn - d.economyTurn >= 10 ||
      (urgent !== "calm" && d.economySig !== urgent))) due.push("economy");
  return due;
}
function decisionCase(st, id, category) {
  const civ = st.civs[id], cities = civCities(st,id), units = civUnits(st,id);
  const wars = warIds(st,id), rates = civRates(st,id);
  if (category === "diplomacy") {
    const x = diplomacyData(st,id); if (!x) return null;
    const i = x.target;
    return { category, target: i, sig: x.kind + ":" + i, options: x.options,
      rules: "War allows attacks and captures but brings weariness and losses. Peace stops both. Power is army strength.",
      facts: "T" + st.turn + ". " + x.kind.replace(/_/g," ") + " with " + CIVDEF[i].name +
        ". You power " + power(st,id) + ", score " + score(st,id) + ", cities " + cities.length +
        ". Them power " + power(st,i) + ", score " + score(st,i) + ", cities " + civCities(st,i).length +
        ". Relations " + st.relations[id][i] + ", nearest cities " + rivalDistance(st,id,i) + " tiles" +
        (x.length ? ", war " + x.length + " turns" : "") + "." };
  }
  if (category === "government") return { category,
    rules: "Switching costs 1 anarchy turn, no tax/research. Corruption loses yields. Support is free units; police is garrison order.",
    facts: "T" + st.turn + ", current " + civ.government + ", " + cities.length + " cities, " + units.length +
      " units, " + (wars.length ? "at war, weariness " + (civ.weariness||0) : "peace") +
      ", corruption " + rates.corruption + "/turn, commerce " + rates.commerce +
      ", gold " + (rates.goldNet >= 0 ? "+" : "") + rates.goldNet + "/turn, disorder " + rates.disorder + ".",
    options: legalGovernments(st,id).map(g => { const v = GOVERNMENTS[g];
      return { id: g, label: v.name + (g === civ.government ? " (stay)" : "") + ": corruption " +
        (v.flat ? Math.round(v.flat*100) + "% flat" : "x" + v.corruption) + ", support " + v.support +
        ", police " + v.police + (v.commerce ? ", +" + v.commerce + " commerce/city" : "") +
        (v.supportCost ? ", unit upkeep x" + v.supportCost : "") + (v.weariness ? ", war weariness" : ", no weariness") }; }) };
  if (category === "research") {
    const res = civResources(st,id).access.filter(r => ["iron","horses","coal"].includes(r));
    return { category,
      rules: "One tech at a time. Required techs open eras; optional do not.",
      facts: "T" + st.turn + ", " + ERAS[civEra(st,id)] + ", science " + rates.sci + "/turn, bank " +
        civ.scienceBank + ", stance " + civ.stance + ", " + cities.length + " cities, " +
        (wars.length ? "at war" : "peace") + (res.length ? ", has " + res.join("/") : "") + ".",
      options: availableTechs(st,id).map(t => { const cost = techCost(st,id,t.id);
        const turns = rates.sci > 0 ? Math.max(1, Math.ceil((cost-civ.scienceBank)/rates.sci)) : "?";
        return { id: t.id, label: t.name + " " + cost + " (" + turns + "t" + (t.optional ? ", optional" : "") + "): " + t.desc }; }) };
  }
  if (category === "economy") {
    const presets = [["science",70,10],["balanced",60,10],["treasury",40,10],["happiness",50,20]];
    const old = civ.sliders;
    const options = presets.map(([pid,sci,lux]) => {
      civ.sliders = { sci, lux }; const r = civRates(st,id);
      return { id: pid, label: "sci" + sci + " lux" + lux + ": science " + r.sci +
        "/t, gold " + (r.goldNet >= 0 ? "+" : "") + r.goldNet + "/t, disorder " + r.disorder };
    });
    civ.sliders = old;
    return { category, options,
      rules: "Commerce splits into science, luxury and tax. Luxury fights disorder. Negative gold can disband a unit.",
      facts: "T" + st.turn + ", gold " + civ.gold + ", commerce " + rates.commerce + "/turn, upkeep " +
        rates.upkeep + ", disorder " + rates.disorder + ", " + cities.length + " cities, " +
        (wars.length ? "at war" : "peace") + ", current sci" + old.sci + " lux" + old.lux + "." };
  }
  if (category === "strategy") {
    const ranked = st.civs.filter(c => c.alive).map(c => c.id).sort((a,b) => score(st,b)-score(st,a));
    const target = wars.length ? wars.slice().sort((a,b) => power(st,a)-power(st,b))[0]
      : (nearestRival(st,id) || {}).id;
    const army = units.filter(u => UNITS[u.type].str > 0 && UNITS[u.type].domain !== "water");
    let facts = "T" + st.turn + "/" + st.maxTurns + ", #" + (ranked.indexOf(id)+1) + "/" + ranked.length +
      ", score " + score(st,id) + ", " + cities.length + " cities, army " + army.length +
      " power " + power(st,id) + ", gold " + civ.gold + ", current " + civ.stance + ". Rivals " +
      ranked.filter(i => i !== id).map(i => CIVDEF[i].name + " s" + score(st,i) + " p" + power(st,i) +
        " d" + rivalDistance(st,id,i) + (st.wars[id][i] ? " WAR" : "")).join("; ") + ".";
    if (st.turn >= st.maxTurns * 0.6) { const v = victoryProgress(st).civs[id];
      facts += " Victory: culture " + Math.round(v.culture.pct*100) + "%, domination " +
        Math.round(v.domination.pct*100) + "%, science parts " + v.science.parts + "/3, votes " +
        v.diplomacy.votes + "/" + v.diplomacy.of + "."; }
    const options = [
      { id: "expand", label: "settlers and new cities" },
      { id: "military", label: "build and position army" },
      { id: "economy", label: "buildings, gold, culture, wonders" }];
    if (wars.length) options.push({ id: "war", label: "attack " + CIVDEF[target].name });
    return { category, target, options, facts,
      rules: "Stance directs production and unit orders until reviewed. More cities compound, army prevents loss, economy compounds yields" +
        (wars.length ? ", war seeks captures." : ".") };
  }
  return null;
}
function decisionPrompt(st, id, item) {
  const traits = ["", "aggressive, blunt, grudging", "peaceful builder, dry wit, fierce defender",
    "gold hungry opportunist, hard bargainer"][id] || "";
  return [
    { role: "system", content: CIVDEF[id].leader + ", " + CIVDEF[id].name +
      ". Decide " + item.category + " only. Traits: " + traits +
      ". Only one option id." },
    { role: "user", content: item.rules + "\n" + item.facts + "\nOptions:\n" +
      item.options.map(o => "- " + o.id + ": " + o.label).join("\n") } ];
}
function parsePick(text, item) {
  const s = String(text || "").trim();
  const ids = item.options.map(o => o.id);
  const bare = s.replace(/^```[a-z]*|```$/gi, "").trim().replace(/^["'`]+|["'`.]+$/g, "");
  if (ids.includes(bare)) return bare;
  let pick = null; // legacy JSON still accepted, but no longer requested
  try { pick = JSON.parse(s.slice(s.indexOf("{"), s.lastIndexOf("}") + 1)).pick; } catch (e) {}
  if (pick == null) pick = (s.match(/"pick"\s*:\s*"([^"]+)"/) || [])[1];
  if (ids.includes(pick)) return pick;
  // One whole legal id in a short plain reply is unambiguous. Two or
  // more is a failed pick, never a guess. Underscore is a word character,
  // so "war" does not match inside "declare_war".
  const found = ids.filter(id => new RegExp("(^|[^A-Za-z0-9_])" +
    id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "($|[^A-Za-z0-9_])").test(s));
  return found.length === 1 ? found[0] : null;
}
function applyDecision(st, id, item, pick, orders, out) {
  const civ = st.civs[id], d = decisionState(st,id);
  if (item.category === "diplomacy") {
    d.diplomacyTurn = st.turn; d.diplomacySig = item.sig;
    orders.diplomacy = pick; orders.target = item.target;
    if (pick !== "none") { applyDiplomacy(st, id, pick, item.target, out); orders.diplomacyApplied = true; }
  } else if (item.category === "government") {
    d.governmentSig = governmentSig(st,id);
    if (pick !== civ.government) setGovernment(st, id, pick, out);
  } else if (item.category === "research") {
    civ.research = pick; civ.researchQueue = [];
  } else if (item.category === "economy") {
    const p = { science: [70,10], balanced: [60,10], treasury: [40,10], happiness: [50,20] }[pick];
    setSliders(st, id, p[0], p[1]); d.economyTurn = st.turn;
    const r = civRates(st,id);
    d.economySig = r.disorder ? "disorder" : r.goldNet < -2 || civ.gold < 15 ? "treasury" : "calm";
  } else if (item.category === "strategy") {
    orders.stance = pick; if (item.target != null) orders.target = item.target;
    d.strategyTurn = st.turn; d.strategySig = warIds(st,id).join(",");
  }
}
function fallbackDecision(st, id, item, orders, out, reason) {
  const d = decisionState(st,id), h = heuristicOrders(st, id, reason);
  if (item.category === "diplomacy") {
    const pick = item.options.some(o => o.id === h.diplomacy) ? h.diplomacy : item.options[0].id;
    applyDecision(st, id, item, pick, orders, out); return pick;
  }
  if (item.category === "government") {
    d.governmentSig = governmentSig(st,id);
    aiGovern(st, id, out, { government: true, sliders: false }); return st.civs[id].government;
  }
  if (item.category === "research") { aiResearch(st, id, true); return st.civs[id].research; }
  if (item.category === "economy") {
    aiGovern(st, id, out, { government: false, sliders: true });
    d.economyTurn = st.turn; d.economySig = "calm"; return "governor sliders";
  }
  const pick = item.options.some(o => o.id === h.stance) ? h.stance : "military";
  applyDecision(st, id, item, pick, orders, out); return pick;
}
function cleanChatText(text) {
  let t = String(text || "").trim();
  // A model that answers JSON anyway: take its own chat field, still its words.
  if (t.startsWith("{")) { try { const o = JSON.parse(t.slice(0, t.lastIndexOf("}") + 1));
    if (o && typeof o.chat === "string") t = o.chat; } catch (e) { /* fall through */ } }
  t = t.replace(/```[a-z]*/gi, "").replace(/^\s*(General Vex|Sister Mira|King Duro)\s*:\s*/i, "")
       .replace(/\s+/g, " ").trim().replace(/^"|"$/g, "");
  return t.length > 600 ? t.slice(0, 600).trim() : t;
}
function parseOrders(text) {
  if (typeof text !== "string") return null;
  const clean = text.replace(/```(?:json)?/gi, "");
  const a = clean.indexOf("{"), b = clean.lastIndexOf("}");
  if (a >= 0 && b > a) {
    try { const o = JSON.parse(clean.slice(a, b + 1)); if (o && typeof o === "object") return o; }
    catch (e) { /* fall through to the forgiving pass */ }
  }
  const stance = (clean.match(/\b(expand|military|economy|war)\b/i) || [])[1];
  if (!stance) return null;
  const dip = (clean.match(/\b(declare_war|offer_peace|accept_peace|reject_peace|tribute)\b/i) || [])[1];
  const chatM = clean.match(/"chat"\s*:\s*"([^"]{2,240})"/);
  const tgt = clean.match(/"target"\s*:\s*(\d)/);
  return { chat: chatM ? chatM[1] : clean.replace(/\s+/g, " ").slice(0, 160),
    stance: stance.toLowerCase(), diplomacy: dip ? dip.toLowerCase() : "none",
    target: tgt ? Number(tgt[1]) : null };
}
function validateOrders(st, id, raw) {
  if (!raw || typeof raw !== "object") return null;
  const stance = STANCES.includes(String(raw.stance || "").toLowerCase())
    ? String(raw.stance).toLowerCase() : null;
  if (!stance) return null;
  let target = raw.target;
  if (typeof target === "string") {
    const i = CIVDEF.findIndex(d => d.name.toLowerCase() === target.toLowerCase() ||
      d.leader.toLowerCase().includes(target.toLowerCase()));
    target = i >= 0 ? i : (/^\d$/.test(target) ? Number(target) : null);
  }
  if (target === id || target == null || !st.civs[target] || !st.civs[target].alive) target = null;
  let diplomacy = DIPLOMACY.includes(String(raw.diplomacy || "none").toLowerCase())
    ? String(raw.diplomacy).toLowerCase() : "none";
  if (!legalDiplomacy(st, id, target).includes(diplomacy)) diplomacy = "none"; // illegal gets clamped, not obeyed
  if (stance === "war" && target == null) { const n = nearestRival(st, id); target = n ? n.id : null; }
  const chat = String(raw.chat || "").replace(/\s+/g, " ").trim().slice(0, 280);
  return { chat: chat || null, stance, diplomacy, target };
}
/* CPU honesty for setup. infos: [{name, size bytes, params "8B"}] from
   Ollama /api/tags. Warns, never blocks. Real laptop test behind this:
   gemma3:4b answered, cold llama3.1:8b and swapping qwen2.5:14b timed out. */
function modelParamsB(info) {
  const src = String((info && (info.params || info.name)) || "");
  const m = src.match(/(\d+(?:\.\d+)?)\s*b\b/i);
  return m ? Number(m[1]) : null;
}
function councilWarning(chosen, infos) {
  const byName = {};
  (infos || []).forEach(i => { if (i && i.name) byName[i.name] = i; });
  const unique = [...new Set((chosen || []).filter(Boolean))];
  if (!unique.length) return { level: "ok", unique, totalGB: 0,
    text: "No models. Built in governors, instant turns." };
  let total = 0, biggest = 0, biggestB = 0, unknown = 0;
  unique.forEach(n => { const i = byName[n];
    if (i && i.size) { total += i.size / 1e9; biggest = Math.max(biggest, i.size / 1e9); }
    else unknown++;
    biggestB = Math.max(biggestB, modelParamsB(i || { name: n }) || 0); });
  const gb = total ? total.toFixed(1) + " GB of models" : "model sizes unknown";
  const heavy = biggestB >= 12 || biggest >= 8 || total > 12;
  const warn = biggestB >= 7 || biggest > 5 || (unique.length > 1 && total > 7) || unknown > 0;
  if (heavy) return { level: "heavy", unique, totalGB: total,
    text: "Heavy for a CPU laptop: " + gb + (unique.length > 1 ? ", and different models swap in and out of RAM every council" : "") +
      ". In a real test a 14B timed out cold while gemma3:4b answered. Budget roughly 30 to 90 seconds for each cold heavy model on CPU, then a swap when the next different model speaks. Expect timeouts and governor fallbacks. Same small model for everyone, or 4B and under each, plays far better. Your call, nothing is blocked." };
  if (warn) return { level: "warn", unique, totalGB: total,
    text: "Slow councils likely: " + gb + (unique.length > 1 ? " across " + unique.length + " different models, so Ollama swaps them in RAM" : "") +
      ". An 8B timed out cold in a real laptop test. Same small model, or 4B and under each, is the sweet spot." };
  return { level: "ok", unique, totalGB: total,
    text: "Sensible CPU set: " + gb + ". It preloads in the background; a cold small model can still take seconds to tens of seconds." };
}
/* Preload plan. A heavy set is never silently skipped: the first
   leader's model always preloads in the background, and every model
   left cold is named with the reason. All unique models preload only
   when known sizes total 10 GB or less. */
function warmupPlan(chosen, infos) {
  const byName = {}; (infos || []).forEach(i => { if (i && i.name) byName[i.name] = i; });
  const ordered = (chosen || []).filter(Boolean);
  const unique = [...new Set(ordered)];
  if (!unique.length) return { preload: [], skipped: [], totalGB: 0, heavy: false };
  const sizes = unique.map(n => byName[n] && byName[n].size ? byName[n].size / 1e9 : null);
  const known = sizes.every(x => x != null), totalGB = known ? sizes.reduce((a,b)=>a+b,0) : null;
  if (unique.length === 1 || (known && totalGB <= 10))
    return { preload: unique, skipped: [], totalGB, heavy: false };
  const why = known ? "set totals " + totalGB.toFixed(1) + " GB, over the 10 GB preload limit; preloading all would thrash RAM"
                    : "model sizes are unknown, so only the first leader is preloaded";
  return { preload: [unique[0]], totalGB, heavy: true,
    skipped: unique.slice(1).map(model => ({ model, reason: why })) };
}
function warmupModels(chosen, infos) { return warmupPlan(chosen, infos).preload; }
function clearModelHealth(st, id) { st.modelHealth = st.modelHealth || {}; delete st.modelHealth[id]; }

function consultationDue(st, id) {
  // Model openings spread over turns 1 to 3, one cold load at a time.
  // Any later trigger (direct chat, attack, war, peace) overwrites the
  // opening and is always immediate. Governors are free and silent.
  if (st.triggers[id] === "opening" && st.models[id] && st.cadence !== "chatty" && st.turn < id)
    return null;
  if (st.triggers[id]) {
    // Soft beats wait for the leader's staggered slot. A raider or a
    // wonder race must never stack a third cold model load on a turn.
    // Direct chat, attacks by empires, war and peace stay immediate.
    const soft = /raiders|camp|wonder|deal|offer|new era|flipped|sabotaged|Legend|quiet|spy/.test(st.triggers[id]);
    const period0 = CADENCE[st.cadence];
    if (soft && st.models[id] && period0 > 1 &&
        ((st.turn - id) % period0 + period0) % period0 !== 0) return null;
    return st.triggers[id];
  }
  if (st.offers.some(o => o.to === id)) return "a peace offer is waiting";
  const last = st.lastConsult[id] || 0, period = CADENCE[st.cadence];
  if (st.turn - last < period) return null;
  // Stagger model councils so three cold swaps never stack on one turn:
  // Normal is at most two leaders a turn, Quiet one. Chatty means chatty.
  if (st.models[id] && period > 1 && ((st.turn - id) % period + period) % period !== 0) return null;
  return "regular council";
}
async function runLeaderTurn(st, id, hooks) {
  hooks = hooks || {};
  const out = [];
  if (!st.civs[id].alive || st.over) return { events: out, consulted: false };
  const reason = hooks.forceReason || consultationDue(st, id);
  let orders = null, note = null, chatText = null, modelPlan = false;
  if (reason) {
    delete st.triggers[id]; st.lastConsult[id] = st.turn;
    const model = st.models[id];
    st.modelHealth = st.modelHealth || {}; st.modelDebug = st.modelDebug || {};
    let health = st.modelHealth[id];
    if (health && health.model !== model) { delete st.modelHealth[id]; health = null; }
    if (model && hooks.callModel && !(health && health.benched)) {
      const messages = leaderPrompt(st, id, reason);
      const dbg = st.modelDebug[id] = { turn: st.turn, model, reason,
        prompt: messages.map(m => m.role.toUpperCase() + ":\n" + m.content).join("\n\n"),
        chat: null, chatMs: null, decision: null, decisionMs: null, decisions: [], error: null };
      // STAGE 1, CHAT. Plain text, streamed by the app. This is the easy
      // job, so nothing else is allowed to block it.
      if (hooks.onThinking) hooks.onThinking(id, model, "chat");
      let t0 = Date.now();
      try {
        const got = await hooks.callModel(model, messages, id,
          { stage: "chat", onToken: hooks.onChatPartial ? t => hooks.onChatPartial(id, t) : null });
        const raw = got && typeof got === "object" ? got.text : got;
        dbg.chatTiming = got && typeof got === "object" ? got.timing || null : null;
        dbg.chatMs = Date.now() - t0;
        chatText = cleanChatText(raw) || null;
        dbg.chat = chatText;
        if (!chatText) { dbg.error = "chat call returned empty text";
          note = "SYSTEM: " + CIVDEF[id].leader + "'s model " + model +
            " answered the chat call with empty text, so they said nothing " +
            "and the built in governor moves them this turn. No line was written for them."; }
        else delete st.modelHealth[id]; // a talking model is a working model
      } catch (e) {
        dbg.chatMs = Date.now() - t0; dbg.chatTiming = e && e.timing || null;
        const msg = e && e.message ? e.message : "";
        dbg.error = "chat: " + (msg || "failed");
        note = "SYSTEM: " + CIVDEF[id].leader + "'s model " + model + " " +
          (msg ? "(" + msg + ") " : "") + "did not answer the chat call, so they said nothing " +
          "and the built in governor moves them this turn. No line was written for them.";
        if (/timed out/i.test(msg)) {
          health = st.modelHealth[id] = { model, timeouts: ((health && health.timeouts) || 0) + 1, benched: false };
          if (health.timeouts >= 2) { health.benched = true;
            note += " Two chat timeouts in a row, so " + model + " is benched until you retry it in Relations."; }
        }
      }
      if (chatText) {
        // The model's own words, visible before any decision or move.
        const msg = addChat(st, { kind: "leader", civ: id, text: chatText, model });
        if (hooks.onChat) await hooks.onChat(msg, null);
        // STAGE 2, DUE DECISIONS ONLY. Priority order, at most two.
        // Each prompt is built after the prior pick lands, and contains
        // only that category. Deferred categories stay due next council.
        modelPlan = true;
        orders = { chat: chatText, stance: st.civs[id].stance, target: st.civs[id].target,
          diplomacy: "none", source: "model", decisions: [] };
        const failures = [];
        const attempted = new Set();
        while (attempted.size < 2) {
          const category = dueDecisions(st, id, reason).find(c => !attempted.has(c));
          if (!category) break;
          attempted.add(category);
          const item = decisionCase(st, id, category);
          if (!item) continue;
          const messages2 = decisionPrompt(st, id, item);
          const rec = { category, turn: st.turn,
            prompt: messages2.map(m => m.role.toUpperCase() + ":\n" + m.content).join("\n\n"),
            response: null, pick: null, ms: null, fallback: false, error: null };
          dbg.decisions.push(rec);
          if (hooks.onThinking) hooks.onThinking(id, model, "decision", category);
          t0 = Date.now();
          try {
            const got = await hooks.callModel(model, messages2, id,
              { stage: "decision", category });
            const raw = got && typeof got === "object" ? got.text : got;
            rec.timing = got && typeof got === "object" ? got.timing || null : null;
            rec.ms = Date.now() - t0; rec.response = String(raw || "").slice(0, 300);
            rec.pick = parsePick(raw, item);
            if (!rec.pick) throw new Error("no legal pick");
            applyDecision(st, id, item, rec.pick, orders, out);
          } catch (e) {
            rec.ms = Date.now() - t0; rec.timing = rec.timing || e && e.timing || null; rec.fallback = true;
            rec.error = e && e.message ? e.message : "failed";
            rec.pick = fallbackDecision(st, id, item, orders, out, reason);
            failures.push(category + " (" + rec.error + ")");
          }
          orders.decisions.push({ category, pick: rec.pick, fallback: rec.fallback });
        }
        dbg.decisionMs = dbg.decisions.reduce((a, d) => a + (d.ms || 0), 0);
        dbg.decision = dbg.decisions.map(d => d.category + ": " + d.pick +
          (d.fallback ? " (governor)" : "")).join("; ") || "none due";
        if (failures.length) {
          dbg.error = "decision: " + failures.join(", ");
          note = "SYSTEM: " + model + " talked, but its decision call failed for " +
            failures.join(", ") + ", so the governor picked only that category.";
        }
      }
    } else if (model && health && health.benched) {
      st.civs[id].fallbackNote = model + " benched after repeated chat timeouts. Retry it in Relations.";
    }
    if (!orders) orders = heuristicOrders(st, id, reason);
    orders.chat = chatText; // null unless a model actually said it
    if (note || !(health && health.benched)) st.civs[id].fallbackNote = note;
    if (note) { addChat(st, { kind: "system", text: note });
      if (hooks.onSystem) await hooks.onSystem(note, id); }
    st.civs[id].stance = orders.stance;
    if (orders.target != null) st.civs[id].target = orders.target;
    if (!orders.diplomacyApplied && orders.diplomacy && orders.diplomacy !== "none")
      applyDiplomacy(st, id, orders.diplomacy, orders.target, out);
  }
  if (hooks.onExecute) hooks.onExecute(id, orders);
  const benched = !!(st.modelHealth && st.modelHealth[id] && st.modelHealth[id].benched);
  executeCivTurn(st, id, out,
    { governorFallback: !st.models[id] || !hooks.callModel || benched || (!!reason && !modelPlan) });
  return { events: out, consulted: !!reason, orders, note };
}
async function endTurn(st, hooks) {
  hooks = hooks || {};
  const out = [];
  if (st.over) return out;
  economy(st, 0, out);
  runWorkers(st, 0, true); // only workers the player set to automate
  st.tutorial.ended = true;
  for (let id = 1; id < 4; id++) {
    if (st.over) break;
    const r = await runLeaderTurn(st, id, hooks);
    out.push(...r.events);
    if (hooks.onLeaderDone) await hooks.onLeaderDone(id, r);
  }
  if (!st.over) { if (hooks.onWildStart) hooks.onWildStart();
    const w = runWildTurn(st, []);
    out.push(...w); if (hooks.onWildDone) await hooks.onWildDone(w); }
  st.turn++;
  civUnits(st, 0).forEach(u => { u.moves = u.job ? 0 : UNITS[u.type].move; u.skipped = false; });
  updateFog(st); checkEnd(st);
  return out;
}
function advisor(st) {
  if (st.over) return "The age is over.";
  const idleCity = civCities(st, 0).find(c => !c.queue);
  if (!st.civs[0].research && availableTechs(st, 0).length) return "Pick a research. Science banks, but techs win fights.";
  if (idleCity) return idleCity.name + " is building nothing. Click it and choose.";
  const settler = civUnits(st, 0).find(u => u.type === "settler");
  if (settler && canFound(st, settler.x, settler.y).ok) return "Your Settler can found a city right here.";
  if (settler) return "Move your Settler 4 tiles from every city, then found.";
  const war = [1,2,3].find(i => st.wars[0][i]);
  if (war) return "You are at war with " + CIVDEF[war].name + ". Mass units, hit one city, or offer peace.";
  const idle = civUnits(st, 0).filter(u => u.moves > 0 && !u.fortified && !u.skipped);
  if (idle.length) return idle.length + " unit" + (idle.length > 1 ? "s" : "") + " can still move. Press N.";
  if (st.turn >= st.maxTurns - 8) return "Final turns. Score is population, cities, techs, buildings, army, diplomacy.";
  return "All orders given. End the turn, or talk to a rival first.";
}
function serialize(st) { return JSON.stringify(st); }
function deserialize(text) {
  let st;
  try { st = typeof text === "string" ? JSON.parse(text) : text; }
  catch (e) { throw new Error("That save is not readable JSON."); }
  if (!st || typeof st !== "object") throw new Error("That save is empty.");
  if (![2, 3, VERSION].includes(st.version))
    throw new Error("That save is version " + (st.version ?? "unknown") + ". This build reads version " + VERSION + " saves and migrates versions 2 and 3.");
  if (!Array.isArray(st.map) || !Array.isArray(st.civs) || st.civs.length !== 4 ||
      !Array.isArray(st.cities) || !Array.isArray(st.units) || st.map.length !== st.w * st.h)
    throw new Error("That save is missing its map or empires.");
  // Corruption gets a plain refusal here, not a crash three screens
  // later. Unknown ids still drop quietly below; broken shapes do not.
  const bad = why => { throw new Error("That save is damaged: " + why + ". A turn start autosave may still be good, check Save."); };
  if (!Number.isInteger(st.w) || !Number.isInteger(st.h) || st.w < 8 || st.h < 8 || st.w > 80 || st.h > 80)
    bad("the map size makes no sense");
  if (!Number.isFinite(st.turn) || st.turn < 1 || st.turn > 500) bad("the turn number makes no sense");
  if (st.cities.length > 200 || st.units.length > 800) bad("far too many cities or units");
  if (st.map.some(t => !t || typeof t !== "object" || !TERRAIN[t.t])) bad("some map tiles are not terrain");
  if (st.civs.some(c => !c || typeof c !== "object")) bad("an empire is missing");
  if (st.cities.some(c => !c || !Number.isInteger(c.x) || !Number.isInteger(c.y) ||
      c.x < 0 || c.y < 0 || c.x >= st.w || c.y >= st.h || ![0, 1, 2, 3].includes(c.civ)))
    bad("a city sits off the map");
  st.maxTurns = Number.isFinite(st.maxTurns) && st.maxTurns >= 10 ? st.maxTurns : 70;
  st.explored = Array.isArray(st.explored) && st.explored.length === st.w * st.h
    ? st.explored.map(Boolean) : new Array(st.w * st.h).fill(false);
  ["chat", "events", "memory", "offers"].forEach(k => { if (!Array.isArray(st[k])) st[k] = []; });
  st.chat = st.chat.filter(m => m && typeof m.text === "string" && !(m.kind === "leader" && !m.model)).slice(-400); // canned leader lines from old saves do not survive
  st.events = st.events.filter(m => m && typeof m.text === "string").slice(-300);
  st.triggers = st.triggers && typeof st.triggers === "object" ? st.triggers : {};
  st.lastConsult = st.lastConsult && typeof st.lastConsult === "object" ? st.lastConsult : {};
  st.models = st.models && typeof st.models === "object" ? st.models : { 1: "", 2: "", 3: "" };
  [1, 2, 3].forEach(i => { if (typeof st.models[i] !== "string") st.models[i] = ""; });
  st.uid = Number.isFinite(st.uid) ? st.uid : 10000;
  st.rng = Number.isFinite(st.rng) ? st.rng : 1234567;
  st.cadence = CADENCE[st.cadence] ? st.cadence : "normal";
  st.difficulty = DIFFICULTY[st.difficulty] ? st.difficulty : "standard";
  // Version 2 migration and general backfill: every new system gets a
  // sane default, the retired Empire tech becomes Law Codes, unknown
  // ids drop instead of crashing a render three screens later.
  st.version = VERSION;
  st.modelHealth = st.modelHealth || {};
  st.deals = st.deals || []; st.tradeOffers = st.tradeOffers || []; st.popups = st.popups || [];
  st.history = st.history || []; st.wonders = st.wonders || {}; st.intel = st.intel || {};
  st.firsts = st.firsts || {}; st.council = st.council || { lastTurn: -99, lastVote: null };
  st.wonderStarts = st.wonderStarts || {};
  st.camps = st.camps || []; st.ruins = st.ruins || [];
  st.wilds = st.wilds === "off" ? "off" : "on";
  // Old saves have 4 by 4 tables. The Hollow is row 4, at war with nobody
  // on paper, so widen instead of crashing on the first raider.
  const widen = (t, v) => { t = Array.isArray(t) ? t : [];
    while (t.length < 5) t.push([v, v, v, v, v]);
    t.forEach(r => { while (r.length < 5) r.push(v); }); return t; };
  st.wars = widen(st.wars, false); st.relations = widen(st.relations, 0);
  st.tutorial = Object.assign({ dismissed: true }, st.tutorial || {});
  st.stats = Object.assign({ wars: 0, captures: 0, founded: 0, trades: 0, tradeOffers: 0,
    wonders: 0, jobs: 0, govSwitches: 0, sliderMoves: 0, missions: 0, rushes: 0, flips: 0,
    bombards: 0, promotions: 0, dealsBroken: 0, campsCleared: 0, ruinsFound: 0,
    raidersKilled: 0, pillages: 0, rails: 0, citizenRushes: 0, legends: 0 }, st.stats || {});
  st.victories = cleanVictories(st.victories); st.scenario = st.scenario || null;
  st.map.forEach(t => { t.river = !!t.river; t.road = !!t.road; t.rail = !!t.rail; t.imp = t.imp || null;
    if (t.res && !RESOURCES[t.res]) t.res = null; });
  st.civs.forEach(c => {
    c.techs = [...new Set((c.techs || []).map(t => t === "empire" ? "law" : t)
      .filter(t => TECHS.some(x => x.id === t)))];
    if (c.research && !TECHS.some(x => x.id === c.research)) c.research = null;
    c.researchQueue = c.researchQueue || []; c.sliders = c.sliders || { sci: 60, lux: 10 };
    c.government = GOVERNMENTS[c.government] ? c.government : "hearth";
    c.anarchy = c.anarchy || 0; c.weariness = c.weariness || 0;
    c.reputationUntil = c.reputationUntil || 0; c.battlesWon = c.battlesWon || 0;
    c.spyCooldown = c.spyCooldown || {}; c.lastTradeOffer = c.lastTradeOffer || {};
    c.legends = c.legends || 0; c.legendsEarned = c.legendsEarned || 0;
  });
  st.cities.forEach(c => { c.queueList = c.queueList || []; c.culture = c.culture || 0;
    c.specialists = c.specialists || { scientist: 0, tax: 0, entertainer: 0 };
    c.worked = c.worked || null; c.disorder = !!c.disorder;
    c.loyalty = c.loyalty == null ? 100 : c.loyalty; c.anger = c.anger || 0;
    c.foreignCiv = c.foreignCiv == null ? null : c.foreignCiv;
    c.buildings = (c.buildings || []).filter(b => BUILDINGS[b]);
    if (c.queue && !itemDef(c.queue)) c.queue = null; });
  st.units = st.units.filter(u => u && UNITS[u.type] && Number.isInteger(u.x) && Number.isInteger(u.y) &&
    u.x >= 0 && u.y >= 0 && u.x < st.w && u.y < st.h && [0, 1, 2, 3, 4].includes(u.civ));
  st.civs.forEach((c, i) => { c.id = i;
    c.gold = Number.isFinite(c.gold) ? c.gold : 0;
    c.scienceBank = Number.isFinite(c.scienceBank) ? c.scienceBank : 0;
    c.alive = c.alive !== false;
    if (!c.sliders || !Number.isFinite(c.sliders.sci) || !Number.isFinite(c.sliders.lux))
      c.sliders = { sci: 60, lux: 10 }; });
  st.cities.forEach(c => { c.pop = Math.max(1, Math.min(20, Math.round(c.pop) || 1));
    c.hp = Number.isFinite(c.hp) ? c.hp : 10;
    c.name = typeof c.name === "string" && c.name ? c.name.slice(0, 40) : "Unnamed"; });
  st.camps = (st.camps || []).filter(c => c && Number.isInteger(c.x) && Number.isInteger(c.y) &&
    c.x >= 0 && c.y >= 0 && c.x < st.w && c.y < st.h);
  st.ruins = (st.ruins || []).filter(c => c && Number.isInteger(c.x) && Number.isInteger(c.y) &&
    c.x >= 0 && c.y >= 0 && c.x < st.w && c.y < st.h);
  st.units.forEach(u => { u.xp = u.xp || 0; u.level = u.level || 0; u.job = u.job || null;
    u.automate = !!u.automate; u.zocTurn = u.zocTurn || 0; });
  if (!st.history.length) snapshotHistory(st);
  return st;
}

return { VERSION, SIZES, LENGTHS, DIFFICULTY, CADENCE, TERRAIN, RESOURCES, TECHS, UNITS,
  BUILDINGS, CIVDEF, STANCES, DIPLOMACY, ERAS, ERA_GATE, GOVERNMENTS, WONDERS, PROJECTS,
  SPECIALISTS, MISSIONS, JOBS, UPGRADES, newGame, tile, unitAt, cityAt, civCities, civUnits,
  ownerAt, borderRadius, isCoastal, visibleSet, updateFog, cityYields, cityHappiness, civRates,
  canBuild, availableTechs, itemDef, itemCost, score, scoreBreakdown, power, economy, pathTo, reachable,
  attackTargets, combatPreview, attack, bombard, bombardTargets, upgradeUnit, upgradeCost,
  moveUnit, moveCost, canFound, foundWithSettler, declareWar, makePeace, legalDiplomacy,
  applyDiplomacy, recordPlayerChat, heuristicOrders, executeCivTurn, boardContext, leaderPrompt, DECISION_TREE, dueDecisions, decisionCase, decisionPrompt, parsePick, cleanChatText,
  parseOrders, validateOrders, consultationDue, councilWarning, warmupModels, warmupPlan, clearModelHealth,
  runLeaderTurn, endTurn, advisor, advisors, checkEnd, serialize, deserialize, addChat, addEvent,
  siteScore, tileYield, spawnUnit, foundCity, civEra, techCost, queueTechPath, civResources,
  culturePerTurn, civCulture, corruptionShare, workableTiles, workedTiles, setWorkedTiles,
  setSpecialists, setSliders, setGovernment, productionQueue, setProduction, queueProduction,
  rushCost, rushProduction, wonderOwner, legalJobs, startWorkerJob, runWorkers, unitLevel,
  hasPassage, tradeValue, validateTrade, proposeTrade, respondTrade, cancelDeal,
  missionCost, espionage, victoryProgress, demographics, landShares, projectedVotes,
  callCouncil, snapshotHistory, pushPopup, WILD, campAt, ruinAt, claimRuin, runWildTurn,
  cityConnected, wonderActive, citizenRushCost, rushWithCitizens, legendPoints, useLegend,
  checkLegends, validateScenario, cleanVictories, TOGGLEABLE, LEGEND_AT };
});
