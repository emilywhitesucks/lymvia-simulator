/** Simulate page: live vessel, plain summary, results and history. */
import { MODES, HEALTH } from "../data/scenarios.js";
import { INPUTS } from "../data/fields.js";
import { explain } from "../engine/explain.js";
import { clamp } from "../engine/math.js";
import { COLOR, fitCanvas, niceTicks } from "./charts.js";
import { canvasContext, drawVessels } from "./draw.js";
import { byId, escapeHtml, plain, isValid } from "./dom.js";
import { bodyFigure } from "./figure.js";
import { changedInputs, renderInputs, resetToPreset } from "./inputs.js";
import { applyPatch, renderNav, requestRefresh } from "./app.js";
import { compareScenarios } from "./runs.js";
import { renderAppliedView } from "./scene.js";
import { state } from "./state.js";
import { drawChain, drawContractionMap, drawPressureProfile } from "./vessel.js";

export const scenarioName = (p) =>
  [p.site, p.posture.toLowerCase(), p.mode === "vein" ? "vein" : HEALTH[p.health].label.toLowerCase() + " vessel", p.mode === "end" || p.mode === "side" ? MODES[p.mode].toLowerCase() + " join" : ""]
    .filter(Boolean).join(", ");

function delta(now, then, digits, better) {
  if (then == null) return "";
  const d = now - then;
  if (Math.abs(d) < 10 ** -digits / 2) return '<em class="delta">same as pinned</em>';
  const good = better === 0 ? "" : d * better > 0 ? " up" : " down";
  return `<em class="delta${good}">${d > 0 ? "+" : "−"}${plain(Math.abs(d), digits)} from pinned</em>`;
}
const tile = (name, value, unit, note, change = "", tone = "") =>
  `<div class="metric"><span>${name}</span><b class="${tone}">${value} <i>${unit}</i></b><small>${note}</small>${change}</div>`;

export function renderFlowResults() {
  const r = state.result, p = r.p, pin = state.pinned?.values;
  const said = explain(r);
  byId("summary").className = "summary " + said.tone;
  byId("summary").innerHTML =
    `<h1>${said.headline}</h1><ul>${said.points.map((t) => `<li>${t}</li>`).join("")}</ul>` +
    (said.suggestions.length
      ? `<div class="tryRow"><span>Try next</span>${said.suggestions.map((s, i) => `<button data-try="${i}">${s.label}</button>`).join("")}</div>`
      : "");
  for (const b of byId("summary").querySelectorAll("[data-try]")) b.onclick = () => applyPatch(said.suggestions[b.dataset.try].patch);

  const minutes = Math.round((r.averageSeconds ?? 120) / 60);
  byId("stats").innerHTML =
    tile("Net flow", plain(r.mean, 1), "µL/min", `average over ${minutes} min`, delta(r.mean, pin?.mean, 1, 1), r.mean < -0.05 ? "warn" : "") +
    tile("Backward flow", plain(r.back, 1), "µL/min", "already taken off net flow", delta(r.back, pin?.back, 1, -1), r.back > 0.5 ? "warn" : "") +
    (r.pump
      ? tile("Contractions", plain(r.pump.frequency, 1), "per min", `each empties ${plain(100 * r.pump.ejection, 0)}%`, delta(r.pump.frequency, pin?.frequency, 1, 0)) +
        tile("Against the pressure", plain(100 * r.adverseFraction, 0), "% of time", p.mode === "lymph" ? "outlet pressure is higher" : "vein pressure is higher", delta(100 * r.adverseFraction, pin?.adverse, 0, -1))
      : tile("Pressure drop", plain(r.hi, 1), "mmHg", "highest") + tile("Narrowest point", plain(r.minD, 3), "mm", "along the flow path"));

  byId("pinBox").innerHTML = state.pinned
    ? `<span>Comparing with <b>${escapeHtml(state.pinned.name)}</b></span><button id="unpin">Clear</button><button id="pin">Pin this instead</button>`
    : '<button id="pin">Pin this result to compare</button>';
  byId("pin").onclick = () => {
    state.pinned = { name: scenarioName(p), values: { mean: r.mean, back: r.back, frequency: r.pump?.frequency, adverse: 100 * r.adverseFraction } };
    renderFlowResults();
  };
  if (byId("unpin")) byId("unpin").onclick = () => {
    state.pinned = null;
    renderFlowResults();
  };

  // The original engine has its own presets, so comparing with version 2 presets would mislead.
  const changed = p.engine === "classic" ? [] : changedInputs(p);
  byId("changes").hidden = !changed.length;
  byId("changes").innerHTML = changed.length
    ? `<span>Changed from the preset: ${changed.slice(0, 6).map((k) => `${INPUTS[k][0].toLowerCase()} ${p[k]}`).join(", ")}${changed.length > 6 ? ` and ${changed.length - 6} more` : ""}</span><button id="undoChanges">Undo changes</button>`
    : "";
  if (byId("undoChanges")) byId("undoChanges").onclick = () => {
    resetToPreset();
    renderInputs();
    requestRefresh();
  };
  byId("human").innerHTML = bodyFigure(p);
  renderAppliedView();
  byId("mapBox").hidden = !r.frames[0].chain;
  byId("look").hidden = !r.frames[0].chain || !byId("appliedView").hidden && state.show3d;
  byId("rangeNote").textContent =
    `Forward ${plain(r.forward, 1)}, backward ${plain(r.back, 1)} µL/min. ` +
    (p.mode === "vein" ? "Measured at the vein outlet." : p.mode === "lymph" ? "Measured at the last valve." : "Measured across the join.") +
    (r.extrapolate > 0.5 && p.mode !== "vein" ? " The wall is stretched beyond the measured human curve for most of this run, so treat the size of the flow with caution." : "");
}

