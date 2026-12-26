/** Injury & stress page. */
import { EDGE_INPUTS, STENT_REFERENCES } from "../data/fields.js";
import { clamp } from "../engine/math.js";
import { edgeStress, edgeTable, edgeValue, injuryScreen } from "../engine/edge.js";
import { INK, WARN_COLOR, canvasContext, drawLine, drawText } from "./draw.js";
import { byId, fmt, metric, table } from "./dom.js";
import { downloadCsv } from "./runs.js";
import { refresh, showPage } from "./app.js";
import { state } from "./state.js";

export function renderEdge(e) {
const t = e.p;
const n = edgeStress(e);
const a = injuryScreen(e);
const i = Object.entries(EDGE_INPUTS)
  .map(
    ([e, [n, a, i]]) =>
      "<label>" +
      n +
      '<input type="number" data-edge="' +
      e +
      '" value="' +
      edgeValue(t, e) +
      '" min="' +
      a +
      '" max="' +
      i +
      '" step="any"></label>',
  )
  .join("");
const s = (e) => (e == null ? "—" : fmt(e, 4));
byId("edge").innerHTML =
  `<div class="benchgrid edgeLayout"><div class="column">\n <article class="padded"><div class="rowflex"><h1>Stress at the support edges</h1><button id="toggleDevice">${t.device ? "Remove device" : "Fit device"}</button></div>\n <p>The vessel can expand outside a stiff support. Where that freedom changes, the wall can bend sharply. This plot estimates bending from insertion alone along the vessel. The shaded band marks the support.</p>\n ${n ? (n.ok ? `\n <canvas id="edgePlot" width="1480" height="460" aria-label="Magnitude of insertion bending stress along the wall in kPa"></canvas>\n <div class="metrics">${metric("Free diameter", fmt(n.D, 3), "mm, next to the support") + metric("Oversizing", fmt(n.oversize, 1), "% support against lumen") + metric("Motion loss", fmt(n.drop, 4), "%, local spring model") + metric("Peak bending", s(n.peak), "kPa at the wall surface")}</div>\n <p class="notice">${n.oversize <= 0 ? "No interference at this diameter. No insertion bending is predicted. Movement, crimping or contraction could still create contact." : "Symmetric bending peaks " + (n.edgeDist == null ? "unresolved" : Math.abs(n.edgeDist) < 2 * n.dx ? "at both ends within grid resolution" : fmt(1e3 * Math.abs(n.edgeDist), 1) + " µm " + (n.edgeDist < 0 ? "inside" : "outside") + " each end") + ". Verify with local strain measurements."}\n ${n.thick || n.oversize > 10 ? "Thin-wall or small-deformation assumptions are weak here. " : ""}${n.rigid ? "Manual support assumed rigid. Apply an inner material to vary stiffness." : ""}</p>\n <p>Motion loss is the estimated reduction in local radial motion under the same small load during sustained contact. It can approach 100% for a solid tube even with a softer polymer. An open coil needs a measured stiffness correction.</p>\n <div class="actions room"><button id="edgeCsv">Stress profile CSV</button><button id="refineEdge">Check finer grid</button><span id="gridResult"></span></div>` : '<p class="notice">The wall calculation failed to converge. Change the fit or stiffness.</p>') : '<p class="notice">Fit a device to calculate the two ends. For material comparisons, apply a design with an inner support in CAD &amp; materials.</p>'}\n </article>\n <article class="padded"><h2>Injury limits</h2><p>Enter matched test endpoints in Bench data. Mechanical shear is a sideways load in mN. Fluid shear is drag per area in Pa at the adjacent vessel. The two require different tests.</p>\n ${table(
    [
      "Mechanism",
      "Applied or estimated",
      "Entered limit",
      "Interpretation",
    ],
    a.map(([e, t, n, a, i]) => [
      e,
      s(n) + " " + t,
      a == null ? "Unknown" : s(a) + " " + t,
      a == null
        ? "No limit"
        : n == null
          ? "Unavailable"
          : i
            ? (n >= a ? "Reached" : "Below") +
              ", " +
              fmt((n / a) * 100, 1) +
              "%"
            : "Mismatch",
    ]),
  )}\n <p>Below an entered limit does not establish safety. Test duration, slip, tissue orientation and fixture must match. The stress plot has no calibrated injury threshold.</p><button id="goLimits" class="room">Enter bench limits</button></article></div>\n <div class="column"><article class="padded"><h2>Edge model inputs</h2><div class="fields">${i}</div>\n <p>Free ID defaults to the median adjacent diameter in this run. The illustrative 150 kPa tissue modulus is independent of compressive modulus. Use the measured tangent at the test state.</p>\n <p>100% represents a continuous tube. For a coil, enter the measured radial stiffness as a percentage of the equivalent tube. The taper gradually reduces stiffness near each end, up to half the support length. These controls affect the stress screen only.</p><p>Applied tangential load is the sideways force you specify for the shear test. It is independent of pressure and flow.</p>\n <button id="toCad" class="room">Edit support in CAD</button></article>\n <article class="padded"><h2>Lymphatic evidence</h2><p><a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC4926199/" target="_blank" rel="noopener">Belgrado et al.</a> measured flow stopping under an arm cuff at a mean 86 mmHg in 30 healthy participants with assisted drainage. <a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC2277237/" target="_blank" rel="noopener">Modi et al.</a> measured pumping against a deflating cuff at 39 ± 14 mmHg in 16 healthy arms. These are distinct functional tests. Neither gives a local crush limit.</p>\n <p><a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC2883493/" target="_blank" rel="noopener">Breslin et al.</a> observed reversible barrier changes in cultured human lymphatic endothelial cells at 0.25, 0.50 and 0.90 Pa after a 0.05 Pa baseline. These exposures cannot define a wall tear force.</p></article></div></div>\n <article class="padded room"><div class="rowflex"><h2>Published stent comparisons</h2><button id="referenceCSV">Study data CSV</button></div>\n <p>Arterial benchmarks only. Different vessels, dimensions and load protocols prevent transferring these values to a lymphatic. The bending force in the swine coronary study is a fixture measurement.</p>\n ${table(
    ["Source", "Measurement", "Condition A", "Condition B"],
    STENT_REFERENCES.map(([e, t, n, a, i, s, o, r, l]) => [
      '<a href="' + l + '" target="_blank" rel="noopener">' + e + "</a>",
      t,
      n + ", " + a + " ± " + i,
      s + ", " + o + " ± " + r,
    ]),
  )}\n <p>The two measured aortic strain means differ by ${fmt(STENT_REFERENCES[0][6] - STENT_REFERENCES[0][3], 1)} percentage points. No arterial value sets an injury cutoff. A <a href="https://pubmed.ncbi.nlm.nih.gov/11788701/" target="_blank" rel="noopener">compliance-matching study</a> motivates testing smoother transitions.</p></article>`;
byId("referenceCSV").onclick = () =>
  downloadCsv("Stent-references", [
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
  ]);
byId("toCad").onclick = () => showPage("cad");
byId("goLimits").onclick = () => showPage("bench");
byId("toggleDevice").onclick = () => {
  state.params.device = !state.params.device;
  byId("on").checked = state.params.device;
  refresh();
};
for (const e of byId("edge").querySelectorAll("[data-edge]")) {
  e.onchange = () => {
    const n = e.dataset.edge;
    state.params.edge = {
      ...t.edge,
      [n]: clamp(+e.value, +e.min, +e.max),
    };
    refresh();
  };
}
if (!n?.ok) {
  return;
}
byId("edgeCsv").onclick = () =>
  downloadCsv("Insertion-stress", edgeTable(n));
byId("refineEdge").onclick = () => {
  const t = edgeStress(e, 2);
  byId("gridResult").textContent = t.ok
    ? "Finer peak " +
      s(t.peak) +
      " kPa. Change " +
      s(Math.abs(n.peak - t.peak)) +
      " kPa."
    : "No convergence.";
};
const o = canvasContext(byId("edgePlot"), 740);
const r = n.x.at(-1);
const l = (e) => 380 + (310 * e) / r;
o.fillStyle = "#e0f3ee";
o.fillRect(l(-n.L / 2), 42, l(n.L / 2) - l(-n.L / 2), 144);
for (const e of [-1, 1]) {
  drawLine(
    o,
    [
      [l((e * n.L) / 2), 42],
      [l((e * n.L) / 2), 186],
    ],
    "#73ab9d",
    1.4,
  );
}
drawLine(
  o,
  [
    [70, 42],
    [70, 186],
    [690, 186],
  ],
  "#99acb0",
);
drawLine(
  o,
  Array.from(n.x, (e, t) => {
    return [
      l(e),
      ((a = n.bend[t]), 186 - (127 * Math.abs(a)) / (n.peak || 1)),
    ];
    var a;
  }),
  WARN_COLOR,
  2.5,
);
drawText(o, "Bending stress magnitude (kPa)", 10, 20, INK, 14);
drawText(o, fmt(n.peak, 2), 62, 60, INK, 13, "right");
drawText(o, "0", 62, 186, INK, 13, "right");
drawText(o, "−" + fmt(r, 2), 70, 205);
drawText(o, fmt(r, 2), 690, 205, INK, 15, "right");
drawText(o, "Distance from midpoint (mm)", 380, 209, INK, 14, "center");
}
