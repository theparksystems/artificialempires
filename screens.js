"use strict";
/* ARTIFICIAL EMPIRE screens. Tech tree, advisors, city, bargaining
   table, Archive, graphs, popups. Same rule as app.js: this file draws
   and asks, engine.js owns every number. The panel replaces the map
   column only, so world chat stays live next to every screen. */
let panelOpen = null;              // {kind, arg} or null for the map
let treeEra = null, advisorTab = "domestic", tradeWith = 2, tradeDraft = null;
let tradeSafe = false, lastIntel = null, graphMetric = "score";
let archiveCat = "techs", archiveId = null, archiveQuery = "", cityShowLocked = false;

const techById = id => E.TECHS.find(t => t.id === id);
const itemName = id => (E.itemDef(id) || {}).name || id;
const signed = n => (n >= 0 ? "+" : "") + n;
const pct = n => Math.round(Math.max(0, Math.min(1, n)) * 100) + "%";
const turnsFor = (need, per) => per > 0 ? Math.max(1, Math.ceil(need / per)) : "never at this rate";
const turnWord = n => n === 1 ? "1 turn" : n + " turns";
function barHtml(frac, cls) {
  return `<div class="bar"><i class="${cls || ""}" style="width:${Math.round(Math.max(0, Math.min(1, frac)) * 100)}%"></i></div>`;
}
function warnHtml(list, okText) {
  return list && list.length
    ? `<div class="warn-line">ADVISOR: ${list.map(esc).join(". ")}.</div>`
    : `<div class="ok-line">${esc(okText || "Nothing is on fire here.")}</div>`;
}
function showPanel(kind, arg, title, sub, html) {
  panelOpen = { kind, arg };
  $("panel-title").innerHTML = title;
  $("panel-sub").innerHTML = sub || "";
  $("panel-body").innerHTML = html;
  $("panel-body").scrollTop = 0; window.scrollTo(0, 0);
  $("panel").classList.remove("hidden");
  ["map-wrap", "advisor", "bottom"].forEach(id => $(id).classList.add("hidden"));
  markNav();
}
function closePanel() {
  panelOpen = null;
  $("panel").classList.add("hidden");
  ["map-wrap", "advisor", "bottom"].forEach(id => $(id).classList.remove("hidden"));
  markNav();
  if (st) { renderAll(); processPopups(); }
}
function markNav() {
  const map = { tree: "btn-tech", advisors: "btn-advisors", city: "btn-city",
    trade: "btn-trade", graphs: "btn-graphs", archive: "btn-archive" };
  Object.values(map).forEach(id => { if ($(id)) $(id).classList.remove("on"); });
  if (panelOpen && map[panelOpen.kind]) $(map[panelOpen.kind]).classList.add("on");
  const a = $("nav-alert");
  if (a && st) {
    const offers = (st.tradeOffers || []).filter(o => o.to === 0).length;
    const disorder = E.civCities(st, 0).filter(c => E.cityYields(st, c).disorder).length;
    a.textContent = [offers ? offers + " DEAL OFFER" + (offers > 1 ? "S" : "") : "",
      disorder ? disorder + " IN DISORDER" : ""].filter(Boolean).join(" · ");
  }
}
function afterChange(rerender) { autosave(); renderTop(); markNav(); if (rerender) rerender(); }

/* ---- sliders, one control reused by tree and domestic advisor.
   Input applies at once and previews the real engine rates, because a
   slider you cannot feel is a settings page, not an economy. ---- */
function slidersHtml(idPrefix) {
  const s = st.civs[0].sliders, tax = 100 - s.sci - s.lux;
  const box = (k, label, v, ctl) => `<div class="slider-box"><b>${label}</b>
    <div class="v" id="${idPrefix}-${k}-v">${v}%</div>${ctl}</div>`;
  return `<div class="sliders">
    ${box("sci", "SCIENCE", s.sci, `<input type="range" min="0" max="100" step="10" id="${idPrefix}-sci" value="${s.sci}" aria-label="Science percent" title="Share of commerce into research, in 10 percent steps. Preview below is the real engine rate">`)}
    ${box("lux", "LUXURY", s.lux, `<input type="range" min="0" max="100" step="10" id="${idPrefix}-lux" value="${s.lux}" aria-label="Luxury percent" title="Share of commerce into happy faces. The disorder fix that costs research">`)}
    ${box("tax", "TAX, THE REST", tax, `<div class="small dim">Whatever science and luxury leave behind pays upkeep and armies.</div>`)}
    </div><div class="slider-preview" id="${idPrefix}-preview"></div>`;
}
function sliderPreviewText() {
  const r = E.civRates(st, 0), civ = st.civs[0];
  const tech = civ.research ? techById(civ.research) : null;
  return `Science +${r.sci} a turn${tech ? ", " + esc(tech.name) + " in " +
      turnsFor(Math.max(0, E.techCost(st, 0, tech.id) - civ.scienceBank), r.sci) + " turns" : ", no research picked"} ·
    gold ${signed(r.goldNet)} a turn after ${r.upkeep} upkeep ·
    ${r.disorder ? '<span class="red">' + r.disorder + " in disorder</span>" : "no disorder"} ·
    corruption eats ${r.corruption} commerce`;
}
function bindSliders(idPrefix, onSettle) {
  const paint = () => {
    const s = st.civs[0].sliders;
    $(idPrefix + "-sci-v").textContent = s.sci + "%";
    $(idPrefix + "-lux-v").textContent = s.lux + "%";
    $(idPrefix + "-tax-v").textContent = (100 - s.sci - s.lux) + "%";
    $(idPrefix + "-sci").value = s.sci; $(idPrefix + "-lux").value = s.lux;
    $(idPrefix + "-preview").innerHTML = sliderPreviewText();
  };
  paint();
  const move = which => ev => {
    const s = st.civs[0].sliders, v = Number(ev.target.value);
    // Moving one slider squeezes the other, never silently breaks 100.
    if (which === "sci") E.setSliders(st, 0, v, Math.min(s.lux, 100 - v));
    else E.setSliders(st, 0, Math.min(s.sci, 100 - v), v);
    markGuide("sliders"); paint(); renderTop();
  };
  $(idPrefix + "-sci").oninput = move("sci");
  $(idPrefix + "-lux").oninput = move("lux");
  [idPrefix + "-sci", idPrefix + "-lux"].forEach(id =>
    $(id).onchange = () => { autosave(); if (onSettle) onSettle(); });
}
function governmentHtml() {
  const civ = st.civs[0];
  return `<h3>GOVERNMENT</h3>
    <p><b>${E.GOVERNMENTS[civ.government].name}</b>${civ.anarchy ? ' <span class="red">in anarchy this turn</span>' : ""}
    ${civ.weariness ? " · war weariness " + civ.weariness : ""}<br>
    <span class="dim">${esc(E.GOVERNMENTS[civ.government].desc)}.</span></p>
    <div class="actions">${Object.entries(E.GOVERNMENTS).map(([id, g]) => {
      const locked = g.tech && !civ.techs.includes(g.tech);
      return `<button data-gov="${id}" ${id === civ.government || locked || busy ? "disabled" : ""}>
        ${g.name}<small>${id === civ.government ? "current" : locked ? "needs " + techById(g.tech).name
          : esc(g.desc) + ". One turn of anarchy"}</small></button>`;
    }).join("")}</div>`;
}
function bindGovernment(rerender) {
  $("panel-body").querySelectorAll("[data-gov]").forEach(b => b.onclick = () => {
    const out = [], r = E.setGovernment(st, 0, b.dataset.gov, out);
    if (!r.ok) { notify(r.why); sfx("error"); return; }
    sfx("war"); out.forEach(e => notify(e.text)); afterChange(rerender);
  });
}

/* ---- the tech tree. One era at a time, full size, arrows drawn from
   the real prerequisite lists. Hand placed cards, because a generic
   graph layout is how trees become spaghetti. ---- */
const TREE_POS = {
  // era: {tech: [column, row]}
  0: { agri: [0, 0], horse: [1, 0], mining: [0, 1], bronze: [1, 1], archery: [0, 2],
       writing: [0, 3], trade: [1, 3], sailing: [2, 3], rites: [0, 4] },
  1: { constr: [0, 0], engineer: [1, 0], iron: [0, 1], siege: [1, 1], law: [0, 2],
       oath: [1, 2], coinage: [0, 3], highrites: [0, 4] },
  2: { press: [0, 0], signals: [1, 0], forges: [0, 1], industry: [1, 1], finance: [0, 2],
       quiet: [1, 2], charts: [0, 3], stages: [1, 3] } };