const TRACES = {
  Flow: () => [["Flow, µL/min", "rate", COLOR.lymph]],
  Pressure: (p) => [
    [p.mode === "vein" ? "In the vein, mmHg" : "In the last segment, mmHg", "upstream", COLOR.lymph],
    [p.mode === "lymph" ? "Outlet, mmHg" : "Vein, mmHg", "sink", COLOR.vein],
  ],
  Pump: (p) => [...(p.mode === "vein" ? [] : [["Vessel's own squeeze, mmHg", "intrinsic", COLOR.lymph]]), ["Body muscle, mmHg", "ext", COLOR.vein], ["Breathing, mmHg", "resp", COLOR.back]],
  Loads: () => [["Tissue around it, mmHg", "external", COLOR.lymph], ["Inside minus outside, mmHg", "tm", COLOR.vein]],
};
export const traceNames = (r) => ({
  Flow: "Flow", Pressure: "Pressure", Pump: "What pushes", Loads: "On the wall",
  ...(r?.frames?.[0]?.chain ? { Profile: "Along the vessel" } : {}),
});

let plotBox = null;
function drawHistory(canvas, r, now, traces) {
  const { g, w, h } = fitCanvas(canvas, 200);
  const left = 48, right = 10, top = 8, base = h - 26;
  let lo = 0, hi = 0.001;
  for (const f of r.frames) for (const [, key] of traces) {
    lo = Math.min(lo, f[key]);
    hi = Math.max(hi, f[key]);
  }
  const pad = 0.05 * (hi - lo);
  lo -= lo < 0 ? pad : 0;
  hi += pad;
  const X = (t) => left + ((w - left - right) * t) / r.seconds, Y = (v) => top + ((base - top) * (hi - v)) / (hi - lo);
  g.font = '400 12px -apple-system, "Segoe UI", Arial, sans-serif';
  g.textBaseline = "middle";
  const stroke = (points, color, width) => {
    g.beginPath();
    for (const [x, y] of points) g.lineTo(x, y);
    g.strokeStyle = color;
    g.lineWidth = width;
    g.stroke();
  };
  g.fillStyle = COLOR.muted;
  g.textAlign = "right";
  for (const v of niceTicks(lo, hi, 4)) {
    stroke([[left, Y(v)], [w - right, Y(v)]], v === 0 ? "#9fb2b8" : COLOR.grid, 1);
    g.fillText(String(+v.toPrecision(3)), left - 7, Y(v));
  }
  g.textAlign = "center";
  for (let t = 0; t <= r.seconds; t += w < 520 ? 40 : 20) g.fillText(t + " s", clamp(X(t), left + 8, w - 18), h - 9);
  for (const [, key, color] of traces) stroke(r.frames.map((f) => [X(f.t), Y(f[key])]), color, 1.8);
  stroke([[X(now.t), top], [X(now.t), base]], "#304c5b90", 1.3);
  for (const [, key, color] of traces) {
    g.beginPath();
    g.arc(X(now.t), Y(now[key]), 4, 0, 2 * Math.PI);
    g.fillStyle = color;
    g.fill();
  }
  plotBox = { left, span: w - left - right };
}

