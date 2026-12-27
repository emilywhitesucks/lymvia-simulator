import { MATERIALS, PART_ROLES, materialLabel } from "../data/materials.js";
import { HEALTH, MODES } from "../data/scenarios.js";
import { CURVES, CURVE_NAMES, EDGE_INPUTS, ENDPOINTS, INPUTS, STENT_REFERENCES } from "../data/fields.js";
import { screenDevice } from "../engine/contact.js";
import { simulate } from "../engine/index.js";
import {
  adjacentShear,
  edgeStress,
  edgeTable,
  edgeValue,
  injuryScreen,
  reachedLimits,
} from "../engine/edge.js";
import { validateSettings } from "../engine/validate.js";
import {
  byId,
  cell,
  download,
  escapeHtml,
  isValid,
  openDialog,
  optionList,
  table,
  uid,
} from "./dom.js";
import { showPage } from "./app.js";
import { adoptDesign } from "./library.js";
import { fillBench } from "./bench.js";
import { barRows } from "./charts.js";
import { state } from "./state.js";

export const RUNS_KEY = "lymvia.runs.v2";

export function persistRuns() {
  try {
    localStorage.setItem(RUNS_KEY, JSON.stringify(state.runs));
    state.storageOk = true;
  } catch {
    state.storageOk = false;
  }
}

export function makeRecord(e, a, i = new Date().toISOString()) {
  const s = a.p;
  const r = a.contact;
  const l = screenDevice(a);
  const c = {
    "Net flow (µL/min)": a.mean,
    "Forward flow (µL/min)": a.forward,
    "Reverse flow (µL/min)": a.back,
    "Peak contact (kPa)": a.maxContact,
    "Mean cuff pressure (kPa)": s.device ? r.mean : null,
    "Normal force (mN)": s.device ? r.normal : null,
    "Wall squeeze (%)": s.device && r.strain != null ? 100 * r.strain : null,
    "Radial gap (µm)": s.device ? 1e3 * r.gap : null,
    "Contact area (mm²)": s.device ? r.area : null,
    "Min bore (mm)": a.minD,
    "Peak external force (mN)": a.maxOutside,
    "Peak thrust (mN)": a.maxThrust,
    "Min driving pressure (mmHg)": a.lo,
    "Max driving pressure (mmHg)": a.hi,
    "Min transmural (mmHg)": a.lowTM,
    "Max transmural (mmHg)": a.peakTM,
    "Peak shear (Pa)": a.maxShear,
    "Peak hoop stress (kPa)": a.maxHoop,
    "Outlet baseline (mmHg)": s.mode === "lymph" ? a.b.downstream : a.b.vein,
    "Outside wall curve (%)": s.mode === "vein" ? null : 100 * a.extrapolate,
    "Compression endpoint used (%)": l.ratio == null ? null : 100 * l.ratio,
    "Tensile failure input or estimate (mN)": r.testFailure,
    "Tension at stretch (mN)": r.tensile,
    "Largest balance residual (µL)": a.peakResidual,
  };
  const d = {
    Region: s.site,
    Configuration: MODES[s.mode],
    Posture: s.posture,
    "Vessel condition": s.engine === "classic" ? "Not set" : HEALTH[s.health].label,
    "Pump model": s.engine === "classic" ? "Original (version 1)" : "Physiology (version 2)",
    Device: s.device ? s.design?.name || "Manual" : "None",
    Stack: r.stack,
    Control: s.loading,
    Specimen: s.fixture,
    Protocol: s.testNote,
  };
  for (const [e, [t, , , , a]] of Object.entries(INPUTS)) {
    d[t + " (" + (a === "R" ? "mmHg·s/µL" : a) + ")"] = s[e];
  }
  for (const [e, t] of Object.entries(ENDPOINTS)) {
    d[t] = s[e];
  }
  for (const e of CURVES) {
    d[CURVE_NAMES[e] + " curve (points)"] = s[e].length;
  }
  const u = (s.design?.parts || []).map((e, a) => ({
    Part: e.name,
    Role: PART_ROLES[e.role],
    Material: materialLabel(e),
    "Modulus (MPa)": e.E,
    "Yield (MPa)": e.yieldMPa,
    "Density (g/cm³)": e.rho,
    "Stress proxy (MPa)": l.stress[a] ?? null,
    "OD (mm)": ["inner", "outer"].includes(e.role) ? e.od : null,
    "ID (mm)": ["inner", "outer"].includes(e.role) ? e.id : null,
    "Length (mm)": e.role === "liner" ? null : e.length,
    "Thickness (mm)": ["liner", "spring"].includes(e.role) ? e.thick : null,
    "Width (mm)": e.role === "spring" ? e.width : null,
    "Axial shift (mm)": e.shift || 0,
    "Rotation (deg)": e.spin || 0,
    "Preview X (mm)": e.dx || 0,
    "Preview Y (mm)": e.dy || 0,
    "Source file": e.file,
    "Vessel axis": e.key ? "XYZ"[e.axis] : "",
    "Scale to mm": e.key ? e.scale : null,
    "Supplier reference": MATERIALS[e.grade]?.source || "User input",
  }));
  const p = edgeStress(a);
  for (const [e, [t]] of Object.entries(EDGE_INPUTS)) {
    d[t] = edgeValue(s, e);
  }
  Object.assign(c, {
    "Adjacent fluid shear (Pa)": adjacentShear(a),
    "Peak insertion bending (kPa)": p?.ok ? p.peak : null,
    "Support oversizing (%)": p?.oversize ?? null,
    "Radial motion loss (%)": p?.drop ?? null,
    "Peak offset from edge (µm)":
      p?.ok && p.edgeDist != null ? 1e3 * p.edgeDist : null,
  });
  // Added in version 2. Kept last because the comparison table picks columns by position.
  Object.assign(c, {
    "Contractions (/min)": a.pump?.frequency ?? null,
    "Emptied per contraction (%)": a.pump ? 100 * a.pump.ejection : null,
    "Time against pressure (%)": a.adverseFraction == null ? null : 100 * a.adverseFraction,
    "Peak pressure across wall (mmHg)": a.pump?.topPressure ?? null,
    "Peak pressure across vein wall (mmHg)": a.walls?.vein?.pressure ?? null,
    "Peak ring stress, lymph vessel (kPa)": a.walls?.lymph?.hoop ?? null,
    "Peak ring stress, vein (kPa)": a.walls?.vein?.hoop ?? null,
  });
  if (p && !p.ok) {
    l.notes.push("Edge calculation unconverged");
  }
  if (p?.thick || p?.oversize > 10) {
    l.notes.push("Check wall assumptions");
  }
  l.checks.push(...reachedLimits(a).map((e) => e + " endpoint reached"));
  if (l.checks.length) {
    l.summary = l.checks.join(" · ");
  }
  return {
    injuries: injuryScreen(a),
    id: uid(),
    label: e,
    stamp: i,
    values: c,
    setup: d,
    parts: u,
    config: structuredClone(s),
    status: l.summary,
    notes: l.notes.join(" | "),
  };
}