function techUnlocks(techId) {
  const out = [];
  Object.entries(E.UNITS).forEach(([id, d]) => { if (d.tech === techId) out.push({ id, name: d.name, mark: "▲", cls: "", cat: "units" }); });
  Object.entries(E.BUILDINGS).forEach(([id, d]) => { if (d.tech === techId)
    out.push({ id, name: d.name, mark: d.wonder ? "★" : d.project ? "◆" : "■",
      cls: d.wonder || d.project ? "wonder" : "", cat: d.wonder || d.national || d.project ? "wonders" : "buildings" }); });
  Object.entries(E.GOVERNMENTS).forEach(([id, d]) => { if (d.tech === techId)
    out.push({ id, name: d.name, mark: "●", cls: "gov", cat: "governments" }); });
  return out;
}
function techPathPreview(techId) {
  // Dry run queueTechPath on a copy of the civs, so distant cards can
  // quote the real path without touching the live game.
  const fake = { maxTurns: st.maxTurns, civs: JSON.parse(JSON.stringify(st.civs)) };
  const r = E.queueTechPath(fake, 0, techId);
  return r.ok ? r : null;
}
function openTree(era) { markGuide("tree");
  if (!st) return;
  const civ = st.civs[0], myEra = E.civEra(st, 0);
  treeEra = era == null ? (treeEra == null ? myEra : treeEra) : era;
  const adv = E.advisors(st, 0).science, r = E.civRates(st, 0);
  const pos = TREE_POS[treeEra];
  const CW = 248, CH = 104, GX = 72, GY = 10, X0 = 148, Y0 = 6;
  const cols = Math.max(...Object.values(pos).map(p => p[0])) + 1;
  const rows = Math.max(...Object.values(pos).map(p => p[1])) + 1;
  const W = X0 + cols * CW + (cols - 1) * GX + 8, H = Y0 + rows * CH + (rows - 1) * GY + 8;
  const xy = id => ({ x: X0 + pos[id][0] * (CW + GX), y: Y0 + pos[id][1] * (CH + GY) });
  const avail = new Set(adv.available);
  const stateOf = t => civ.techs.includes(t.id) ? "done"
    : civ.research === t.id ? "current"
    : (civ.researchQueue || []).includes(t.id) ? "queued"
    : avail.has(t.id) ? "available" : "locked";
  // Arrows: same era prerequisites card to card, earlier eras as a stub
  // in from the left with the name on it, so nothing is hidden.
  let arrows = "";
  const marker = `<defs><marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="#16130e"/></marker></defs>`;
  E.TECHS.filter(t => t.era === treeEra).forEach(t => {
    const b = xy(t.id);
    const prior = t.reqs.filter(q => !pos[q]);
    t.reqs.filter(q => pos[q]).forEach(q => {
      const a = xy(q), x1 = a.x + CW, y1 = a.y + CH / 2, x2 = b.x - 4, y2 = b.y + CH / 2;
      const done = civ.techs.includes(q);
      arrows += `<path d="M${x1} ${y1} C ${x1 + 44} ${y1}, ${x2 - 44} ${y2}, ${x2} ${y2}"
        fill="none" stroke="${done ? "#0e7c86" : "#16130e"}" stroke-width="${done ? 3.5 : 2.2}"
        ${done ? "" : 'stroke-dasharray="6 5"'} marker-end="url(#arr)"/>`;
    });
    if (prior.length && pos[t.id][0] === 0) {
      const y = b.y + CH / 2;
      arrows += `<path d="M8 ${y} L${b.x - 4} ${y}" fill="none" stroke="#16130e" stroke-width="2.2"
        stroke-dasharray="6 5" marker-end="url(#arr)"/>` +
        prior.map((q, i) => `<text x="10" y="${y - 8 + i * 26}" font-size="11.5" font-weight="700"
          fill="${civ.techs.includes(q) ? "#0e7c86" : "#c62f1d"}">${esc(techById(q).name)}${civ.techs.includes(q) ? " ✓" : ""}</text>`).join("");
    }
  });
  const cards = E.TECHS.filter(t => t.era === treeEra).map(t => {
    const p = xy(t.id), s = stateOf(t), cost = E.techCost(st, 0, t.id);
    const preview = s === "locked" || s === "queued" ? techPathPreview(t.id) : null;
    const meta = s === "done" ? cost + " sci · known"
      : s === "current" ? civ.scienceBank + " / " + cost + " banked · " +
          turnWord(turnsFor(Math.max(0, cost - civ.scienceBank), r.sci))
      : s === "available" ? cost + " sci · about " + turnWord(turnsFor(Math.max(0, cost - civ.scienceBank), r.sci))
      : preview ? cost + " sci · path " + preview.path.length + ", " +
          turnWord(turnsFor(Math.max(0, preview.turns - civ.scienceBank), r.sci))
      : cost + " sci";
    let unlocks = techUnlocks(t.id);
    // Three Array parts are one idea on a card. The Archive lists each.
    if (unlocks.filter(u => E.BUILDINGS[u.id] && E.BUILDINGS[u.id].project).length > 1)
      unlocks = unlocks.filter(u => !(E.BUILDINGS[u.id] && E.BUILDINGS[u.id].project))
        .concat({ id: "arraycore", name: "Relay Array x3", mark: "◆", cls: "wonder", cat: "wonders" });
    return `<div class="tech-card ${s}" data-tech="${t.id}" role="button" tabindex="0"
      style="left:${p.x}px;top:${p.y}px;width:${CW}px;height:${CH}px"
      title="${s === "done" ? "Known. Click for the Archive entry" : s === "available" ? "Click to research this now" : "Click to queue the whole path here"}">
      <span class="state">${{ done: "KNOWN", current: "RESEARCHING", queued: "QUEUED " + ((civ.researchQueue || []).indexOf(t.id) + 2), available: "OPEN", locked: t.optional ? "OPTIONAL" : "LOCKED" }[s]}</span>
      <h4>${esc(t.name)}</h4><div class="meta">${meta}${t.optional && s !== "locked" ? " · optional" : ""}</div>
      <div>${unlocks.map(u => `<span class="chip ${u.cls}">${u.mark} ${esc(u.name)}</span>`).join("") ||
        `<span class="desc">${esc(t.desc)}</span>`}</div>
      ${t.reqs.length ? `<div class="desc">needs ${t.reqs.map(q =>
        esc(techById(q).name) + (civ.techs.includes(q) ? " ✓" : "")).join(", ")}</div>` : ""}
      <button class="linkish arch" data-arch="techs:${t.id}">archive</button></div>`;
  }).join("");
  const required = e => E.TECHS.filter(t => t.era === e && !t.optional);
  const gateText = treeEra < 2
    ? `Era gate: know ${E.ERA_GATE[treeEra]} of the ${required(treeEra).length} required ${E.ERAS[treeEra]} techs to enter the ${E.ERAS[treeEra + 1]}. You know ${required(treeEra).filter(t => civ.techs.includes(t.id)).length}. Optional techs never block the gate.`
    : "The last era. Signal Towers opens the Relay Array and council votes.";
  const discount = E.TECHS.some(t => !civ.techs.includes(t.id) && E.techCost(st, 0, t.id) <
    Math.round(t.cost * Math.pow(st.maxTurns / 70, 1.4)));
  showPanel("tree", treeEra, "TECH <span>TREE</span>",
    `Science advisor. You are in the <b>${E.ERAS[myEra]}</b>, ${civ.techs.length} of ${E.TECHS.length} techs known, science +${r.sci} a turn, ${civ.scienceBank} banked.` +
    (discount ? " Techs rivals already know are discounted." : "") +
    " Click an open tech to research it. Click a distant one and the whole path queues, gates included.",
    warnHtml(adv.warnings, civ.research
      ? "Researching " + techById(civ.research).name + ((civ.researchQueue || []).length
          ? ", then " + civ.researchQueue.map(id => techById(id).name).join(", ") : "") + "."
      : "Every tech is known. Science now just feeds the score.") +
    `<div class="tabs">${E.ERAS.map((name, e) =>
      `<button data-era="${e}" class="${e === treeEra ? "on" : ""}">${name}
       <span class="n">${E.TECHS.filter(t => t.era === e && civ.techs.includes(t.id)).length}/${E.TECHS.filter(t => t.era === e).length}</span></button>`).join("")}
      <button data-clear-queue ${civ.research ? "" : "disabled"}>Clear research</button></div>
     <div style="overflow-x:auto"><div class="tree-wrap" style="width:${W}px;height:${H}px">
       <svg width="${W}" height="${H}">${marker}${arrows}</svg>${cards}</div></div>
     <p class="era-gate">${gateText}</p>
     <p class="small dim">▲ unit · ■ building · ★ wonder · ◆ Array part · ● government. Teal arrows are prerequisites you already hold.</p>
     <div class="box" style="margin-top:12px"><h3>SLIDERS</h3>${slidersHtml("tree-sl")}</div>`);
  $("panel-body").querySelectorAll("[data-era]").forEach(b =>
    b.onclick = () => openTree(Number(b.dataset.era)));
  const clear = $("panel-body").querySelector("[data-clear-queue]");
  if (clear) clear.onclick = () => { civ.research = null; civ.researchQueue = []; afterChange(() => openTree(treeEra)); };
  $("panel-body").querySelectorAll(".tech-card").forEach(card => {
    const go = () => {
      const id = card.dataset.tech;
      if (civ.techs.includes(id)) { openArchive("techs", id); return; }
      if (busy) return;
      const res = E.queueTechPath(st, 0, id);
      if (!res.ok) { notify(res.why); sfx("error"); return; }
      st.tutorial.researched = true; sfx("tech");
      notify(res.path.length > 1
        ? "Path queued: " + res.path.map(x => techById(x).name).join(", ") + "."
        : "Researching " + techById(id).name + ".");
      afterChange(() => openTree(treeEra));
    };
    card.onclick = ev => { if (!ev.target.closest("[data-arch]")) go(); };
    card.onkeydown = ev => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); go(); } };
  });
  bindArchiveLinks();
  bindSliders("tree-sl", () => openTree(treeEra));
}
function bindArchiveLinks() {
  $("panel-body").querySelectorAll("[data-arch]").forEach(b => b.onclick = ev => {
    ev.stopPropagation();
    const [cat, id] = b.dataset.arch.split(":");
    openArchive(cat, id);
  });
}

/* ---- advisors. One question per tab, with the control that fixes it
   on the same screen. All data from E.advisors and friends. ---- */
const ADVISOR_TABS = [["domestic", "Domestic"], ["science", "Science"], ["military", "Military"],
  ["foreign", "Foreign"], ["trade", "Trade"], ["culture", "Culture"],
  ["victory", "Victory"], ["demographics", "Demographics"]];