export function paint() {
  const r = state.result;
  if (state.page !== "flow" || !isValid(r)) return;
  const frame = r.frames[Math.min(r.frames.length - 1, Math.floor(state.time / r.dt))];
  if (!byId("vessels").hidden) {
    if (frame.chain) drawChain(byId("vessels"), r, frame, state.look);
    else {
      byId("vessels").style.height = "";
      byId("vessels").width = 1680;
      byId("vessels").height = 644;
      drawVessels(canvasContext(byId("vessels")), r, frame);
    }
  }
  if (frame.chain) state.mapBox = drawContractionMap(byId("kymo"), r, state.time);
  if (state.trace === "Profile" && !frame.chain) state.trace = "Flow";
  if (state.trace === "Profile") {
    byId("legend").innerHTML = `<span style="--swatch:${COLOR.lymph}">Pressure now, mmHg</span><span style="--swatch:#cfe5df">Range over two minutes</span>`;
    drawPressureProfile(byId("graph"), r, frame);
    plotBox = null;
  } else {
    const traces = TRACES[state.trace](r.p);
    byId("legend").innerHTML = traces.map(([name, key, color]) => `<span style="--swatch:${color}">${name} <b>${plain(frame[key], 1)}</b></span>`).join("");
    drawHistory(byId("graph"), r, frame, traces);
  }
  byId("time").textContent = Math.floor(state.time) + " of 120 s";
  byId("timeline").value = state.time;
}

export function pause() {
  state.playing = false;
  byId("play").textContent = "▶";
  byId("play").setAttribute("aria-label", "Play animation");
}
const seek = (canvas, box) => (e) => {
  if (!box()) return;
  const b = canvas.getBoundingClientRect();
  pause();
  state.time = clamp((120 * (e.clientX - b.left - box().left)) / box().span, 0, 119.95);
  paint();
};
export function wirePlayback() {
  byId("play").onclick = () => {
    if (state.playing) return pause();
    state.playing = true;
    byId("play").textContent = "Ⅱ";
    byId("play").setAttribute("aria-label", "Pause animation");
  };
  byId("restart").onclick = () => {
    state.time = 0;
    paint();
  };
  byId("timeline").oninput = (e) => {
    pause();
    state.time = +e.target.value;
    paint();
  };
  byId("graph").onclick = seek(byId("graph"), () => plotBox);
  byId("kymo").onclick = seek(byId("kymo"), () => state.mapBox);
  byId("look").onclick = () => {
    state.look = state.look === "cut" ? "camera" : "cut";
    renderNav();
    paint();
  };
  byId("isolate").onclick = comparePumps;
}

export function comparePumps() {
  const p = state.params, off = { amp: 0, strength: 0 };
  const rows = [["Everything on", p], ["No muscle squeeze", { ...p, motion: 0 }], ["No breathing", { ...p, breath: 0 }]];
  if (p.mode !== "vein") rows.push(["Vessel not contracting", { ...p, ...off }]);
  rows.push(["Pressure only", { ...p, ...off, motion: 0, breath: 0 }]);
  compareScenarios("What each pump adds", rows, "Each row switches off one driver and leaves the pressures alone. The drivers affect each other, so the differences will not add up exactly.");
}