export function flattenInputs(e) {
  const t = {
    ...e.setup,
  };
  e.parts.forEach((e, n) => {
    for (const [a, i] of Object.entries(e)) {
      if (a !== "Stress proxy (MPa)") {
        t["Part " + (n + 1) + " · " + a] = i;
      }
    }
  });
  return t;
}

export function defaultRunName() {
  return [
    state.params.site,
    MODES[state.params.mode],
    state.params.posture,
    state.params.device ? state.params.design?.name || "Fitted" : "Bare",
  ].join(", ");
}

export function renderRuns() {
  const e = state.runs.filter((e) => state.selectedRuns.has(e.id));
  const t = e[0] || state.runs.at(-1);
  byId("runs").innerHTML =
    `<article class="padded"><div class="rowflex"><h1>Saved runs</h1><div class="actions"><button id="pickAll">Select all</button><button id="unpick">Clear selection</button><button id="summaries" ${e.length ? "" : "disabled"}>Results CSV</button><button id="matrix" ${e.length ? "" : "disabled"}>Side-by-side CSV</button><button id="exportPack" ${e.length ? "" : "disabled"}>Full report ZIP</button></div></div>\n <p>${state.storageOk ? "Saved in this browser on this device." : "Browser storage unavailable or full. New changes may be temporary. Export a report now."} The earliest checked run is the baseline. Select rows to compare inputs and results.</p>\n ${
      state.runs.length
        ? '<div class="runScroll">' +
          table(
            [
              "Use",
              "Run",
              "Net µL/min",
              "Reverse µL/min",
              "Peak kPa",
              "Screening",
              "Actions",
            ],
            state.runs.map((e, t) => [
              '<input aria-label="Select run ' +
                (t + 1) +
                '" type="checkbox" data-record="' +
                t +
                '" ' +
                (state.selectedRuns.has(e.id) ? "checked" : "") +
                ">",
              "<b>" +
                escapeHtml(e.label) +
                "</b><small>" +
                escapeHtml(
                  e.setup.Region +
                    ", " +
                    e.setup.Configuration +
                    ", " +
                    e.setup.Posture +
                    ", " +
                    new Date(e.stamp).toLocaleString(),
                ) +
                "</small>",
              ...[0, 2, 3].map((t) => cell(Object.values(e.values)[t])),
              escapeHtml(e.status) +
                '<small class="warn">' +
                escapeHtml(e.notes) +
                "</small>",
              '<div class="actions"><button data-open="' +
                t +
                '">Load</button><button data-delete="' +
                t +
                '">Delete</button></div>',
            ]),
          ) +
          "</div>"
        : '<div class="empty"><h2>Start with a baseline</h2><p>Choose a scenario in Simulate, click Save run, then change one input and save again. Or save a comparison batch in one step.</p><button id="startFlow" class="primary room">Go to Simulate</button></div>'
    }\n </article><div id="resultsView"></div>`;
  if (byId("startFlow")) {
    byId("startFlow").onclick = () => showPage("flow");
  }
  byId("pickAll").onclick = () => {
    state.selectedRuns = new Set(state.runs.map((e) => e.id));
    renderRuns();
  };
  byId("unpick").onclick = () => {
    state.selectedRuns.clear();
    renderRuns();
  };
  byId("matrix").onclick = () =>
    downloadCsv("Lymvia-side-by-side", sideBySide(e));
  byId("summaries").onclick = () => exportResults(e);
  byId("exportPack").onclick = () => exportReport(e);
  for (const e of byId("runs").querySelectorAll("[data-record]")) {
    e.onchange = () => {
      const t = state.runs[e.dataset.record].id;
      if (e.checked) {
        state.selectedRuns.add(t);
      } else {
        state.selectedRuns.delete(t);
      }
      const n = e.closest(".scroll").scrollTop;
      renderRuns();
      byId("runs").querySelector(".scroll").scrollTop = n;
    };
  }
  for (const e of byId("runs").querySelectorAll("[data-open]")) {
    e.onclick = () => {
      t = state.runs[e.dataset.open].config;
      state.params = validateSettings(t);
      state.time = 0;
      if (state.params.design) {
        adoptDesign(state.params.design);
      }
      fillBench();
      showPage("flow");
      return;
      var t;
    };
  }
  for (const e of byId("runs").querySelectorAll("[data-delete]")) {
    e.onclick = () => {
      const t = +e.dataset.delete;
      openDialog(
        "Delete saved run?",
        "<p>" +
          escapeHtml(state.runs[t].label) +
          '</p><button id="reallyDelete">Delete run</button>',
      );
      byId("reallyDelete").onclick = () => {
        state.selectedRuns.delete(state.runs[t].id);
        state.runs.splice(t, 1);
        persistRuns();
        byId("modal").close();
        renderRuns();
      };
    };
  }
  if (!e.length) {
    return;
  }
  const n = Object.keys(t.values);
  if (!n.includes(state.outcome)) {
    state.outcome = n[0];
  }
  const a = e.map(flattenInputs);
  const i = [...new Set(a.flatMap(Object.keys))];
  const s = [
    "Measure",
    ...e.map((e, t) => escapeHtml(e.label) + (t ? "" : " (baseline)")),
  ];
  const o = i.filter(
    (t) =>
      !state.differencesOnly ||
      e.length === 1 ||
      a.some((e) => e[t] !== a[0][t]),
  );
  const r = CURVES.filter((n) =>
    e.some((e) => JSON.stringify(e.config[n]) !== JSON.stringify(t.config[n])),
  );
  byId("resultsView").innerHTML =
    `<article class="padded"><div class="rowflex"><h2>Outcome comparison</h2><select aria-label="Chart outcome" id="outcome">${optionList(Object.fromEntries(n.map((e) => [e, e])), state.outcome)}</select></div>\n <div id="bars"></div><p>Δ is the change from the first selected run. Bar length represents magnitude. Compare flows at the same outlet and check warnings above.</p></article>\n <article><div class="heading"><h2>Inputs</h2><label class="toggle"><input type="checkbox" id="changed" ${state.differencesOnly ? "checked" : ""}>Differences only</label></div>\n ${r.length ? '<p class="note">Different measured curves: ' + r.map((e) => CURVE_NAMES[e]).join(", ") + ". See settings in the ZIP for each point.</p>" : ""}\n ${
      o.length
        ? table(
            s,
            o.map((e) => [escapeHtml(e), ...a.map((t) => cell(t[e]))]),
          )
        : '<p class="note">No differences in input fields.</p>'
    }</article>\n <article><div class="heading"><h2>All outcomes</h2></div>${table(
      s,
      n
        .map((t) => [t, ...e.map((e) => cell(e.values[t]))])
        .concat([
          ["Screening", ...e.map((e) => escapeHtml(e.status))],
          ["Limitations", ...e.map((e) => escapeHtml(e.notes) || "—")],
        ]),
    )}</article>`;
  byId("changed").onchange = (e) => {
    state.differencesOnly = e.target.checked;
    renderRuns();
  };
  const l = () => {
    const t = e.map((e) => e.values[state.outcome]);
    const n = Math.max(...t.map(Math.abs), 1e-18);
    byId("bars").innerHTML = e
      .map(
        (e, a) =>
          '<div class="barrow"><span>' +
          escapeHtml(e.label) +
          '</span><div><i style="width:' +
          (100 * Math.abs(t[a])) / n +
          "%;background:" +
          (t[a] < 0 ? "#b3501e" : a ? "#3b55bd" : "#007e61") +
          '"></i></div><b>' +
          cell(t[a]) +
          "</b><span>" +
          (a && t[a] != null && t[0] != null
            ? "Δ " + cell(+(t[a] - t[0]).toPrecision(6))
            : a
              ? "—"
              : "Baseline") +
          "</span></div>",
      )
      .join("");
  };
  byId("outcome").onchange = (e) => {
    state.outcome = e.target.value;
    l();
  };
  l();
}