const LEVEL_NAME = ["regular", "veteran", "elite"];
function dealText(d) {
  const side = it => [it.gold ? it.gold + " gold" : "", it.gpt ? it.gpt + " gold a turn" : "",
    ...(it.techs || []).map(t => techById(t) ? techById(t).name : t),
    ...(it.resources || []).map(r => E.RESOURCES[r] ? E.RESOURCES[r].name : r),
    it.map ? "map" : "", it.passage ? "passage" : "", it.peace ? "peace" : "",
    it.alliance != null ? "alliance against " + E.CIVDEF[it.alliance].name : ""].filter(Boolean).join(", ") || "nothing";
  return `${E.CIVDEF[d.from].name} gives ${side(d.offer)}. ${E.CIVDEF[d.to].name} gives ${side(d.ask)}.` +
    (d.ends ? ` Runs to turn ${d.ends}.` : "");
}
function resourceChips(res) {
  const ids = Object.keys(res.counts || {});
  return ids.length ? ids.map(id => `<span class="chip">${E.RESOURCES[id].name} x${res.counts[id]}${
    res.surplus.includes(id) ? " surplus" : ""}${(res.traded || []).includes(id) ? " by trade" : ""}</span>`).join("")
    : '<span class="dim">Nothing in your borders yet. Borders and trade fix that.</span>';
}
function openAdvisors(tab) { if (tab === "victory") markGuide("victory");
  if (!st) return;
  advisorTab = tab || advisorTab;
  const A = E.advisors(st, 0), civ = st.civs[0], r = A.domestic.rates;
  let body = "";
  if (advisorTab === "domestic") {
    body = warnHtml(A.domestic.warnings, "The books balance and nobody is rioting.") +
    `<div class="grid3">
       <div class="box"><h3>TREASURY</h3><div class="big-num">${civ.gold}</div>
         <p>Gold ${signed(r.goldNet)} a turn. Tax ${r.gold}, deals ${signed(r.deals)},
         building upkeep -${r.buildingUpkeep}, army support -${r.unitSupport}
         (${E.civUnits(st, 0).length} units, ${r.freeSupport} free).</p></div>
       <div class="box"><h3>COMMERCE</h3><div class="big-num">${r.commerce}</div>
         <p>After <span class="red">${r.corruption} lost to corruption</span>. Science +${r.sci},
         culture +${r.culture} a turn across ${A.domestic.cities.length} cities.</p></div>
       <div class="box">${governmentHtml()}</div></div>
     <div class="box"><h3>SLIDERS, 10 PERCENT STEPS</h3>${slidersHtml("dom-sl")}</div>
     <div class="box"><h3>CITIES, CLICK ONE TO RUN IT</h3>
     <table class="data"><tr><th>City</th><th>Pop</th><th>Food</th><th>Prod</th><th>Commerce</th>
       <th>Sci</th><th>Gold</th><th>Corruption</th><th>Mood</th><th>Culture</th><th>Loyalty</th><th>Building</th></tr>
     ${A.domestic.cities.map(c => `<tr class="click" data-city="${c.id}">
       <td><b>${esc(c.name)}</b>${c.capital ? " ★" : ""}</td><td>${c.pop}</td>
       <td class="${c.foodNet < 0 ? "red" : ""}">${signed(c.foodNet)}</td><td>${c.prod}</td><td>${c.commerce}</td>
       <td>${c.sci}</td><td>${c.gold}</td>
       <td>${c.corruption || c.waste ? `<span class="red">-${c.corruption} / -${c.waste} waste</span>` : "0"}</td>
       <td>${c.disorder ? '<span class="red">DISORDER</span>' : c.happy + " happy / " + c.unhappy}</td>
       <td>${c.culture} (+${c.culturePerTurn})</td>
       <td class="${c.loyalty < 40 ? "red" : ""}">${c.loyalty}</td>
       <td>${c.queue.length ? esc(itemName(c.queue[0])) + " " + c.prodBank + "/" + E.itemCost(st, c.queue[0]) +
         (c.queue.length > 1 ? " +" + (c.queue.length - 1) + " queued" : "") : '<span class="red">nothing</span>'}</td></tr>`).join("")}
     </table></div>`;
  } else if (advisorTab === "science") {
    const s = A.science;
    body = warnHtml(s.warnings, "The labs have orders.") +
    `<div class="grid3">
       <div class="box"><h3>ERA</h3><div class="big-num">${esc(s.eraName)}</div>
         <p>${s.known.length} of ${E.TECHS.length} techs. Rivals: ${[1,2,3].map(i =>
           E.CIVDEF[i].name + " " + st.civs[i].techs.length + " (" + E.ERAS[E.civEra(st, i)] + ")").join(", ")}.</p></div>
       <div class="box"><h3>RESEARCH</h3><p>${s.research
         ? `<b>${esc(techById(s.research).name)}</b>, ${s.bank} / ${s.costs[s.research]} banked, about ${turnsFor(Math.max(0, s.costs[s.research] - s.bank), s.perTurn)} turns at +${s.perTurn}.`
         : "Nothing picked."}${s.queue.length ? "<br>Then " + s.queue.map(id => esc(techById(id).name)).join(", ") + "." : ""}</p>
         <div class="actions"><button class="go" data-go="tree">Open the tech tree</button></div></div>
       <div class="box"><h3>OPEN NOW</h3><p>${s.available.length
         ? s.available.map(id => `<button class="linkish" data-pick-tech="${id}">${esc(techById(id).name)}</button> ${s.costs[id]}`).join("<br>")
         : "Nothing. The tree is done or gated."}</p></div></div>
     <div class="box"><h3>SLIDERS</h3>${slidersHtml("sci-sl")}</div>
     <div class="box"><h3>KNOWN</h3><p>${s.known.map(id =>
       `<button class="linkish" data-arch="techs:${id}">${esc(techById(id).name)}</button>`).join(" · ") || "Nothing yet."}</p></div>`;
  } else if (advisorTab === "military") {
    const m = A.military;
    body = warnHtml(m.warnings, "Support is under control.") +
    `<div class="grid2"><div class="box"><h3>YOUR FORCES, POWER ${m.power}</h3>
       <p>${m.units.length} units, ${m.freeSupport} free support, ${m.unitSupport} gold a turn over the line.
       Click a unit to jump to it.</p>
       <table class="data"><tr><th>Unit</th><th>HP</th><th>Level</th><th>XP</th><th>Where</th><th>Orders</th></tr>
       ${m.units.map(u => `<tr class="click" data-unit="${u.id}"><td><b>${E.UNITS[u.type].name}</b></td>
         <td class="${u.hp <= u.maxHp / 3 ? "red" : ""}">${u.hp}/${u.maxHp}</td>
         <td>${LEVEL_NAME[u.level] || u.level}</td><td>${u.xp}</td><td>${u.x}, ${u.y}</td>
         <td>${u.job ? E.JOBS[u.job.kind].name + ", " + u.job.turns + " turns" : u.automate ? "automated" : ""}</td></tr>`).join("")}
       </table></div>
     <div class="box"><h3>RIVALS</h3>${m.rivals.map(x => `<p>
       <b style="color:${CIV_INK[x.id]}">${E.CIVDEF[x.id].name}</b> ${st.civs[x.id].alive
         ? "power " + x.power + ", " + x.units + " units" + (x.war ? ' <span class="red">AT WAR WITH YOU</span>' : "") +
           (x.intel ? " · you hold current intel" : " · espionage buys the detail")
         : "fallen"}</p>`).join("")}
       <p class="dim">Power counts unit strength, levels and cities. Bombardment softens, it never kills.
       Veterans come from barracks, harbors and winning.</p>
       <div class="actions"><button data-go="trade">Espionage and deals</button></div></div></div>`;
  } else if (advisorTab === "foreign") {
    const f = A.foreign;
    const nodes = [[190, 46], [340, 150], [190, 254], [40, 150]];
    let lines = "";
    for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) {
      if (!st.civs[i].alive || !st.civs[j].alive) continue;
      const war = st.wars[i][j];
      const deal = (st.deals || []).some(d => (d.from === i && d.to === j) || (d.from === j && d.to === i));
      lines += `<line x1="${nodes[i][0]}" y1="${nodes[i][1]}" x2="${nodes[j][0]}" y2="${nodes[j][1]}"
        stroke="${war ? "#c62f1d" : deal ? "#d99a00" : "#8a7f66"}" stroke-width="${war || deal ? 4 : 1.6}"
        ${deal && !war ? 'stroke-dasharray="8 5"' : ""}/>` +
        (i === 0 ? `<text x="${nodes[i][0] + (nodes[j][0] - nodes[i][0]) * .36 + 8}" y="${nodes[i][1] + (nodes[j][1] - nodes[i][1]) * .36}"
          font-size="13" font-weight="900" fill="${war ? "#c62f1d" : "#16130e"}">${war ? "WAR" : signed(st.relations[0][j])}</text>` : "");
    }
    body = warnHtml(f.warnings, "No offers waiting. Talk to somebody.") +
    `<div class="grid2"><div class="box"><h3>THE MAP OF GRUDGES</h3>
       <svg width="400" height="310" style="max-width:100%">${lines}
       ${nodes.map(([x, y], i) => `<g opacity="${st.civs[i].alive ? 1 : .3}">
         <rect x="${x - 52}" y="${y - 20}" width="104" height="40" fill="${E.CIVDEF[i].color}" stroke="#16130e" stroke-width="3"/>
         <text x="${x}" y="${y + 5}" text-anchor="middle" font-size="14" font-weight="900" fill="#fff">${E.CIVDEF[i].name}</text></g>`).join("")}
       </svg><p class="small dim">Red is war. Dashed gold is a running deal. Numbers are relations with you.</p>
       <p>Council projection: ${f.votes.votes.map((v, i) => E.CIVDEF[i].name + " " + v).join(", ")}.
       ${st.council.lastVote ? "Last vote turn " + st.council.lastVote.turn + "." : "No vote called yet."}</p></div>
     <div>${f.rivals.map(x => `<div class="box" style="border-left:10px solid ${E.CIVDEF[x.id].color}">
       <h3>${esc(E.CIVDEF[x.id].leader)} · ${E.CIVDEF[x.id].name}</h3>
       <p>${!x.alive ? "Fallen." : (x.war ? '<span class="red">At war with you.</span> ' : "Relations " + signed(x.relations) + ". ") +
         E.ERAS[x.era] + ", " + E.GOVERNMENTS[x.government].name +
         (x.passage ? ", passage both ways" : "") +
         (x.reputationBroken ? '. <span class="red">Broke a deal: lump sums only</span>' : "") + "."}</p>
       <p class="small dim">${x.reasons.length ? x.reasons.map(m => "T" + m.turn + " " + esc(m.text)).join("<br>") : "No history yet."}</p>
       ${x.alive ? `<div class="actions"><button data-trade-with="${x.id}">Bargaining table</button>
         <button data-go="relations">War, peace, models</button></div>` : ""}</div>`).join("")}</div></div>`;
  } else if (advisorTab === "trade") {
    const t = A.trade;
    body = warnHtml(t.warnings, "Resources in hand, surplus to sell.") +
    `<div class="box"><h3>YOUR RESOURCES</h3><p>${resourceChips(t.resources)}</p>
       <p>Deals net ${signed(t.goldPerTurn)} gold a turn. Strategic resources gate units.
       Each luxury is a happy face, and a market makes later luxuries count more.
       ${(civ.reputationUntil || 0) > st.turn ? '<span class="red">You broke a deal: lump sums only until turn ' + civ.reputationUntil + ".</span>" : ""}</p></div>
     <div class="box"><h3>RUNNING DEALS</h3>${t.deals.length
       ? t.deals.map(d => `<div class="preset"><span>${esc(dealText(d))}</span>
           <button data-break="${d.id}">Tear it up</button></div>`).join("")
       : "<p>None. Six turn deals are how gold per turn buys a tech today.</p>"}
       <p class="small dim">Tearing one up early costs your reputation for 20 turns.</p></div>
     <div class="grid3">${t.rivals.map(x => `<div class="box" style="border-top:8px solid ${E.CIVDEF[x.id].color}">
       <h3>${E.CIVDEF[x.id].name}</h3>
       <p>${x.gold} gold. Surplus: ${x.surplus.map(id => E.RESOURCES[id].name).join(", ") || "none"}.<br>
       Techs you lack: ${x.techsYouLack.map(id => techById(id).name).join(", ") || "none"}.<br>
       Techs they lack: ${x.techsTheyLack.map(id => techById(id).name).join(", ") || "none"}.</p>
       <div class="actions"><button class="go" data-trade-with="${x.id}">Trade</button></div></div>`).join("")}</div>`;
  } else if (advisorTab === "culture") {
    const c = A.culture, vp = c.progress;
    body = warnHtml(c.warnings, "Borders are loyal.") +
    `<div class="grid2"><div class="box"><h3>TOTAL CULTURE</h3><div class="big-num">${c.total}</div>
       <p>+${c.perTurn} a turn. Culture victory needs ${c.goal} and ${E.victoryProgress(st).cultureRatio} times the next rival.
       You sit at ${vp.culture.ratio.toFixed(2)} times.</p>${barHtml(vp.culture.pct)}
       <table class="data"><tr><th>City</th><th>Culture</th><th>Per turn</th><th>Borders</th><th>Loyalty</th></tr>
       ${c.cities.map(x => { const city = E.civCities(st, 0).find(y => y.name === x.name);
         return `<tr class="click" data-city="${city ? city.id : ""}"><td><b>${esc(x.name)}</b></td>
           <td>${x.culture}</td><td>+${x.perTurn}</td><td>radius ${city ? E.borderRadius(city) : "?"}</td>
           <td class="${x.loyalty < 40 ? "red" : ""}">${x.loyalty}</td></tr>`; }).join("")}</table>
       <p class="small dim">Borders grow at 25 and 80 culture. Loyalty falls under rival culture,
       foreign citizens and disorder. Garrisons and culture buildings hold a city.</p></div>
     <div class="box"><h3>WONDERS OF THE WORLD</h3>
       ${E.WONDERS.map(id => { const w = c.wonders[id], race = st.cities.filter(x => x.queue === id);
         return `<div class="preset"><span><button class="linkish" data-arch="wonders:${id}">${E.BUILDINGS[id].name}</button>
           <br><small class="dim">${esc(E.BUILDINGS[id].desc)}${E.BUILDINGS[id].expires
             ? (w && !E.wonderActive(st, w.civ, id) ? " EXPIRED, culture stays." : " Effect ends at " + techById(E.BUILDINGS[id].expires).name + ".") : ""}</small></span>
           <b>${w ? E.CIVDEF[w.civ].name + ", " + esc(w.city) + " T" + w.turn
             : race.length ? "racing: " + race.map(x => E.CIVDEF[x.civ].name).join(", ") : "unbuilt"}</b></div>`; }).join("")}
       </div></div>`;
  } else if (advisorTab === "victory") {
    const vp = A.victory;
    const rows = [
      ["Conquest", v => v.conquest.rivalsLeft + " rivals left", v => 1 - v.conquest.rivalsLeft / 3],
      ["Domination, 52% land and 55% people", v => pct(v.domination.land) + " land, " + pct(v.domination.pop) + " people", v => v.domination.pct],
      ["Culture, " + vp.cultureGoal + " and " + vp.cultureRatio + "x next", v => v.culture.total + ", " + v.culture.ratio.toFixed(2) + "x", v => v.culture.pct],
      ["Relay Array, 3 parts, different cities", v => v.science.parts + " of 3" + (v.science.unlocked ? "" : ", needs Signal Towers"), v => v.science.pct],
      ["Council vote", v => v.diplomacy.votes + " of " + v.diplomacy.of + " projected" + (v.diplomacy.canCall ? ", can call it" : ""), v => v.diplomacy.of ? v.diplomacy.votes / v.diplomacy.of : 0],
      ["Score at turn " + st.maxTurns, v => String(v.score), v => v.score / Math.max(1, ...vp.civs.map(x => x.score)) ] ];
    body = `<div class="box"><h3>EVERY ENDING, EVERY EMPIRE</h3>
      <table class="data"><tr><th>Victory</th>${E.CIVDEF.slice(0,4).map((d, i) =>
        `<th style="color:${CIV_INK[i]}">${d.name}${st.civs[i].alive ? "" : " (fallen)"}</th>`).join("")}</tr>
      ${rows.map(([label, text, frac], ri) => `<tr><td><b>${label}</b>${["", "domination", "culture", "science", "diplomacy", ""][ri] && st.victories && !st.victories[["", "domination", "culture", "science", "diplomacy", ""][ri]] ? ' <span class="red">OFF</span>' : ""}</td>
        ${vp.civs.map(v => `<td style="min-width:150px">${esc(text(v))}${barHtml(frac(v), v.id === 0 ? "" : "gold")}</td>`).join("")}</tr>`).join("")}
      </table>
      <p>Turn ${st.turn} of ${st.maxTurns}. This screen is where endgame wars come from:
      if a rival bar is nearly full, that is your target and your clock.</p>
      <div class="actions"><button data-council ${vp.civs[0].diplomacy.canCall && !busy ? "" : "disabled"}>
        Call a council vote</button>
        <span class="small dim">${vp.civs[0].diplomacy.canCall
          ? "Majority wins the game on the spot. Projection above, ten turns between votes."
          : "Needs Signal Towers or the Signal Spire."}</span></div></div>
      <div class="box"><h3>SCORE BREAKDOWN, YOU</h3><p>${Object.entries(E.scoreBreakdown(st, 0))
        .map(([k, v]) => k + " <b>" + v + "</b>").join(" · ")}</p></div>`;
  } else {
    const d = A.demographics;
    const keys = [["population", "Population"], ["land", "Land tiles"], ["production", "Production"],
      ["commerce", "Commerce"], ["science", "Science"], ["culture", "Culture"], ["power", "Power"],
      ["approval", "Approval %"], ["literacy", "Literacy %"], ["score", "Score"]];
    body = `<div class="grid2"><div class="box"><h3>DEMOGRAPHICS, RANK IN BRACKETS</h3>
      <table class="data"><tr><th></th>${d.rows.map(x => `<th style="color:${CIV_INK[x.id]}">${x.name}</th>`).join("")}</tr>
      ${keys.map(([k, label]) => `<tr><td><b>${label}</b></td>${d.rows.map(x =>
        `<td>${x[k]} <span class="dim">(${x.ranks[k]})</span></td>`).join("")}</tr>`).join("")}
      <tr><td><b>Cities / techs</b></td>${d.rows.map(x => `<td>${x.cities} / ${x.techs}</td>`).join("")}</tr>
      <tr><td><b>Era</b></td>${d.rows.map(x => `<td>${E.ERAS[x.era]}</td>`).join("")}</tr></table></div>
     <div class="box"><h3>TOP CITIES</h3>
      ${d.topCities.map((c, i) => `<div class="preset"><span><b>${i + 1}. ${esc(c.name)}</b>
        <span style="color:${CIV_INK[c.civ]};font-weight:900">${E.CIVDEF[c.civ].name}</span></span>
        <span>pop ${c.pop} · culture ${c.culture} · ${c.buildings} buildings</span></div>`).join("")}
      <div class="actions"><button data-go="graphs">History graphs</button></div></div></div>`;
  }
  showPanel("advisors", advisorTab, "ADVI<span>SORS</span>",
    "The whole empire without clicking every city. Each tab carries the control that fixes what it shows.",
    `<div class="tabs">${ADVISOR_TABS.map(([k, label]) =>
      `<button data-tab="${k}" class="${k === advisorTab ? "on" : ""}">${label}</button>`).join("")}</div>` + body);
  $("panel-body").querySelectorAll("[data-tab]").forEach(b => b.onclick = () => openAdvisors(b.dataset.tab));
  $("panel-body").querySelectorAll("[data-city]").forEach(el => el.onclick = () => {
    if (el.dataset.city) openCity(Number(el.dataset.city)); });
  $("panel-body").querySelectorAll("[data-unit]").forEach(el => el.onclick = () => {
    const u = st.units.find(x => x.id === Number(el.dataset.unit)); if (!u) return;
    closePanel(); sel = { kind: "unit", id: u.id, x: u.x, y: u.y };
    refreshReach(); centreOn(u.x, u.y); renderSelection(); drawMap();
  });
  $("panel-body").querySelectorAll("[data-trade-with]").forEach(b =>
    b.onclick = () => openTrade(Number(b.dataset.tradeWith)));
  $("panel-body").querySelectorAll("[data-go]").forEach(b => b.onclick = () => {
    if (b.dataset.go === "tree") openTree();
    else if (b.dataset.go === "trade") openTrade();
    else if (b.dataset.go === "graphs") openGraphs();
    else if (b.dataset.go === "relations") relationsModal();
  });
  $("panel-body").querySelectorAll("[data-pick-tech]").forEach(b => b.onclick = () => {
    const res = E.queueTechPath(st, 0, b.dataset.pickTech);
    if (res.ok) { st.tutorial.researched = true; sfx("tech"); afterChange(() => openAdvisors("science")); }
  });
  $("panel-body").querySelectorAll("[data-break]").forEach(b => b.onclick = () =>
    confirmModal("TEAR IT UP?", "Breaking a deal early costs your reputation for 20 turns. Rivals will demand lump sums.",
      "Break it", () => { const out = []; E.cancelDeal(st, 0, Number(b.dataset.break), out);
        sfx("war"); afterChange(() => openAdvisors("trade")); }));
  const council = $("panel-body").querySelector("[data-council]");
  if (council) council.onclick = () => {
    const out = [], res = E.callCouncil(st, 0, out);
    if (!res.ok) { notify(res.why); sfx("error"); return; }
    out.forEach(e => notify(e.text)); autosave();
    if (st.over) { closePanel(); endScreen(); } else openAdvisors("victory");
  };
  if (advisorTab === "domestic") { bindSliders("dom-sl", () => openAdvisors("domestic")); bindGovernment(() => openAdvisors("domestic")); }
  if (advisorTab === "science") bindSliders("sci-sl", () => openAdvisors("science"));
  bindArchiveLinks();
}

