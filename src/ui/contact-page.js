/** Contact & force page results. */
import { canvasContext, drawSection } from "./draw.js";
import { byId, fmt, metric, table } from "./dom.js";
import { injuryScreen } from "../engine/edge.js";
import { showPage } from "./app.js";
import { state } from "./state.js";

export function renderContact() {
const e = state.result.contact;
drawSection(canvasContext(byId("section"), 820), state.params, e);
byId("loads").innerHTML =
  metric(
    "Radial gap",
    state.params.device ? fmt(1e3 * e.gap, 1) : "—",
    "µm per side",
  ) +
  metric(
    "Wall squeeze",
    state.params.device
      ? e.strain == null
        ? "—"
        : fmt(100 * e.strain, 1)
      : "—",
    state.params.loading === "force"
      ? "% at the nominal gap"
      : "% of thickness lost",
  ) +
  metric(
    "Normal load",
    state.params.device ? fmt(e.normal) : "—",
    "mN from the device",
  ) +
  metric(
    "Peak pressure",
    fmt(state.result.maxContact),
    "kPa with transfer",
  );
byId("loadNote").textContent = state.params.device
  ? "Stack " +
    fmt(1e3 * e.wall, 0) +
    " µm. Nominal contact area " +
    fmt(e.area, 3) +
    " mm². Mean device pressure " +
    fmt(e.mean) +
    " kPa. " +
    (state.params.loading === "force"
      ? "Specified load and fit are independent."
      : e.fromCurve
        ? "Interpolated bench curve."
        : "Linear compression assumption.")
  : "The current flow simulation has no implanted component. Enable Fit device to calculate contact loads.";
if (state.params.design) {
  byId("loadNote").textContent +=
    " Geometry linked to " +
    state.params.design.name +
    ". Change the dimensions in CAD & materials. Force is the total squeeze. Pressure is the load per contact area.";
}
const t = state.params.fixture === e.stack;
const n = (e, t, n, a = true) =>
  t == null
    ? "Enter a bench endpoint"
    : a
      ? e == null
        ? "Load unavailable"
        : fmt((100 * e) / t, 1) +
          "% of endpoint" +
          (e >= t ? ", reached or exceeded" : "")
      : "Different tissue stack";
const a = (e, t) => (e == null ? "Unmeasured" : fmt(e) + " " + t);
const i =
  state.result.maxContact != null && e.forceAtLimit != null && t
    ? e.forceAtLimit -
      (state.result.maxOutside * state.params.transfer) / 100
    : null;
// Rows whose loads come from the shared injury screen: [test, load, limit, does the specimen match].
const p = state.params, screen = Object.fromEntries(injuryScreen(state.result).map(([name, ...rest]) => [name, rest]));
const joined = p.mode === "side" || p.mode === "end";
const row = (label, name, what) => {
  const [unit, load, limit, match] = screen[name];
  return [label, load == null ? "Unavailable" : fmt(load) + " " + unit + " " + what, a(limit, unit), n(load, limit, 0, match)];
};
const stitchRow = row("Stitch tear-out", "Stitch load", "on each of " + p.stitches);
if (!joined) stitchRow[1] = stitchRow[3] = "No join";
else if (p.device) stitchRow[1] = stitchRow[3] = "Device holds the join";
byId("limits").innerHTML =
  '<div class="heading"><h2>Failure-load comparisons</h2></div>' +
  table(
    ["Endpoint", "Applied or inferred", "Bench endpoint", "Comparison"],
    [
      [
        "Axial rupture",
        fmt(state.params.pull) + " mN pull",
        a(e.testFailure, "mN"),
        n(state.params.pull, e.testFailure, 0, t),
      ],
      [
        "Tension at λ = " + fmt(state.params.stretch),
        a(e.tensile, "mN"),
        a(e.testFailure, "mN"),
        n(e.tensile, e.testFailure, 0, t),
      ],
      [
        "Pullout",
        fmt(state.params.pull) + " mN pull",
        a(state.params.pullout, "mN"),
        state.params.device
          ? n(state.params.pull, state.params.pullout, 0, t)
          : "Device off",
      ],
      [
        "Local compression",
        a(state.result.maxContact, "kPa"),
        a(state.params.crush, "kPa"),
        n(state.result.maxContact, state.params.crush, 0, t),
      ],
      [
        "Wear test",
        state.params.cycles.toLocaleString() + " cycles",
        state.params.fatigue
          ? state.params.fatigue.toLocaleString() + " cycles"
          : "Unmeasured",
        n(state.params.cycles, state.params.fatigue, 0, t),
      ],
      row("Burst", "Burst pressure", "across the wall"),
      row("Ring strength", "Ring stress", p.device && p.ring != null ? "with the support" : "from pressure"),
      stitchRow,
    ],
  ) +
  '<div class="note">' +
  (i != null
    ? i > 0
      ? "At the entered local pressure endpoint, the equivalent normal device load is " +
        fmt(i) +
        " mN. "
      : "The assumed transferred load alone meets the entered compression endpoint. "
    : "") +
  (p.pullout && p.stitch
    ? "In pull tests the device held as much as " + fmt(p.pullout / p.stitch, 1) + " stitches. "
    : "") +
  'Rupture, pullout and endothelial injury are distinct endpoints. A ratio below 100% cannot establish safety. Cycle comparisons require the same load, amplitude and sliding conditions.</div><div class="padded"><button id="goBench">Enter test results</button></div>';
byId("goBench").onclick = () => showPage("bench");
byId("fluidLoads").innerHTML =
  '<div class="heading"><h2>Fluid &amp; tissue loads</h2></div>' +
  table(
    ["Peak quantity", "Estimate", "Meaning"],
    [
      [
        "External force",
        fmt(state.result.maxOutside, 3) + " mN",
        "Peak surrounding pressure × projected area.",
      ],
      [
        "Pressure thrust",
        fmt(state.result.maxThrust, 4) + " mN",
        "|ΔP| × bore area. Pressure component only.",
      ],
      [
        "Hoop stress",
        fmt(state.result.maxHoop, 2) + " kPa",
        "Thin-wall estimate in the adjacent upstream vessel.",
      ],
      [
        "Wall shear",
        fmt(state.result.maxShear, 2) + " Pa",
        "Straight-tube estimate at the flow segment.",
      ],
      [
        "Transmural pressure",
        fmt(state.result.lowTM, 1) +
          " to " +
          fmt(state.result.peakTM, 1) +
          " mmHg",
        "Inside minus surrounding tissue pressure upstream.",
      ],
    ],
  ) +
  '<div class="note">The model keeps axial traction, pressure thrust and radial compression separate. Use Injury &amp; stress for the separate insertion model. Puncture and local tearing remain unresolved.</div>';
}