export function compareScenarios(e, t, n, a = false) {
  const i = [];
  const s = [];
  for (const [e, n] of t) {
    const t = simulate(n);
    if (isValid(t)) {
      i.push(makeRecord(e, t));
    } else {
      s.push(e);
    }
  }
  const o = [
    "Scenario",
    "Net µL/min",
    "Reverse µL/min",
    "Outlet mmHg",
    "Thrust mN",
    "External mN",
    "Contact kPa",
    "Bending kPa",
    "Outside curve %",
    "Screening",
  ];
  const r = a
    ? ["Overlap (mm)", "Contact area (mm²)", "Normal force (mN)"]
    : [];
  if (a) {
    o.splice(1, 0, ...r);
  }
  openDialog(
    e,
    "<p>" +
      escapeHtml(n) +
      "</p>" +
      "<h3>Net flow</h3>" + barRows(i.map((e) => ({ label: e.label, value: e.values["Net flow (µL/min)"] })), { unit: "µL/min" }) +
      table(
        o,
        i.map((e) => [
          escapeHtml(e.label),
          ...(a
            ? [
                e.config.width,
                e.values["Contact area (mm²)"],
                e.values["Normal force (mN)"],
              ].map(cell)
            : []),
          ...[0, 2, 18, 11, 10, 3, 25, 19].map((t) =>
            cell(Object.values(e.values)[t]),
          ),
          escapeHtml(e.status) +
            '<small class="warn">' +
            escapeHtml(e.notes) +
            "</small>",
        ]),
      ) +
      "<p>Outside curve shows the fraction of time outside measured wall data. Contact is peak pressure. Bending is the added wall stress from insertion. No result certifies safety. See Runs for every input, outcome and change from baseline.</p>" +
      (s.length
        ? '<p class="warn">Excluded after solver or fit failure: ' +
          escapeHtml(s.join(", ")) +
          "</p>"
        : "") +
      (i.length
        ? '<div class="actions"><button class="primary" id="keepRuns">Save comparison to Runs</button><button id="exportRuns">Export comparison CSV</button><button id="packBatch">Full report ZIP</button></div>'
        : ""),
  );
  if (i.length) {
    byId("keepRuns").onclick = () =>
      (function (e) {
        state.runs.push(...e);
        state.selectedRuns = new Set(e.map((e) => e.id));
        persistRuns();
        if (byId("modal").open) {
          byId("modal").close();
        }
        showPage("runs");
      })(i);
    byId("exportRuns").onclick = () =>
      downloadCsv("Lymvia-comparison", sideBySide(i));
    byId("packBatch").onclick = () => exportReport(i);
  }
}