/* ---- city screen. Worked tiles, specialists, the red numbers, queue,
   rush. Click a worked tile to pull that citizen in as an entertainer,
   click an open tile to put somebody on it. ---- */
const RES_MARK = { wheat: "W", iron: "Fe", horses: "H", coal: "C", gold: "Au", gems: "◆", spice: "S", silk: "~" };
function cityGrowth(city, y) {
  const cap = (city.buildings.includes("aqueduct") || E.tile(st, city.x, city.y).river) ? 9 : 6;
  const need = 12 + city.pop * 9;
  if (city.pop >= cap) return { cap, text: "at the population " + cap + " cap" + (cap === 6 ? ". An aqueduct or a river takes it further" : "") };
  if (y.disorder) return { cap, text: "not growing, disorder" };
  if (y.foodNet <= 0) return { cap, text: "not growing at " + signed(y.foodNet) + " food" };
  return { cap, text: "grows in " + Math.max(1, Math.ceil((need - city.food) / y.foodNet)) +
    " turns (" + city.food + "/" + need + " food, cap " + cap + ")" };
}
function openCity(cityId) {
  if (!st) return;
  let city = st.cities.find(c => c.id === cityId && c.civ === 0) ||
    (sel && sel.kind === "city" ? st.cities.find(c => c.id === sel.id && c.civ === 0) : null) ||
    E.civCities(st, 0)[0];
  if (!city) { notify("No city to run."); return; }
  const y = E.cityYields(st, city), worked = E.workedTiles(st, city);
  const legal = E.workableTiles(st, city), res = E.civResources(st, 0);
  const growth = cityGrowth(city, y), sp = city.specialists || {};
  const spCount = (sp.scientist || 0) + (sp.tax || 0) + (sp.entertainer || 0);
  const queue = E.productionQueue(st, city), rush = E.rushCost(st, city);
  let grid = "";
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
    const x = city.x + dx, yy = city.y + dy;
    if (x < 0 || yy < 0 || x >= st.w || yy >= st.h) { grid += `<div class="ctile out"></div>`; continue; }
    const t = E.tile(st, x, yy), yv = E.tileYield(st, x, yy, city);
    const isWorked = worked.some(w => w.x === x && w.y === yy);
    const isLegal = legal.some(w => w.x === x && w.y === yy);
    const centre = !dx && !dy;
    grid += `<div class="ctile ${centre ? "centre" : isWorked ? "worked workable" : isLegal ? "workable" : "out"}"
      ${isLegal ? `data-tile="${x},${yy}" role="button" tabindex="0"` : ""}
      style="background:${TCOL[t.t]}" title="${esc(tileText(x, yy))}">
      ${centre ? "CITY<br>" + city.pop : yv.f + "F " + yv.p + "P" + (yv.g ? "<br>" + yv.g + "C" : "")}
      ${t.res ? `<span class="res" title="${E.RESOURCES[t.res].name}">${RES_MARK[t.res] || "?"}</span>` : ""}
      <span class="imp">${[t.river ? "≈" : "", t.road ? "=" : "", t.imp ? t.imp.toUpperCase() : ""].filter(Boolean).join(" ")}</span></div>`;
  }
  const faces = (n, ch, color) => `<span style="color:${color}">${ch.repeat(Math.min(14, Math.max(0, n)))}</span>`;
  const itemCard = id => {
    const d = E.itemDef(id), can = E.canBuild(st, city, id);
    const turns = Math.max(1, Math.ceil((E.itemCost(st, id) - (city.queue === id ? city.prodBank : 0)) / Math.max(1, y.prod)));
    return `<div class="item ${can.ok ? "" : "locked"}"><h4>${d.wonder ? "★ " : ""}${esc(d.name)}
      <span class="dim">${E.itemCost(st, id)} · ${turns}t</span></h4>
      <p>${esc(d.desc)}${d.upkeep ? " Upkeep " + d.upkeep + "." : ""}${can.ok ? "" : "<br><b>" + esc(can.why) + "</b>"}</p>
      ${can.ok && !busy ? `<div class="actions"><button data-build-now="${id}" class="${city.queue === id ? "" : "go"}">${city.queue === id ? "Building" : "Build now"}</button>
        <button data-queue-add="${id}">+ Queue</button></div>` : ""}</div>`;
  };
  const groups = [
    ["UNITS", Object.keys(E.UNITS).filter(id => !E.UNITS[id].wild)],
    ["BUILDINGS", Object.keys(E.BUILDINGS).filter(id => !E.BUILDINGS[id].wonder && !E.BUILDINGS[id].national && !E.BUILDINGS[id].project)],
    ["WONDERS AND PROJECTS", Object.keys(E.BUILDINGS).filter(id => E.BUILDINGS[id].wonder || E.BUILDINGS[id].national || E.BUILDINGS[id].project)] ];
  showPanel("city", city.id, esc(city.name.toUpperCase()) + (city.capital ? " <span>★</span>" : ""),
    `Population ${city.pop} · ${city.hp} HP · ${growth.text} · culture ${city.culture || 0} (+${y.culture}, borders radius ${E.borderRadius(city)}) · loyalty ${city.loyalty}` +
    (city.foreignCiv != null && city.foreignCiv !== 0 ? " · taken from " + E.CIVDEF[city.foreignCiv].name : "") +
    (city.capital ? "" : y.connected ? " · road linked to the capital, +1 commerce, less corruption" : " · NOT road linked, a road to the capital pays") +
    (E.isCoastal(st, city.x, city.y) ? " · coastal" : "") + (E.tile(st, city.x, city.y).river ? " · on a river" : ""),
    `<div class="tabs">${E.civCities(st, 0).map(c =>
      `<button data-city-tab="${c.id}" class="${c.id === city.id ? "on" : ""}">${esc(c.name)} <span class="n">${c.pop}</span></button>`).join("")}
      <button data-city-map>Show on map</button></div>
    ${y.disorder ? `<div class="warn-line">DISORDER. ${y.unhappy} unhappy against ${y.happy} happy faces, output halved. Luxury slider, shrine, entertainer, garrison or a luxury trade.</div>` : ""}
    <div class="city-top">
      <div class="box"><h3>WORKED TILES</h3><div class="tile-grid">${grid}</div>
        <p class="small dim">${worked.length} citizens on tiles, ${spCount} specialists. White frame is worked.
        Click a worked tile to pull that citizen in as an entertainer. Click an open tile to staff it.
        F food, P production, C commerce, ≈ river, = road.</p>
        <div class="actions"><button data-auto-tiles>Let the governor pick tiles</button></div>
        <h3>SPECIALISTS</h3>
        ${Object.entries(E.SPECIALISTS).map(([k, d]) => `<div class="preset"><span><b>${d.name}</b>
          <small class="dim">${d.sci ? "+" + d.sci + " science" : d.gold ? "+" + d.gold + " gold" : "+" + d.happy + " happy faces"}, ignores corruption</small></span>
          <span><button data-sp="${k}:-1" ${sp[k] ? "" : "disabled"}>-</button> <b>${sp[k] || 0}</b>
          <button data-sp="${k}:1" ${spCount < city.pop - 1 ? "" : "disabled"}>+</button></span></div>`).join("")}
      </div>
      <div>
        <div class="grid3">
          <div class="box"><h3>FOOD</h3><div class="big-num">${signed(y.foodNet)}</div>
            <p>${y.food} made, ${city.pop * 2} eaten. ${esc(growth.text)}.</p></div>
          <div class="box"><h3>PRODUCTION</h3><div class="big-num">${y.prod}</div>
            <p>${y.waste ? `<span class="red">${y.waste} wasted to distance and rank.</span>` : "No waste."}
            ${city.buildings.includes("courthouse") ? " Courthouse halves the loss." : ""}</p></div>
          <div class="box"><h3>COMMERCE</h3><div class="big-num">${y.commerce}</div>
            <p>${y.corruption ? `<span class="red">${y.corruption} corrupted (${Math.round(y.corruptionShare * 100)}%).</span>` : "No corruption."}
            Split by your sliders: science ${y.sci}, luxury ${y.luxury}, gold ${y.gold}, upkeep -${y.upkeep}.</p></div>
        </div>
        <div class="box"><h3>MOOD</h3>
          <div class="faces">${faces(y.happy, "●", "#2e7d46")} ${faces(y.unhappy, "●", "#c62f1d")}</div>
          <p><b>${y.happy} happy faces</b> against <b>${y.unhappy} unhappy</b>. ${y.luxuries} luxuries reach this city${
            city.buildings.includes("market") ? ", and the market makes later ones count more" : ""}.
          ${city.anger > 0 ? "Conquest anger for " + city.anger + " more turns. " : ""}
          Loyalty ${city.loyalty}${city.loyalty < 40 ? ' <span class="red">and slipping. Garrison, culture or happiness, fast</span>' : ""}.</p>
          <p>Resources in the empire: ${resourceChips(res)}</p></div>
        <div class="box"><h3>PRODUCTION QUEUE</h3>
          ${queue.length ? queue.map((id, i) => `<div class="preset"><span><b>${i === 0 ? "Now" : i + 1}.</b>
            ${esc(itemName(id))} ${i === 0 ? city.prodBank + "/" + E.itemCost(st, id) + ", about " +
              Math.max(1, Math.ceil((E.itemCost(st, id) - city.prodBank) / Math.max(1, y.prod))) + " turns" : E.itemCost(st, id) + " production"}</span>
            <button data-queue-drop="${i}">Remove</button></div>`).join("")
            : '<p class="red">Building nothing. Pick below.</p>'}
          <div class="actions">
            <button data-rush ${rush != null && st.civs[0].gold >= rush && !busy ? "" : "disabled"} class="go">
              Rush buy${rush != null ? " for " + rush + " gold" : ""}</button>
            <span class="small dim">${city.queue && rush == null ? "Wonders and Array parts cannot be bought."
              : rush != null ? "3 gold a shield" + (city.prodBank <= 0 ? ", doubled from an empty box. One turn of work first is half price" : "") +
                ". Treasury " + st.civs[0].gold + "." : "Nothing to rush."}</span>
            ${E.citizenRushCost(st, city) ? `<button data-citizen-rush ${city.pop - E.citizenRushCost(st, city) >= 1 && !busy ? "" : "disabled"}>
              Rush with ${E.citizenRushCost(st, city)} citizen${E.citizenRushCost(st, city) > 1 ? "s" : ""}</button>
              <span class="small dim">20 production a citizen, one unhappy face each for 10 turns.</span>` : ""}</div>
          ${st.civs[0].legends ? `<div class="warn-line">A Legend waits (${st.civs[0].legends}). Spend once:
            <button data-legend="work" ${city.queue ? "" : "disabled"}>Work +70 here</button>
            <button data-legend="insight">Insight</button>
            <button data-legend="songs">Songs +60 culture here</button>
            <button data-legend="patronage">Patronage +100 gold</button></div>` : ""}
          <h3>BUILT HERE</h3><p>${city.buildings.length
            ? city.buildings.map(id => `<span class="chip ${E.BUILDINGS[id].wonder ? "wonder" : ""}">${E.BUILDINGS[id].wonder ? "★ " : ""}${E.BUILDINGS[id].name}</span>`).join("")
            : "Nothing yet."}</p></div>
      </div></div>
    <div class="tabs" style="margin-top:6px">
      <button data-locked class="${cityShowLocked ? "on" : ""}">${cityShowLocked ? "Showing locked too" : "Show locked items"}</button></div>
    ${groups.map(([label, ids]) => {
      const shown = ids.filter(id => cityShowLocked || E.canBuild(st, city, id).ok);
      return shown.length ? `<h3>${label}</h3><div class="catalog">${shown.map(itemCard).join("")}</div>` : "";
    }).join("")}`);
  const again = () => openCity(city.id);
  $("panel-body").querySelectorAll("[data-city-tab]").forEach(b => b.onclick = () => openCity(Number(b.dataset.cityTab)));
  $("panel-body").querySelector("[data-city-map]").onclick = () => {
    closePanel(); sel = { kind: "city", id: city.id, x: city.x, y: city.y };
    centreOn(city.x, city.y); renderSelection(); drawMap(); };
  $("panel-body").querySelectorAll("[data-tile]").forEach(el => {
    const go = () => {
      if (busy) return;
      const [x, yy] = el.dataset.tile.split(",").map(Number);
      const now = E.workedTiles(st, city).map(w => ({ x: w.x, y: w.y }));
      const cur = Object.assign({ scientist: 0, tax: 0, entertainer: 0 }, city.specialists);
      if (now.some(w => w.x === x && w.y === yy)) {
        // Pull the citizen in. Somebody always works a tile, engine side.
        if (now.length <= 1) { notify("Somebody has to work a tile."); return; }
        cur.entertainer++;
        E.setSpecialists(st, city, cur);
        E.setWorkedTiles(st, city, now.filter(w => !(w.x === x && w.y === yy)));
      } else {
        const pool = ["entertainer", "tax", "scientist"].find(k => cur[k] > 0);
        if (pool) { cur[pool]--; E.setSpecialists(st, city, cur); now.push({ x, y: yy }); }
        else { now.pop(); now.unshift({ x, y: yy }); }  // full employment: swap the last tile out
        E.setWorkedTiles(st, city, now);
      }
      sfx("select"); afterChange(again);
    };
    el.onclick = go;
    el.onkeydown = ev => { if (ev.key === "Enter") go(); };
  });
  $("panel-body").querySelector("[data-auto-tiles]").onclick = () => {
    E.setWorkedTiles(st, city, null); afterChange(again); };
  $("panel-body").querySelectorAll("[data-sp]").forEach(b => b.onclick = () => {
    const [k, d] = b.dataset.sp.split(":");
    const cur = Object.assign({ scientist: 0, tax: 0, entertainer: 0 }, city.specialists);
    cur[k] = Math.max(0, (cur[k] || 0) + Number(d));
    E.setSpecialists(st, city, cur);
    if (city.worked) E.setWorkedTiles(st, city, E.workedTiles(st, city).map(w => ({ x: w.x, y: w.y })));
    sfx("select"); afterChange(again);
  });
  $("panel-body").querySelectorAll("[data-build-now]").forEach(b => b.onclick = () => {
    const res = E.setProduction(st, city, b.dataset.buildNow);
    if (!res.ok) { notify(res.why); sfx("error"); return; }
    st.tutorial.built = true; sfx("select"); afterChange(again);
  });
  $("panel-body").querySelectorAll("[data-queue-add]").forEach(b => b.onclick = () => {
    const res = E.queueProduction(st, city, b.dataset.queueAdd);
    if (!res.ok) { notify(res.why); sfx("error"); return; }
    st.tutorial.built = true; sfx("select"); afterChange(again);
  });
  $("panel-body").querySelectorAll("[data-queue-drop]").forEach(b => b.onclick = () => {
    const i = Number(b.dataset.queueDrop);
    if (i === 0) { city.queue = (city.queueList || []).shift() || null; }
    else city.queueList.splice(i - 1, 1);
    afterChange(again);
  });
  const citBtn = $("panel-body").querySelector("[data-citizen-rush]");
  if (citBtn) citBtn.onclick = () => {
    const out = [], res = E.rushWithCitizens(st, city, out);
    if (!res.ok) { notify(res.why); sfx("error"); return; }
    sfx("rush"); out.forEach(e => notify(e.text)); afterChange(again);
  };
  $("panel-body").querySelectorAll("[data-legend]").forEach(b => b.onclick = () => {
    const out = [], res = E.useLegend(st, 0, b.dataset.legend, city.id, out);
    if (!res.ok) { notify(res.why); sfx("error"); return; }
    sfx("legend"); out.forEach(e => notify(e.text)); afterChange(again);
  });
  const rushBtn = $("panel-body").querySelector("[data-rush]");
  if (rushBtn) rushBtn.onclick = () => {
    const out = [], res = E.rushProduction(st, city, out);
    if (!res.ok) { notify(res.why); sfx("error"); return; }
    sfx("coin"); out.forEach(e => notify(e.text)); afterChange(again);
  };
  $("panel-body").querySelector("[data-locked]").onclick = () => { cityShowLocked = !cityShowLocked; again(); };
}

