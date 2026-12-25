/** Explore page: virtual experiments on the current setup. */
import { SPREAD } from "../data/evidence.js";
import { INPUTS } from "../data/fields.js";
import { HEALTH, healthPreset } from "../data/scenarios.js";
import { cuffTest, LABS, pause, pumpCurve, sensitivity, uncertainty } from "../engine/experiments.js";
import { simulateChain } from "../engine/lymphatic.js";
import { COLOR, lineChart, numbersTable } from "./charts.js";
import { byId, escapeHtml, plain, optionList } from "./dom.js";
import { scenarioName } from "./flow.js";
import { cite } from "./sources.js";
import { state } from "./state.js";

export const TOOLS = {
  sweep: { name: "Sweep one input", ask: "How does flow change as one thing changes?" },
  matters: { name: "What matters most", ask: "Which inputs change the answer most?" },
  people: { name: "Person to person", ask: "How much would this vary between people?" },
  curve: { name: "Pump curve", ask: "How much load can this vessel pump against?" },
  cuff: { name: "Cuff test", ask: "What would a clinic measure?" },
};
const SWEEPS = ["height", "garment", "strength", "age", "warmth", "pin", "leak", "dl", "motion", "rate", "outletR", "count", "lymphOut", "pout", "terminal", "opening", "dv", "stiff", "supplyColumn"];

/** Inputs that can change this result. */
function active(p) {
  const joined = p.mode !== "lymph";
  const off = joined ? ["lymphOut", "outletR", "column"] : ["pout", "terminal", "opening", "dv", "venousDrop"];
  if (p.device) off.push("opening");
  return (k) => !off.includes(k);
}
const usable = (p) => p.mode !== "vein" && p.engine !== "classic";
let token = 0;

export function renderExplore() {
  const p = state.params, tool = TOOLS[state.tool];
  token++;
  byId("explore").innerHTML = `<div class="segment toolRow" role="group" aria-label="Experiment">${Object.entries(TOOLS).map(([k, t]) => `<button data-tool="${k}" class="${k === state.tool ? "active" : ""}" aria-pressed="${k === state.tool}">${t.name}</button>`).join("")}</div>
<article class="padded"><h1>${tool.ask}</h1><p>Using your current setup: ${escapeHtml(scenarioName(p))}.</p><div id="toolControls"></div><div id="toolOut" aria-live="polite"></div></article>`;
  for (const b of byId("explore").querySelectorAll("[data-tool]"))
    b.onclick = () => {
      state.tool = b.dataset.tool;
      renderExplore();
    };
  if (!usable(p)) {
    byId("toolOut").innerHTML = "<p>These experiments need a lymph vessel on the physiology model. Choose Lymph vessel or a join above, and check the pump model under All inputs.</p>";
    return;
  }
  RUN[state.tool](p, token);
}
const progress = (name) => (f) => {
  const bar = byId("bar");
  if (bar) bar.value = f;
  else byId("toolOut").innerHTML = `<label class="progress">${name}<progress id="bar" max="1" value="${f}"></progress></label>`;
};
const stale = (id) => () => id !== token || state.page !== "explore";