export function toCsv(e) {
  return (
    "\ufeff" +
    e
      .map((e) =>
        e
          .map((e) => {
            if (e == null) {
              return "";
            }
            if (typeof e == "number") {
              return Number.isFinite(e) ? String(+e.toPrecision(12)) : "";
            }
            let t = String(e).replace(/[\r\n]+/g, " ");
            if (/^\s*[=+@-]/.test(t)) {
              t = "'" + t;
            }
            return '"' + t.replaceAll('"', '""') + '"';
          })
          .join(","),
      )
      .join("\r\n") +
    "\r\n"
  );
}

export function downloadCsv(e, t) {
  download(e + ".csv", toCsv(t), "text/csv;charset=utf-8");
}

export function rowsToTable(e) {
  const t = [...new Set(e.flatMap(Object.keys))];
  return [t, ...e.map((e) => t.map((t) => e[t]))];
}

export function runIdentity(e) {
  return {
    "Run ID": e.id,
    "Run name": e.label,
    "Saved UTC": e.stamp,
  };
}

export function resultRow(e) {
  return {
    ...runIdentity(e),
    Region: e.setup.Region,
    Configuration: e.setup.Configuration,
    Posture: e.setup.Posture,
    Device: e.setup.Device,
    "Part materials": e.parts
      .map((e) => e.Part + " · " + e.Material)
      .join(" | "),
    ...e.values,
    "Endpoint screen": e.status,
    Warnings: e.notes,
  };
}