/* ---- bargaining table and espionage. Presets first, priced by the
   engine in the open, then a custom builder for people who mean it. ---- */
function emptyDraft() {
  const side = () => ({ gold: 0, gpt: 0, techs: [], resources: [], map: false, passage: false, peace: false, alliance: null });
  return { offer: side(), ask: side() };
}
function proposeAndReport(to, offer, ask, rerender) {
  const out = [], res = E.proposeTrade(st, 0, to, offer, ask, out);
  if (!res.ok) { notify(res.why); sfx("error"); return res; }
  if (res.accepted) { sfx("deal"); notify(E.CIVDEF[to].leader + " accepted. " + res.offerValue + " for " + res.askValue + ", engine priced."); }
  else { sfx("error"); notify(res.why + ". Your side was worth about " + res.offerValue + "."); }
  out.forEach(e => { if (e.kind === "war") notify(e.text); });
  afterChange(rerender);
  if (st.over) { closePanel(); endScreen(); }
  return res;
}
function openTrade(withId) { markGuide("trade");
  if (!st) return;
  const alive = [1, 2, 3].filter(i => st.civs[i].alive);
  if (withId != null && st.civs[withId].alive) { if (tradeWith !== withId) tradeDraft = null; tradeWith = withId; }
  if (!alive.includes(tradeWith)) tradeWith = alive[0];
  const to = tradeWith;
  if (to == null) { showPanel("trade", null, "TRADE", "", "<p>No rivals left to bargain with.</p>"); return; }
  tradeDraft = tradeDraft || emptyDraft();
  const me = st.civs[0], them = st.civs[to];
  const myRes = E.civResources(st, 0), theirRes = E.civResources(st, to);
  const offers = (st.tradeOffers || []).filter(o => o.to === 0);
  const deals = (st.deals || []).filter(d => d.from === 0 || d.to === 0);
  const war = st.wars[0][to];
  // Presets. Gold figures start at the engine value of the other side,
  // so the button is a real offer, not a lowball generator.
  const presets = [];
  them.techs.filter(t => !me.techs.includes(t)).slice(0, 4).forEach(t => {
    const v = E.tradeValue(st, to, 0, { techs: [t] });
    presets.push({ label: `Buy ${techById(t).name} for ${v} gold`, note: "their tech is worth about " + v,
      offer: { gold: v }, ask: { techs: [t] }, off: me.gold < v });
    const gpt = Math.min(12, Math.ceil(v / 6));
    if ((me.reputationUntil || 0) <= st.turn)
      presets.push({ label: `Buy ${techById(t).name} for ${gpt} gold a turn, 6 turns`, note: "income today, tech today",
        offer: { gpt }, ask: { techs: [t] } });
  });
  me.techs.filter(t => !them.techs.includes(t)).slice(0, 3).forEach(t => {
    const v = Math.min(them.gold, E.tradeValue(st, 0, to, { techs: [t] }));
    if (v > 0) presets.push({ label: `Sell ${techById(t).name} for ${v} gold`, note: "they hold " + them.gold + " gold",
      offer: { techs: [t] }, ask: { gold: v } });
  });
  theirRes.surplus.forEach(r2 => {
    const v = E.tradeValue(st, to, 0, { resources: [r2] });
    presets.push({ label: `Rent their surplus ${E.RESOURCES[r2].name} for ${v} gold, 6 turns`,
      note: E.RESOURCES[r2].note, offer: { gold: v }, ask: { resources: [r2] }, off: me.gold < v });
  });
  myRes.surplus.forEach(r2 => {
    const v = Math.min(them.gold, E.tradeValue(st, 0, to, { resources: [r2] }));
    if (v > 0) presets.push({ label: `Rent them your surplus ${E.RESOURCES[r2].name} for ${v} gold`,
      note: "6 turns", offer: { resources: [r2] }, ask: { gold: v } });
  });
  presets.push({ label: "Buy their map for 40 gold", note: "their cities and the land around them",
    offer: { gold: 40 }, ask: { map: true }, off: me.gold < 40 });
  if (!war && !E.hasPassage(st, 0, to))
    presets.push({ label: "Open borders, passage both ways", note: "6 turns, relations like it",
      offer: { passage: true, gold: 10 }, ask: { passage: true }, off: me.gold < 10 });
  if (war) presets.push({ label: "Peace, and 30 gold to seal it", note: "wars are expensive for both sides",
    offer: { peace: true, gold: Math.min(30, me.gold) }, ask: { peace: true } });
  [1, 2, 3].filter(i => i !== to && st.civs[i].alive).forEach(i =>
    presets.push({ label: `Alliance against ${E.CIVDEF[i].name}, plus 40 gold`,
      note: "if they accept, you both declare war on " + E.CIVDEF[i].name + " at once",
      offer: { alliance: i, gold: Math.min(40, me.gold) }, ask: { alliance: i } }));
  const sideHtml = (key, giver, receiver, label) => {
    const d = tradeDraft[key], g = st.civs[giver];
    const gRes = giver === 0 ? myRes : theirRes;
    const checks = (field, ids, nameOf) => ids.length
      ? `<div class="check-list">${ids.map(id => `<label><input type="checkbox" data-draft="${key}:${field}:${id}"
          ${d[field].includes(id) ? "checked" : ""}> ${esc(nameOf(id))}</label>`).join("")}</div>`
      : '<p class="small dim">none</p>';
    return `<div class="box"><h3>${label}</h3>
      <div class="numrow">Gold <input type="number" min="0" max="${g.gold}" data-num="${key}:gold" value="${d.gold}">
        <span class="dim">of ${g.gold}</span></div>
      <div class="numrow">Gold a turn <input type="number" min="0" max="12" data-num="${key}:gpt" value="${d.gpt}">
        <span class="dim">6 turns, cap 12</span></div>
      <b class="small">TECHS THE OTHER SIDE LACKS</b>
      ${checks("techs", g.techs.filter(t => !st.civs[receiver].techs.includes(t)), t => techById(t).name)}
      <b class="small">SURPLUS RESOURCES</b>
      ${checks("resources", gRes.surplus, r2 => E.RESOURCES[r2].name)}
      <div class="check-list">
        ${[["map", "Map"], ["passage", "Passage"], ["peace", "Peace"]].map(([f, l]) =>
          `<label><input type="checkbox" data-flag="${key}:${f}" ${d[f] ? "checked" : ""}> ${l}</label>`).join("")}
      </div>
      <div class="numrow">Alliance against
        <select data-ally="${key}"><option value="">nobody</option>
        ${[1, 2, 3].filter(i => i !== to && st.civs[i].alive).map(i =>
          `<option value="${i}" ${d.alliance === i ? "selected" : ""}>${E.CIVDEF[i].name}</option>`).join("")}</select></div>
      <p><b>Engine value: ${E.tradeValue(st, giver, receiver, d)}</b></p></div>`;
  };
  const draftCheck = E.validateTrade(st, 0, to, tradeDraft.offer, tradeDraft.ask);
  const odds = kind => kind === "investigate" ? 100
    : Math.round(((tradeSafe ? .82 : .62) + (me.techs.includes("quiet") ? .08 : 0)) * 100);
  showPanel("trade", to, "BARGAINING <span>TABLE</span>",
    `Everything is fungible and the engine prices both sides in the open. Leaders react in chat, they never set a number. Your treasury <b>${me.gold} gold</b>.` +
    ((me.reputationUntil || 0) > st.turn ? ` <span class="red">Reputation broken until turn ${me.reputationUntil}: lump sums only.</span>` : ""),
    `<div class="tabs">${alive.map(i => `<button data-with="${i}" class="${i === to ? "on" : ""}"
       style="border-bottom:6px solid ${E.CIVDEF[i].color}">${esc(E.CIVDEF[i].leader)} · ${E.CIVDEF[i].name}
       ${st.wars[0][i] ? '<span class="n">WAR</span>' : signed(st.relations[0][i])}</button>`).join("")}
       <button data-go-rel>War, peace, models</button></div>
    ${offers.length ? `<div class="box" style="border-color:var(--red)"><h3>OFFERS WAITING ON YOU</h3>
      ${offers.map(o => `<div class="preset"><span><b>${esc(E.CIVDEF[o.from].leader)}</b>, turn ${o.turn}.
        ${esc(dealText(o))} Their side about ${o.offerValue}, yours about ${o.askValue}.</span>
        <span><button class="go" data-accept="${o.id}">Accept</button>
        <button data-reject="${o.id}">Reject</button></span></div>`).join("")}</div>` : ""}
    <div class="grid2">
      <div class="box"><h3>${esc(E.CIVDEF[to].leader.toUpperCase())} · ${E.CIVDEF[to].name}</h3>
        <p>${war ? '<span class="red">At war with you.</span> ' : "Relations " + signed(st.relations[0][to]) + ". "}
        ${them.gold} gold, ${them.techs.length} techs, ${E.ERAS[E.civEra(st, to)]}, ${E.GOVERNMENTS[them.government].name}.
        Surplus: ${theirRes.surplus.map(id => E.RESOURCES[id].name).join(", ") || "none"}.
        ${(them.reputationUntil || 0) > st.turn ? '<span class="red">They broke a deal: lump sums only.</span>' : ""}</p>
        <h3>PRESET DEALS</h3>
        ${presets.map((p, i) => `<div class="preset"><span><b>${esc(p.label)}</b><br>
          <small class="dim">${esc(p.note)} · you give ${E.tradeValue(st, 0, to, p.offer)}, you get ${E.tradeValue(st, to, 0, p.ask)}</small></span>
          <button data-preset="${i}" ${p.off || busy ? "disabled" : ""}>Propose</button></div>`).join("") ||
          "<p>Nothing obvious to trade right now.</p>"}
      </div>
      <div>
        <div class="box"><h3>RUNNING DEALS</h3>${deals.length
          ? deals.map(d => `<div class="preset"><span>${esc(dealText(d))}</span>
              <button data-break="${d.id}">Tear it up</button></div>`).join("")
          : "<p>None running.</p>"}</div>
        <div class="box"><h3>ESPIONAGE AGAINST ${E.CIVDEF[to].name}</h3>
          <label class="small"><input type="checkbox" id="spy-safe" ${tradeSafe ? "checked" : ""}>
            Safe agents, double price, better odds</label>
          ${(me.spyCooldown[to] || 0) > st.turn ? `<p class="red">Your last agent there was caught. Wait until turn ${me.spyCooldown[to]}.</p>` : ""}
          ${Object.entries(E.MISSIONS).map(([k, d]) => {
            const cost = E.missionCost(st, 0, to, k) * (tradeSafe ? 2 : 1);
            return `<div class="preset"><span><b>${d.name}</b> · ${cost} gold · ${odds(k)}%<br>
              <small class="dim">${esc(d.desc)}</small></span>
              <button data-spy="${k}" ${me.gold < cost || busy || (me.spyCooldown[to] || 0) > st.turn ? "disabled" : ""}>Run it</button></div>`;
          }).join("")}
          ${lastIntel && lastIntel.target === to ? `<p class="small"><b>Latest intel, turn ${lastIntel.turn}:</b>
            ${esc(lastIntel.text)}</p>` : ""}
        </div>
      </div></div>
    <h3>CUSTOM DEAL</h3>
    <div class="deal-cols">${sideHtml("offer", 0, to, "YOU GIVE")}${sideHtml("ask", to, 0, "YOU GET")}</div>
    <div class="box"><p>${draftCheck.ok
      ? `You give about <b>${draftCheck.offerValue}</b>, you get about <b>${draftCheck.askValue}</b>. Personality, relations and war move their price from there.`
      : '<span class="red">' + esc(draftCheck.why) + ".</span> Tick something on both sides."}</p>
      <div class="actions"><button class="go" data-propose ${draftCheck.ok && !busy ? "" : "disabled"}>Propose this deal</button>
      <button data-draft-clear>Clear the table</button></div></div>`);
  const again = () => openTrade(to);
  $("panel-body").querySelectorAll("[data-with]").forEach(b => b.onclick = () => openTrade(Number(b.dataset.with)));
  $("panel-body").querySelector("[data-go-rel]").onclick = () => relationsModal();
  $("panel-body").querySelectorAll("[data-preset]").forEach(b => b.onclick = () => {
    const p = presets[Number(b.dataset.preset)];
    proposeAndReport(to, p.offer, p.ask, again);
  });
  $("panel-body").querySelectorAll("[data-accept],[data-reject]").forEach(b => b.onclick = () => {
    const out = [], res = E.respondTrade(st, Number(b.dataset.accept || b.dataset.reject), !!b.dataset.accept, out);
    if (!res.ok) { notify(res.why); sfx("error"); }
    else { sfx(b.dataset.accept ? "deal" : "select"); notify(b.dataset.accept ? "Deal closed." : "Offer rejected. They will remember."); }
    st.popups = (st.popups || []).filter(p => !(p.kind === "deal_offer" &&
      p.data.offerId === Number(b.dataset.accept || b.dataset.reject)));
    afterChange(again);
  });
  $("panel-body").querySelectorAll("[data-break]").forEach(b => b.onclick = () =>
    confirmModal("TEAR IT UP?", "Breaking a deal early costs your reputation for 20 turns. Rivals will demand lump sums.",
      "Break it", () => { E.cancelDeal(st, 0, Number(b.dataset.break), []); sfx("war"); afterChange(again); }));
  $("spy-safe").onchange = ev => { tradeSafe = ev.target.checked; again(); };
  $("panel-body").querySelectorAll("[data-spy]").forEach(b => b.onclick = () => {
    const out = [], res = E.espionage(st, 0, to, b.dataset.spy, { safe: tradeSafe, out });
    if (!res.ok) { notify(res.why); sfx("error"); return; }
    if (!res.success) { sfx("war"); notify("Caught. Relations took the hit and that door is shut for 5 turns."); }
    else {
      sfx("tech");
      if (res.intel) lastIntel = { target: to, turn: st.turn, text:
        res.intel.gold + " gold, " + E.GOVERNMENTS[res.intel.government].name + ", sliders science " +
        res.intel.sliders.sci + " luxury " + res.intel.sliders.lux + ". Cities: " +
        res.intel.cities.map(c => c.name + " pop " + c.pop + (c.queue ? " building " + itemName(c.queue) +
          " (" + c.prodBank + " banked)" : "")).join("; ") +
        (res.intel.units ? ". Army: " + res.intel.units.map(u => E.UNITS[u.type].name + " at " + u.x + "," + u.y).join(", ") : "") + "." };
      notify(res.tech ? "Stolen: " + techById(res.tech).name + "."
        : res.city ? "Sabotaged " + res.city + ", " + res.burned + " production burned."
        : "Intel in. It is on this screen and the map is clearer.");
    }
    afterChange(again);
  });
  $("panel-body").querySelectorAll("[data-draft]").forEach(el => el.onchange = () => {
    const [key, field, id] = el.dataset.draft.split(":");
    tradeDraft[key][field] = el.checked
      ? [...new Set(tradeDraft[key][field].concat(id))]
      : tradeDraft[key][field].filter(x => x !== id);
    again();
  });
  $("panel-body").querySelectorAll("[data-flag]").forEach(el => el.onchange = () => {
    const [key, f] = el.dataset.flag.split(":"); tradeDraft[key][f] = el.checked; again();
  });
  $("panel-body").querySelectorAll("[data-num]").forEach(el => el.onchange = () => {
    const [key, f] = el.dataset.num.split(":");
    tradeDraft[key][f] = Math.max(0, Math.floor(Number(el.value) || 0)); again();
  });
  $("panel-body").querySelectorAll("[data-ally]").forEach(el => el.onchange = () => {
    tradeDraft[el.dataset.ally].alliance = el.value === "" ? null : Number(el.value); again();
  });
  const prop = $("panel-body").querySelector("[data-propose]");
  if (prop) prop.onclick = () => {
    const res = proposeAndReport(to, tradeDraft.offer, tradeDraft.ask, again);
    if (res && res.accepted) { tradeDraft = null; again(); }
  };
  $("panel-body").querySelector("[data-draft-clear]").onclick = () => { tradeDraft = null; again(); };
}