const RUN = {
  async sweep(p, id) {
    const keys = SWEEPS.filter(active(p));
    if (!keys.includes(state.sweepKey)) state.sweepKey = "height";
    byId("toolControls").innerHTML = `<label class="inline">Input to change <select id="sweepKey">${optionList(Object.fromEntries(keys.map((k) => [k, INPUTS[k][0]])), state.sweepKey)}</select></label>`;
    byId("sweepKey").onchange = (e) => {
      state.sweepKey = e.target.value;
      renderExplore();
    };
    const key = state.sweepKey, [name, min, max, , unit] = INPUTS[key];
    const from = key === "height" ? 0 : min, to = Math.min(max, { outletR: 200, lymphOut: 50, pout: 30, leak: 30, height: 120, stiff: 5 }[key] ?? max);
    const n = key === "count" ? to - from : 20, points = [], back = [], tick = progress("Running " + (n + 1) + " vessels");
    for (let i = 0; i <= n; i++) {
      if (stale(id)()) return;
      const x = key === "count" ? from + i : +(from + ((to - from) * i) / n).toPrecision(6);
      const r = simulateChain({ ...p, [key]: x }, { seconds: 1, frames: false });
      if (!r.fail && !r.invalid) {
        points.push([x, r.mean]);
        back.push([x, r.back]);
      }
      tick(i / n);
      await pause();
    }
    if (stale(id)()) return;
    byId("toolOut").innerHTML = '<div id="sweepChart"></div>' + (key === "height" ? "<p>Only height changes here. A real posture also changes muscle activity and contact pressure.</p>" : "");
    lineChart("sweepChart", {
      label: `Flow against ${name}`,
      series: [{ name: "Net flow", color: COLOR.lymph, points }, { name: "Backward flow", color: COLOR.back, points: back, dash: true }],
      x: { label: `${name} (${unit})`, unit }, y: { label: "Flow, µL/min", unit: "µL/min" }, marks: p[key] >= from && p[key] <= to ? [{ x: p[key], label: "Now" }] : [],
    });
  },

  async matters(p, id) {
    const keys = ["height", "strength", "rate", "pin", "pout", "lymphOut", "outletR", "dl", "dv", "stiff", "feed", "opening", "supplyColumn", "column", "veinColumn", "motion", "motionRate", "count", "length", "twitch", "rateGain", "shearGain", "lymphMu", "tissue", "leak", "terminal", "breath", "garment"].filter((k) => active(p)(k) && p[k] !== 0);
    const out = await sensitivity(p, keys, { limits: INPUTS, onProgress: progress("Changing each input by 20%"), stop: stale(id) });
    if (!out || stale(id)()) return;
    const top = out.rows.slice(0, 12), lim = Math.max(...top.flatMap((r) => [Math.abs(r.low.flow - out.base), Math.abs(r.high.flow - out.base)]), 1e-6);
    const bar = (v, tone) => `<i style="left:${v < 0 ? 50 - (50 * -v) / lim : 50}%;width:${Math.max(0.4, (50 * Math.abs(v)) / lim)}%;background:${tone}"></i>`;
    byId("toolOut").innerHTML = `<p>Each input was moved 20% down and 20% up while the rest stayed fixed. Flow now is ${plain(out.base, 1)} µL/min.</p>
<div class="legend"><span><i style="color:${COLOR.vein}"></i>Input 20% lower</span><span><i style="color:${COLOR.lymph}"></i>Input 20% higher</span></div>
<div class="tornado">${top.map((r) => `<div><span>${INPUTS[r.key][0]}</span><div class="barTrack two"><u style="left:50%"></u><div>${bar(r.low.flow - out.base, COLOR.vein)}</div><div>${bar(r.high.flow - out.base, COLOR.lymph)}</div></div><b>±${plain(r.span, 1)}</b></div>`).join("")}</div>
<p>Bars to the right mean more flow. The longest bars are the values most worth measuring well.</p>
${numbersTable(["Input", "Value now", "Flow at −20%", "Flow at +20%"], out.rows.map((r) => [INPUTS[r.key][0], p[r.key], r.low.flow, r.high.flow]))}`;
  },

  async people(p, id) {
    const spread = Object.fromEntries(Object.entries(SPREAD).filter(([k]) => active(p)(k)).map(([k, [v]]) => [k, v]));
    const out = await uncertainty(p, spread, { samples: 80, limits: INPUTS, onProgress: progress("Simulating 80 people"), stop: stale(id) });
    if (!out || stale(id)()) return;
    const bins = 14, lo = out.flows[0], width = (out.flows.at(-1) - lo) / bins || 1, counts = Array(bins).fill(0);
    for (const f of out.flows) counts[Math.min(bins - 1, Math.floor((f - lo) / width))]++;
    const most = Math.max(...counts);
    byId("toolOut").innerHTML = `<p class="big">Nine in ten simulated people fall between <b>${plain(out.low, 1)}</b> and <b>${plain(out.high, 1)}</b> µL/min. The middle person has ${plain(out.median, 1)}. Flow runs forward in ${plain(100 * out.forward, 0)}% of them.</p>
<div class="histogram" role="img" aria-label="Spread of simulated net flow">${counts.map((c, i) => `<div tabindex="0" title="${plain(lo + i * width, 1)} to ${plain(lo + (i + 1) * width, 1)} µL/min: ${c} people"><i style="height:${(100 * c) / most}%;background:${lo + (i + 0.5) * width < 0 ? COLOR.back : COLOR.lymph}"></i></div>`).join("")}</div>
<div class="histAxis"><span>${plain(lo, 1)}</span><span>Net flow, µL/min (simulated people)</span><span>${plain(out.flows.at(-1), 1)}</span></div>
${out.failed ? `<p class="warn">${out.failed} runs did not solve and were left out.</p>` : ""}
<p>This spread comes from the assumed variation below. It is no substitute for measuring patients.</p>
${numbersTable(["Input", "Spread (SD / mean)", "Where it comes from"], Object.keys(spread).map((k) => [INPUTS[k][0], SPREAD[k][0] * 100 + "%", SPREAD[k][1]]))}`;
  },

  async curve(p, id) {
    progress("Loading the outlet")(0.2);
    await pause();
    const now = pumpCurve(p), healthy = p.health === "healthy" ? null : pumpCurve({ ...p, ...healthPreset(p.site, "healthy") });
    if (stale(id)()) return;
    const pts = (c) => c.rows.map((r) => [r.load, r.flow]);
    byId("toolOut").innerHTML = `<p class="big">${now.stall == null ? "This vessel keeps some flow across the whole range tested." : now.stall <= 0 ? "This vessel cannot move lymph even before load is added." : `Flow stops once about <b>${plain(now.stall, 0)} mmHg</b> is added at the outlet.`}</p><div id="curveChart"></div>
<p>The outlet pressure is raised in steps while everything else stays put. A strong vessel gives a long, slowly falling line. The lymph vessel is tested on its own, without a join.</p>`;
    lineChart("curveChart", {
      label: "Flow against added outlet pressure",
      series: [{ name: healthy ? HEALTH[p.health].label : "This vessel", color: healthy ? COLOR.back : COLOR.lymph, points: pts(now) }, ...(healthy ? [{ name: "Healthy", color: COLOR.lymph, points: pts(healthy), dash: true }] : [])],
      x: { label: "Pressure added at the outlet (mmHg)", unit: "mmHg" }, y: { label: "Net flow, µL/min", unit: "µL/min" },
    });
  },

  async cuff(p, id) {
    progress("Inflating the cuff")(0.2);
    await pause();
    const test = cuffTest(p, LABS.aarhus, { trace: true });
    if (stale(id)()) return;
    const typical = p.site === "Arm" ? ["39 ± 14 and 59 ± 12 mmHg in healthy arms, from two methods", ["modi", "kelly"]] : ["about 57 ± 9 mmHg in healthy young legs read this way, and 25 ± 17 in older legs where dye had to fill the vessel first", ["groenlund", "unno10"]];
    byId("toolOut").innerHTML = `<p class="big">${test.stalled ? "No lymph gets past even with the cuff empty, so the reading is <b>0 mmHg</b>." : `Lymph still gets past at <b>${test.pressure} mmHg</b>. That is the pumping pressure.`}</p><div id="cuffChart"></div>
<p>Published readings are ${typical[0]} (${cite(typical[1])}). The cuff starts at 70 mmHg and drops 5 mmHg every 5 minutes. The reading is the pressure at which the first packet of lymph crosses (${cite(["telinius14"])}). A packet is one contraction's worth, ${plain(test.needed ?? 0, 1)} µL here. The test uses 24 segments, about the distance from foot to calf, because pumping pressure builds along the vessel.</p>`;
    lineChart("cuffChart", {
      label: "Lymph crossing at each cuff pressure", series: [{ name: "Lymph past the cuff", color: COLOR.lymph, points: test.points.filter((q) => q[1] != null) }],
      x: { label: "Cuff pressure (mmHg)", unit: "mmHg" }, y: { label: "Lymph crossing in each 5-minute step, µL", unit: "µL" }, marks: test.stalled ? [] : [{ x: test.pressure, label: "Pumping pressure" }],
    });
  },
};