export function exportResults(e) {
  downloadCsv(
    "Lymvia-comparison-" + e[0].id.slice(0, 8),
    rowsToTable(e.map(resultRow)),
  );
}

export function sideBySide(e) {
  const t = [...new Set(e.flatMap((e) => Object.keys(flattenInputs(e))))];
  const n = e.map(flattenInputs);
  return [
    [
      "Group",
      "Quantity and units",
      ...e.map((e, t) => t + 1 + " · " + e.label),
    ],
    ["Identity", "Run ID", ...e.map((e) => e.id)],
    ...Object.keys(e[0].values).map((t) => [
      "Outcome",
      t,
      ...e.map((e) => e.values[t]),
    ]),
    ...Object.keys(e[0].values).map((t) => [
      "Change vs first run",
      t,
      ...e.map((n) =>
        n.values[t] == null || e[0].values[t] == null
          ? null
          : n.values[t] - e[0].values[t],
      ),
    ]),
    ...t.map((e) => [
      n.some((t) => t[e] !== n[0][e]) ? "Changed input" : "Shared input",
      e,
      ...n.map((t) => t[e]),
    ]),
    ["Review", "Screening", ...e.map((e) => e.status)],
    ["Review", "Warnings", ...e.map((e) => e.notes)],
  ];
}

export function traceTable(e, t) {
  const n = t.p.mode !== "lymph";
  const a = t.p.mode !== "vein";
  return [
    [
      "Run ID",
      "Time (s)",
      "Net flow (µL/min)",
      "Upstream (mmHg)",
      "Downstream (mmHg)",
      "Driving ΔP (mmHg)",
      "Transmural (mmHg)",
      "External (mmHg)",
      "Bore (mm)",
      "Shear (Pa)",
      "Hoop (kPa)",
      "Thrust (mN)",
      "External force (mN)",
      "Peak contact (kPa)",
      "Active wall (mmHg)",
      "Muscle (mmHg)",
      "Respiration (mmHg)",
      "Lymph 1 ID (mm)",
      "Lymph 2 ID (mm)",
      "Vein ID (mm)",
      "Lymph inlet (µL/min)",
      "Between chambers (µL/min)",
      "Lymph outlet (µL/min)",
      "Distal vein (µL/min)",
      "Proximal vein (µL/min)",
    ],
    ...t.frames.map((i) => [
      e.id,
      i.t,
      60 * i.q,
      i.upstream,
      i.sink,
      i.dp,
      i.tm,
      i.external,
      i.bore,
      i.shear,
      i.hoop,
      i.thrust,
      i.outsideForce,
      i.interfacePeak,
      a ? i.intrinsic : null,
      i.ext,
      i.resp,
      a ? i.diam[0] : null,
      a ? i.diam[1] : null,
      n ? i.diam[2] : null,
      ...i.flux.map((e, i) =>
        (i < 3 ? a : i === 3 ? n && t.p.mode !== "end" : n) ? 60 * e : null,
      ),
    ]),
  ];
}