/* ---- the Archive. Generated from engine defs at open time, so an
   entry can never drift from the rules. Cross links everywhere. ---- */
function archiveEntries() {
  const link = (cat, id, label) => `<button class="linkish" data-arch="${cat}:${id}">${esc(label)}</button>`;
  const techLink = id => id ? link("techs", id, techById(id).name) : "nothing";
  const cats = { techs: [], units: [], buildings: [], wonders: [], terrain: [],
    resources: [], governments: [], victories: [], controls: [] };
  E.TECHS.forEach(t => cats.techs.push({ id: t.id, name: t.name, sub: E.ERAS[t.era] + (t.optional ? " · optional" : ""),
    body: `<p>${esc(t.desc)}.</p>
      <p><b>${E.ERAS[t.era]}</b>${t.optional ? ", optional, never blocks the era gate" : ", required"}.
      Base cost ${t.cost} science${st ? ", " + E.techCost(st, 0, t.id) + " for you right now after length and rival discounts" : ""}.</p>
      <p>Needs: ${t.reqs.length ? t.reqs.map(techLink).join(", ") : "nothing, or the era gate"}.</p>
      <p>Leads to: ${E.TECHS.filter(x => x.reqs.includes(t.id)).map(x => techLink(x.id)).join(", ") || "no tech directly"}.</p>
      <p>Unlocks: ${techUnlocks(t.id).map(u => link(u.cat, u.id, u.name)).join(", ") || "a rule, not a thing. See above"}.</p>` }));
  Object.entries(E.UNITS).forEach(([id, d]) => cats.units.push({ id, name: d.name,
    sub: (d.domain === "water" ? "ship" : "land") + " · " + d.cost + " production",
    body: `<p>${esc(d.desc)}.</p><p>Strength ${d.str}, moves ${d.move}${d.sight ? ", sight " + d.sight : ""}${
      d.bombard ? ", bombard " + d.bombard + " at range " + d.range + " (never lethal)" : ""}${
      d.mounted ? ", mounted" : ""}${d.coastal ? ", coastal cities only" : ""}. Cost ${d.cost} production.</p>
      <p>Needs tech: ${techLink(d.tech)}.${d.res ? " Needs resource: " + link("resources", d.res, E.RESOURCES[d.res].name) + " in borders or by trade." : ""}
      ${E.UPGRADES[id] ? " Upgrades to " + link("units", E.UPGRADES[id], E.UNITS[E.UPGRADES[id]].name) + " for gold inside your borders." : ""}</p>
      <p>Experience: wins earn XP, veteran and elite add HP and strength. Barracks and harbors start units veteran.</p>` }));
  Object.entries(E.BUILDINGS).forEach(([id, d]) => {
    const cat = d.wonder || d.national || d.project ? "wonders" : "buildings";
    const owner = st && d.wonder ? E.wonderOwner(st, id) : null;
    cats[cat].push({ id, name: d.name,
      sub: (d.wonder ? "world wonder" : d.national ? "national project" : d.project ? "Array part" : "building") + " · " + d.cost,
      body: `<p>${esc(d.desc)}.</p><p>Cost ${d.cost} production, upkeep ${d.upkeep || 0} gold a turn${
        d.culture ? ", +" + d.culture + " culture" : ""}${d.happy ? ", +" + d.happy + " happy face" : ""}${
        d.coastal ? ", coastal only" : ""}.</p>
        <p>Needs tech: ${techLink(d.tech)}.${d.expires ? " Effect ends when the owner learns " + techLink(d.expires) + "; culture and score stay." : ""}${d.project && st ? " This game: " + E.itemCost(st, id) + " production, scaled to game length." : ""}</p>
        ${d.wonder ? `<p>One in the world. Cannot be rush bought. Losing the race salvages half the banked production as gold.${
          owner ? " <b>Built by " + E.CIVDEF[owner.civ].name + " in " + esc(owner.city.name) + ".</b>" : " Unbuilt in this game."}</p>` : ""}
        ${d.project ? `<p>All three parts in different cities wins the science victory. See ${link("victories", "science", "victories")}.</p>` : ""}` });
  });
  Object.entries(E.TERRAIN).forEach(([id, d]) => cats.terrain.push({ id, name: d.name,
    sub: id === "water" ? "ships only" : d.f + " food " + d.p + " prod " + d.g + " commerce",
    body: id === "water"
      ? `<p>Ships only. Coast tiles next to land pay 1 food and 2 commerce when worked, a harbor adds food. Deep water pays nothing.</p>`
      : `<p>${d.f} food, ${d.p} production, ${d.g} commerce before rivers, roads, resources and worker jobs.
         Move cost ${d.cost}${d.def > 1 ? ", defense x" + d.def : ""}.</p>
         <p>Rivers add commerce, lift the growth cap and defend at +25 percent. Roads halve movement and add commerce.
         Farms and mines cannot share a tile.</p>` }));
  Object.entries(E.RESOURCES).forEach(([id, d]) => cats.resources.push({ id, name: d.name, sub: d.kind,
    body: `<p>${esc(d.note)}.</p><p>Worked tile bonus: +${d.f} food, +${d.p} production, +${d.g} commerce.
      Access counts inside your culture borders or through a running deal. Copies past the first are surplus and tradeable.</p>
      ${Object.entries(E.UNITS).filter(([, u]) => u.res === id).map(([uid, u]) =>
        `<p>Gates ${link("units", uid, u.name)}.</p>`).join("")}
      ${d.kind === "luxury" ? "<p>One happy face per distinct luxury. A market makes the table 1, 2, 4, 6.</p>" : ""}` }));
  Object.entries(E.GOVERNMENTS).forEach(([id, d]) => cats.governments.push({ id, name: d.name,
    sub: d.tech ? "needs " + techById(d.tech).name : "where everyone starts",
    body: `<p>${esc(d.desc)}.</p><p>Corruption x${d.corruption}${d.flat != null ? ", flat " + Math.round(d.flat * 100) + " percent everywhere" : ""}.
      ${d.support} bonus free unit support, ${d.police} garrison police, ${d.weariness ? "war weariness builds" : "no war weariness"}${
      d.commerce ? ", +" + d.commerce + " commerce a city" : ""}${d.supportCost ? ", army support costs double" : ""}${
      d.fastWorkers ? ", workers finish jobs at double speed" : ""}.</p>
      <p>Needs tech: ${techLink(d.tech)}. Switching costs one turn of anarchy, no taxes or research.</p>` }));
  [["conquest", "Conquest", "Be the last empire standing. A civ falls only when its last city falls."],
   ["domination", "Domination", "Hold 52 percent of the land and 55 percent of the people at once. Culture borders count, so songs take ground too."],
   ["culture", "Culture", "Reach the culture goal for your game length and hold 1.6 times the next rival in quick games, 1.8 otherwise. The double rule stops passive runaways."],
   ["science", "The Relay Array", "Signal Towers, then the Core, Mast and Voice in three different cities. Parts cannot be rush bought."],
   ["diplomacy", "Council Vote", "Signal Towers or the Signal Spire lets you call a vote. Rivals vote from relations, wars and running deals. Majority wins on the spot, ten turns between votes."],
   ["score", "Score", "When the age ends: population, cities, buildings and wonders, culture, techs, army, a little gold, and good relations. Diplomacy is in the number on purpose."]]
   .forEach(([id, name, text]) => cats.victories.push({ id, name, sub: "ending",
     body: `<p>${text}</p><p>The Victory advisor (V) shows every empire against every ending, live.</p>` }));
  [["keys", "Keys", "T tech tree. A advisors. Y city. B bargaining table. G graphs. I Archive. V victory tracker. N next idle unit. F fortify. S skip unit. C centre capital. H help. Enter or Space ends the turn. Esc closes a screen, then deselects. Keys pause while you type in chat."],
   ["turn", "The Turn", "Your economy runs, automated workers work, then each rival speaks in world chat first and only then do their orders land. Popups queue the beats that matter. Settings can turn them down to a feed."],
   ["sliders", "Sliders And Corruption", "One commerce stream per city. Corruption and waste take their cut first, from distance to the capital and city rank, then science, luxury and tax split the rest in 10 percent steps. Buildings multiply their stream. Upkeep and army support come out of gold. Negative treasury disbands a unit."],
   ["mood", "Happiness And Loyalty", "Unhappy past your happy faces is disorder at half output. Luxuries, shrines, temples, theatres, garrisons, entertainers and the luxury slider push back. Loyalty is visible on every city: rival culture, foreign citizens and disorder pull it down, garrisons and culture hold it. At zero the city flips."],
   ["workers", "Workers", "Roads in a turn, farms and mines in two, hills slower. Roads halve movement and add commerce, and a city road linked to the capital gains commerce and loses less to corruption. Deep Forges adds rail on roads: quarter movement, never free. Farm or mine, never both. Automate a worker and it links cities first, then improves your borders."],
   ["legends", "Legends And Citizen Rush", "Battles, culture and wonders fill a meter. At each threshold a Legend can be spent once in a city screen on work, insight, songs or patronage. Cities can also rush with citizens instead of gold: 20 production a citizen, one unhappy face each for 10 turns, never wonders or Array parts."],
   ["deals", "Deals And Reputation", "Gold, gold per turn, techs, surplus resources, maps, passage, peace, alliances. Six turns for ongoing parts. The engine prices everything. Break a deal early and rivals demand lump sums for 20 turns."],
   ["espionage", "Espionage", "Investigate always works. Steal a tech, sabotage production, steal maps and plans at printed odds, safe agents at double price. Caught means a relations hit and five turns locked out of that empire."],
   ["models", "Local Models", "Ollama is optional. A model gets the real board and the chat, answers in plain text first, streamed, then at most two tiny segregated decision calls for categories that are due. No canned lines: silence and a SYSTEM note if it fails. Two chat timeouts benches it until you retry it in Relations, where the last prompt and timings live."],
   ["notes", "Advisor Notes And Hints", "After the first game guide, one note at a time waits for the moment a system matters: an unlinked city, disorder, a camp, a Legend, rail, the last ten turns. Each shows once, Show me opens the screen that fixes it, and No more notes ends them."],
   ["sound", "Music And Sound", "The score is generated in code and changes with the era: open fifths in the Founding Age, a filtered pulse in the Forge Age, relay arpeggios in the Signal Age, and a lower minor pulse while you are at war. M toggles it, Settings holds both volumes."],
   ["combat", "Combat", "The panel previews damage before you commit. Terrain, rivers, fortifying, walls and garrisons defend. Bombardment at range can never kill. Mounted units get a zone of control shot. Attacking at peace declares war, and the chat will hear about it."]]
   .forEach(([id, name, text]) => cats.controls.push({ id, name, sub: "how it works", body: `<p>${text}</p>` }));
  cats.controls.push({ id: "hollow", name: "The Hollow: camps and raiders", sub: "how it works",
    body: `<p>Camps sit away from every start and send a raider on a slow clock, faster on Emperor, slower on Settler. Raiders hunt Settlers and Workers, then cities, and pillage instead of capturing: gold, a citizen and half the banked production. Attack a camp from beside it. Clearing one pays 35 gold plus 15 an era. Setup can turn the Hollow off.</p>` },
   { id: "ruins", name: "Old Relay ruins", sub: "how it works",
    body: `<p>Walk any unit in. One fixed reward each: gold, a carved map, an early tech or science, or a unit that joins you. Rivals race for them too.</p>` },
   { id: "playback", name: "Rival turn playback", sub: "how it works",
    body: `<p>Explored rival and raider moves and combat show one at a time, nearest to you first. Rival turn speed sets the pace, Skip waiting cuts it, Settings can turn it off. U undoes up to 10 actions, M toggles the generated music.</p>` });
  return cats;
}
function openArchive(cat, id) {
  if (cat) archiveCat = cat;
  if (id) archiveId = id;
  const cats = archiveEntries();
  if (!cats[archiveCat]) archiveCat = "techs";
  const q = archiveQuery.trim().toLowerCase();
  // Search runs across every category, the tabs just browse.
  const pool = q
    ? Object.entries(cats).flatMap(([c, list]) => list.map(e => Object.assign({ cat: c }, e)))
        .filter(e => (e.name + " " + e.sub + " " + e.body.replace(/<[^>]+>/g, " ")).toLowerCase().includes(q))
    : cats[archiveCat].map(e => Object.assign({ cat: archiveCat }, e));
  let entry = pool.find(e => e.id === archiveId && e.cat === archiveCat) || pool[0] || null;
  if (entry) { archiveId = entry.id; archiveCat = entry.cat; }
  showPanel("archive", archiveCat, "THE <span>ARCHIVE</span>",
    "Every rule one click from its number, generated from the engine data so it cannot lie.",
    `<div class="tabs">${Object.keys(cats).map(c =>
      `<button data-cat="${c}" class="${c === archiveCat && !q ? "on" : ""}">${c} <span class="n">${cats[c].length}</span></button>`).join("")}</div>
     <div class="archive-grid"><div>
       <input id="archive-search" placeholder="Search everything: iron, disorder, wonder..." value="${esc(archiveQuery)}">
       <div class="archive-list">${pool.map(e =>
         `<button data-entry="${e.cat}:${e.id}" class="${entry && e.id === entry.id && e.cat === entry.cat ? "on" : ""}">
          ${esc(e.name)}<small>${esc(e.sub)}${q ? " · " + e.cat : ""}</small></button>`).join("") ||
         '<p style="padding:10px">Nothing matches.</p>'}</div></div>
     <div class="box">${entry
       ? `<div class="kicker">${entry.cat.toUpperCase()} · ${esc(entry.sub.toUpperCase())}</div>
          <h2 style="font-size:34px;margin:6px 0 10px">${esc(entry.name)}</h2>${entry.body}`
       : "<p>Pick an entry.</p>"}</div></div>`);
  $("panel-body").querySelectorAll("[data-cat]").forEach(b => b.onclick = () => {
    archiveQuery = ""; archiveId = null; openArchive(b.dataset.cat); });
  $("panel-body").querySelectorAll("[data-entry]").forEach(b => b.onclick = () => {
    const [c, i] = b.dataset.entry.split(":"); archiveCat = c; archiveId = i; openArchive(c, i); });
  const search = $("archive-search");
  search.oninput = () => {
    archiveQuery = search.value;
    const at = search.selectionStart;
    openArchive();
    const again = $("archive-search"); again.focus(); again.setSelectionRange(at, at);
  };
  bindArchiveLinks();
}

/* ---- graphs. History the engine snapshots every turn, drawn as SVG
   lines in civ colors, plus the demographics story under it. ---- */
function openGraphs(metric) {
  if (!st) return;
  if (metric) graphMetric = metric;
  const METRICS = [["score", "Score"], ["power", "Power"], ["culture", "Culture"],
    ["gold", "Gold"], ["sci", "Science a turn"], ["pop", "Population"], ["cities", "Cities"], ["techs", "Techs"]];
  const hist = st.history || [];
  const W = 980, H = 380, L = 56, R = 130, T = 18, B = 36;
  const maxTurn = Math.max(...hist.map(h => h.turn), 2);
  const maxV = Math.max(1, ...hist.flatMap(h => h.civs.map(c => c[graphMetric] || 0)));
  const x = t => L + (W - L - R) * (t - 1) / Math.max(1, maxTurn - 1);
  const y = v => T + (H - T - B) * (1 - v / maxV);
  let svg = "";
  for (let i = 0; i <= 4; i++) {
    const v = maxV * i / 4;
    svg += `<line x1="${L}" y1="${y(v)}" x2="${W - R}" y2="${y(v)}" stroke="#c9c0a8" stroke-width="1.5"/>
      <text x="${L - 8}" y="${y(v) + 4}" text-anchor="end" font-size="12" font-weight="700">${Math.round(v)}</text>`;
  }
  [1, Math.round(maxTurn / 2), maxTurn].forEach(t =>
    svg += `<text x="${x(t)}" y="${H - 10}" text-anchor="middle" font-size="12" font-weight="700">T${t}</text>`);
  [0, 1, 2, 3].forEach(id => {
    const pts = hist.map(h => [x(h.turn), y(h.civs[id][graphMetric] || 0)]);
    if (!pts.length) return;
    const last = hist[hist.length - 1].civs[id][graphMetric] || 0;
    svg += `<polyline points="${pts.map(p => p[0].toFixed(1) + "," + p[1].toFixed(1)).join(" ")}"
        fill="none" stroke="${E.CIVDEF[id].color}" stroke-width="${id === 0 ? 4.5 : 3}" stroke-linejoin="round"/>
      <circle cx="${pts[pts.length - 1][0]}" cy="${pts[pts.length - 1][1]}" r="5" fill="${E.CIVDEF[id].color}" stroke="#16130e" stroke-width="2"/>
      <text x="${pts[pts.length - 1][0] + 12}" y="${pts[pts.length - 1][1] + 5}" font-size="14" font-weight="900"
        fill="${CIV_INK[id]}">${E.CIVDEF[id].name} ${last}</text>`;
  });
  const d = E.demographics(st);
  showPanel("graphs", graphMetric, "HISTORY <span>GRAPHS</span>",
    "Snapshotted every turn by the engine. Who is actually winning, and since when.",
    `<div class="tabs">${METRICS.map(([k, label]) =>
      `<button data-metric="${k}" class="${k === graphMetric ? "on" : ""}">${label}</button>`).join("")}</div>
     <div class="box" style="overflow-x:auto">${hist.length > 1
       ? `<svg width="${W}" height="${H}" role="img" aria-label="${graphMetric} over time">${svg}</svg>`
       : "<p>One turn of history so far. End a few turns and the lines start telling on people.</p>"}</div>
     <div class="grid2">
       <div class="box"><h3>RIGHT NOW</h3>
         <table class="data"><tr><th></th><th>Score</th><th>Power</th><th>Culture</th><th>Approval</th><th>Literacy</th></tr>
         ${d.rows.map(x2 => `<tr><td><b style="color:${CIV_INK[x2.id]}">${x2.name}</b></td>
           <td>${x2.score} (${x2.ranks.score})</td><td>${x2.power} (${x2.ranks.power})</td>
           <td>${x2.culture} (${x2.ranks.culture})</td><td>${x2.approval}%</td><td>${x2.literacy}%</td></tr>`).join("")}
         </table>
         <div class="actions"><button data-go-demo>Full demographics</button>
         <button data-go-victory>Victory tracker</button></div></div>
       <div class="box"><h3>TOP CITIES</h3>
         ${d.topCities.map((c, i) => `<div class="preset"><span><b>${i + 1}. ${esc(c.name)}</b>
           <span style="color:${CIV_INK[c.civ]};font-weight:900">${E.CIVDEF[c.civ].name}</span></span>
           <span>pop ${c.pop} · culture ${c.culture} · ${c.buildings} buildings</span></div>`).join("")}
         <p class="small dim">Wars ${st.stats.wars} · captures ${st.stats.captures} · trades ${st.stats.trades} ·
         wonders ${st.stats.wonders} · worker jobs ${st.stats.jobs} · spy missions ${st.stats.missions}.</p></div>
     </div>`);
  $("panel-body").querySelectorAll("[data-metric]").forEach(b => b.onclick = () => openGraphs(b.dataset.metric));
  $("panel-body").querySelector("[data-go-demo]").onclick = () => openAdvisors("demographics");
  $("panel-body").querySelector("[data-go-victory]").onclick = () => openAdvisors("victory");
}