export async function exportReport(e) {
  const t = {};
  const n = (e, n) => (t[e] = fflate.strToU8(n));
  const a = e.map((e) => ({
    ...runIdentity(e),
    ...e.setup,
  }));
  n("01_Results.csv", toCsv(rowsToTable(e.map(resultRow))));
  n("02_Inputs.csv", toCsv(rowsToTable(a)));
  const i = e.flatMap((e) =>
    e.parts.map((t, n) => ({
      ...runIdentity(e),
      "Part number": n + 1,
      ...t,
    })),
  );
  if (i.length) {
    n("03_Components.csv", toCsv(rowsToTable(i)));
  }
  n("04_Side_by_side.csv", toCsv(sideBySide(e)));
  const s = e.flatMap((e) =>
    (e.injuries || []).map(([t, n, a, i, s]) => ({
      ...runIdentity(e),
      Endpoint: t,
      Unit: n,
      "Applied or estimated": a,
      "Entered endpoint": i,
      "Matched specimen and mode": s ? "Yes" : "No",
      "Percent of endpoint": s && i && a != null ? (100 * a) / i : null,
      Status:
        i == null
          ? "Unknown"
          : s && a != null
            ? a >= i
              ? "Reached"
              : "Below entered endpoint"
            : "Unavailable",
    })),
  );
  if (s.length) {
    n("05_Injury_screen.csv", toCsv(rowsToTable(s)));
  }
  n(
    "06_Stent_references.csv",
    toCsv([
      [
        "Study",
        "Measurement",
        "Group A",
        "Mean A",
        "Reported ± A",
        "Group B",
        "Mean B",
        "Reported ± B",
        "URL",
      ],
      ...STENT_REFERENCES,
    ]),
  );
  n(
    "00_Read_me.txt",
    "Lymvia Flow Lab · research comparisons\n01 Results contains one row per run. Match files with Run ID. 02 Inputs includes values retained for disabled controls. 03 Components appears for designs. 04 Side by side lists outcomes, changes vs the first selected run and inputs. 05 Injury screen distinguishes unknown limits from measured comparisons. 06 Stent references contains arterial context only. Edge profiles describe a separate static insertion case. Blank means unavailable or inapplicable.\nFlow is positive toward the outlet or across the LVA, averaged over 20 min in the physiology model and 120 s in the original. Reverse is the magnitude of backward flow. Contact is a peak pressure proxy. Outside wall curve is time extrapolated. No safety certification.\nTime series cover the last 120 s of each run. The Time column gives the interval. Each JSON is reloadable in Bench data. Mesh files remain in the originating browser. Keep the original CAD files.\n",
  );
  openDialog("Preparing report", '<p id="packCount">Gathering settings…</p>');
  try {
    for (const [t, a] of e.entries()) {
      if (!byId("packCount") || !byId("modal").open) {
        return;
      }
      byId("packCount").textContent = "Run " + (t + 1) + " of " + e.length;
      await new Promise((e) => setTimeout(e, 10));
      const i = String(t + 1).padStart(3, "0") + "_" + a.id.slice(0, 8);
      n("Settings/" + i + ".json", JSON.stringify(a.config, null, 2));
      const s = simulate(a.config);
      if (!isValid(s)) {
        throw Error("Cannot regenerate " + a.label);
      }
      const o = edgeStress(s);
      if (o?.ok) {
        n("Edge_profiles/" + i + ".csv", toCsv(edgeTable(o)));
      }
      n("Time_series/" + i + ".csv", toCsv(traceTable(a, s)));
    }
    const a = fflate.zipSync(t, {
      level: 3,
    });
    download(
      "Lymvia-report-" + e[0].id.slice(0, 8) + ".zip",
      a,
      "application/zip",
    );
    byId("modal").close();
  } catch (e) {
    if (byId("packCount")) {
      byId("packCount").textContent = e.message;
    }
  }
}