/* ---- popups. The engine queues every beat in st.popups. Important
   ones stop you over the map with the choice attached, minor ones go
   to the notification feed. Settings: important, full, or feed only.
   The queue lives in the save, so a refresh loses nothing. ---- */
function popupImportant(p) {
  const d = p.data || {};
  if (settings.popups === "feed") return false;
  if (settings.popups === "full") return true;
  switch (p.kind) {
    case "tech": case "deal_offer": case "disorder": case "council":
    case "bankruptcy": case "loyalty": case "wonder_lost":
    case "pillage": case "camp": case "legend":
      return true;
    // Rival on rival history goes to the feed. A modal is for beats
    // that are yours or need a choice, or the late game is all modals.
    case "capture": case "flip": return d.civ === 0 || d.from === 0 || d.from == null;
    case "wonder_expired": return d.civ === 0;
    case "ruin": return false;   // the move itself already announced it
    case "era": return d.civ === 0;
    case "war": return d.from === 0 || d.to === 0;
    case "wonder": return true;      // a wonder falling is history, whoever built it
    default: return false;           // growth, production, races, government: feed
  }
}
const POPUP_KICKER = { tech: "DISCOVERY", era: "A NEW ERA", deal_offer: "A DEAL ON THE TABLE",
  disorder: "DISORDER", war: "WAR", capture: "A CITY FALLS", wonder: "WONDER",
  wonder_race: "WONDER RACE", wonder_lost: "RACE LOST", council: "THE COUNCIL",
  bankruptcy: "TREASURY", loyalty: "LOYALTY", flip: "A CITY FLIPS", growth: "GROWTH",
  production: "PRODUCTION", government: "GOVERNMENT", ruin: "OLD RELAY RUIN",
  camp: "CAMP CLEARED", pillage: "PILLAGED", legend: "A LEGEND", wonder_expired: "A WONDER GOES QUIET" };
function processPopups() {
  if (!st || busy || panelOpen || st.over) return;
  // Prune stale beats from saves that predate this screen, and offers
  // that no longer exist. Fresh popups are this turn or the last.
  // One modal per city per problem: loyalty re-fires every turn under
  // 30, so keep the latest and drop its twins.
  const seenBeat = new Set();
  st.popups = (st.popups || []).slice().reverse().filter(p => {
    const k = p.kind + "|" + ((p.data || {}).city || "");
    if ((p.data || {}).city && seenBeat.has(k)) return false;
    seenBeat.add(k); return true; }).reverse();
  st.popups = st.popups.filter(p => p.turn >= st.turn - 1 &&
    (p.kind !== "deal_offer" || (st.tradeOffers || []).some(o => o.id === p.data.offerId)));
  while (st.popups.length && !popupImportant(st.popups[0])) notify(st.popups.shift().text);
  const box = $("popup");
  if (!st.popups.length) { box.classList.add("hidden"); return; }
  const p = st.popups[0], d = p.data || {};
  if (!box.classList.contains("hidden") && box._shown === p) return;
  box._shown = p;
  const city = d.city ? st.cities.find(c => c.name === d.city) : null;
  const actions = [];
  if (p.kind === "tech") {
    const open = E.availableTechs(st, 0);
    if (!st.civs[0].research) open.slice(0, 3).forEach(t =>
      actions.push([`Research ${t.name}`, () => { E.queueTechPath(st, 0, t.id); st.tutorial.researched = true; }]));
    actions.push(["Open the tech tree", () => openTree(d.era != null ? d.era : E.civEra(st, 0)), "screen"]);
  } else if (p.kind === "era") actions.push(["See the new tree", () => openTree(d.era), "screen"]);
  else if (p.kind === "deal_offer") {
    actions.push(["Accept the deal", () => { const r = E.respondTrade(st, d.offerId, true, []);
      notify(r.ok ? "Deal closed." : r.why); }]);
    actions.push(["Reject it", () => { E.respondTrade(st, d.offerId, false, []); }]);
    actions.push(["Open the table", () => openTrade(d.from), "screen"]);
  } else if (["disorder", "loyalty", "growth", "production"].includes(p.kind) && city && city.civ === 0)
    actions.push(["Run " + city.name, () => openCity(city.id), "screen"]);
  else if (p.kind === "bankruptcy") actions.push(["Fix the sliders", () => openAdvisors("domestic"), "screen"]);
  else if (["wonder", "wonder_race", "wonder_lost"].includes(p.kind)) {
    actions.push(["Culture advisor", () => openAdvisors("culture"), "screen"]);
    if (d.wonder) actions.push(["Archive entry", () => openArchive("wonders", d.wonder), "screen"]);
  } else if (p.kind === "war" || p.kind === "capture" || p.kind === "flip") {
    if (city) actions.push(["Show " + city.name, () => { centreOn(city.x, city.y); flash(city.x, city.y, "", "#c62f1d"); }]);
    actions.push(["Military advisor", () => openAdvisors("military"), "screen"]);
  } else if (["ruin", "camp", "pillage"].includes(p.kind) && d.x != null)
    actions.push(["Show the spot", () => { centreOn(d.x, d.y); flash(d.x, d.y, "", "#d99a00"); }]);
  else if (p.kind === "legend") actions.push(["Open a city screen", () => openCity(), "screen"]);
  else if (p.kind === "wonder_expired") actions.push(["Culture advisor", () => openAdvisors("culture"), "screen"]);
  else if (p.kind === "council") actions.push(["Victory tracker", () => openAdvisors("victory"), "screen"]);
  else if (p.kind === "government") actions.push(["Domestic advisor", () => openAdvisors("domestic"), "screen"]);
  const rest = st.popups.length - 1;
  box.innerHTML = `<div class="kicker">${POPUP_KICKER[p.kind] || "THE AGE"} · TURN ${p.turn}${
      rest ? " · " + rest + " MORE" : ""}</div>
    <h3>${esc(p.text)}</h3>
    ${p.kind === "tech" && d.tech ? `<p>${techUnlocks(d.tech).map(u =>
      `<span class="chip ${u.cls}">${u.mark} ${esc(u.name)}</span>`).join("")}</p>` : ""}
    <div class="actions">${actions.map(([label], i) =>
      `<button data-pop="${i}" class="${i === 0 ? "go" : ""}">${esc(label)}</button>`).join("")}
      <button data-pop="ok">${actions.length ? "Later" : "Carry on"}</button></div>`;
  box.classList.remove("hidden");
  sfx(p.kind === "war" || p.kind === "disorder" || p.kind === "pillage" ? "war"
    : p.kind === "wonder" ? "wonder" : p.kind === "legend" ? "legend"
    : p.kind === "deal_offer" ? "deal" : p.kind === "capture" || p.kind === "flip" ? "capture"
    : p.kind === "tech" || p.kind === "era" ? "tech" : "chat");
  box.querySelectorAll("[data-pop]").forEach(b => b.onclick = () => {
    st.popups.shift();
    box.classList.add("hidden");
    const a = b.dataset.pop === "ok" ? null : actions[Number(b.dataset.pop)];
    autosave(); renderTop(); markNav();
    if (a) a[1]();
    // Screen choices park the rest of the queue until you come back.
    if (!a || a[2] !== "screen") { renderAll(); processPopups(); }
  });
}
