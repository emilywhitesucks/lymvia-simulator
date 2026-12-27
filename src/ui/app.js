/** Navigation, page switching and the recompute cycle shared by every page. */
import { HEALTH, POSTURES, SITES, healthPreset, posturePreset } from "../data/scenarios.js";
import { screenDevice } from "../engine/contact.js";
import { veinWidth } from "../engine/classic.js";
import { reachedLimits } from "../engine/edge.js";
import { simulate } from "../engine/index.js";
import { lymphWidth } from "../engine/lymphatic.js";
import { renderCad } from "./cad.js";
import { renderContact } from "./contact-page.js";
import { renderDay } from "./day.js";
import { byId, isValid, segmented, setWarning } from "./dom.js";
import { renderEdge } from "./edge-page.js";
import { renderEvidence } from "./evidence-page.js";
import { renderExplore } from "./explore.js";
import { paint, renderFlowResults, traceNames } from "./flow.js";
import { renderInputs } from "./inputs.js";
import { renderLearn } from "./learn.js";
import { renderMethods } from "./methods.js";
import { renderRuns } from "./runs.js";
import { state } from "./state.js";

/** Top navigation. A group with several pages shows a second row. */
const GROUPS = [
  { name: "Simulate", pages: { flow: "Simulate" } },
  { name: "Learn", pages: { learn: "Learn" } },
  { name: "Daily life", pages: { day: "Daily life" } },
  { name: "Explore", pages: { explore: "Explore" } },
  { name: "Device", pages: { contact: "Contact and force", cad: "CAD and materials", edge: "Injury and stress" } },
  { name: "Records", pages: { runs: "Saved runs", bench: "Bench data" } },
  { name: "Evidence", pages: { evidence: "Model check", methods: "Methods" } },
];
export const PAGES = Object.assign({}, ...GROUPS.map((g) => g.pages));
const WITH_SCENARIO = ["flow", "contact", "cad", "edge", "day", "explore"];

function choose(change, redrawInputs = true) {
  Object.assign(state.params, change);
  renderNav();
  if (redrawInputs) renderInputs();
  refresh();
}

/** Apply a suggested change and show it. */
export function applyPatch(patch, page) {
  if (page && page !== state.page) {
    Object.assign(state.params, patch);
    return showPage(page);
  }
  choose(patch);
}

export function renderNav() {
  const p = state.params, group = GROUPS.find((g) => state.page in g.pages);
  segmented("pages", Object.fromEntries(GROUPS.map((g) => [Object.keys(g.pages)[0], g.name])), Object.keys(group.pages)[0], showPage);
  byId("subpages").hidden = Object.keys(group.pages).length < 2;
  segmented("subpages", group.pages, state.page, showPage);
  segmented("sites", Object.fromEntries(Object.keys(POSTURES).map((k) => [k, k])), p.site, (site) =>
    choose({ site, dv: SITES[site].dv, rate: SITES[site].rate, ...healthPreset(site, p.health), ...posturePreset(site, p.posture) }));
  segmented("pos", Object.fromEntries(Object.keys(POSTURES[p.site]).map((k) => [k, k])), p.posture, (posture) => choose(posturePreset(p.site, posture)));
  segmented("healths", Object.fromEntries(Object.entries(HEALTH).map(([k, h]) => [k, h.label])), p.health, (health) => choose(healthPreset(p.site, health)));
  byId("healthNote").textContent = HEALTH[p.health].note;
  segmented("modes", { lymph: "Lymph vessel", side: "Joined to side of vein", end: "Joined end to end", vein: "Vein only" }, p.mode, (mode) => choose({ mode }));
  // Vessel health has no meaning for a vein on its own. Daily life always adds the join itself.
  byId("healthBox").hidden = p.mode === "vein" || p.engine === "classic";
  byId("postureBox").hidden = state.page === "day";
  segmented("depth", { simple: "Simple", all: "All inputs" }, state.expert ? "all" : "simple", (v) => {
    state.expert = v === "all";
    renderNav();
    renderInputs();
  });
}

export function showPage(page) {
  state.page = page;
  for (const id in PAGES) byId(id).hidden = id !== page;
  // The scenario pickers live in the setup rail on Simulate and in a bar on the other pages.
  byId(page === "flow" ? "railScenario" : "scenarioBar").append(byId("scenario"));
  byId("scenarioBar").hidden = page === "flow" || !WITH_SCENARIO.includes(page);
  document.body.dataset.page = page;
  byId("on").checked = state.params.device;
  renderNav();
  renderInputs();
  refresh();
  window.scrollTo(0, 0);
}

/** Chart tabs depend on the result, so they are drawn after each solve. */
function renderTraceTabs() {
  const names = traceNames(state.result);
  if (!(state.trace in names)) state.trace = "Flow";
  segmented("traces", names, state.trace, (t) => {
    state.trace = t;
    renderTraceTabs();
    paint();
  });
}

/** Collapse a burst of slider events into one solve per screen frame. */
let queued = false;
export function requestRefresh() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    refresh();
  });
}

function warnings(r) {
  const p = r.p, c = r.contact, list = [];
  for (const name of reachedLimits(r)) list.push(name + " endpoint reached.");
  if (p.device) {
    if (p.design) {
      const screen = screenDevice(r);
      list.push(...screen.checks, ...screen.notes.filter((n) => n.includes("implant") || n.includes("deflection")));
    }
    if (p.od > (p.mode === "vein" ? p.dv : p.dl)) list.push("The support is wider than the vessel. Insertion strain needs a separate contact test.");
    if (c.mean == null) list.push("Compression falls outside your measured curve, so interface pressure is unavailable.");
    if (c.gap > c.wall) list.push("The cuff gap is wider than the tissue. Confirm real contact before reading the force.");
    if (c.strain >= 0.6) list.push("The wall is squeezed by more than 60%. The small-strain estimate is weak here.");
  }
  // The curve sets the flow, but the drawing and fit checks still use the typed-in width.
  if (p.inflation.length && p.mode !== "vein" && Math.abs(lymphWidth(p) / p.dl - 1) > 0.05)
    list.push(`Your measured inflation curve makes this vessel ${lymphWidth(p).toFixed(2)} mm wide, but Lymph reference ID is ${p.dl} mm. Flow uses the curve. Set Lymph reference ID to match so the drawing and device fit agree.`);
  if (p.veinInflation.length && p.mode !== "lymph" && Math.abs(veinWidth(p) / p.dv - 1) > 0.05)
    list.push(`Your measured vein curve makes the vein ${veinWidth(p).toFixed(2)} mm wide, but Venous max ID is ${p.dv} mm. Flow uses the curve. Set Venous max ID to match so the drawing and device fit agree.`);
  if (p.stretch > 1.3) list.push("Stretch exceeds the range tested on human vessels.");
  return list;
}

export function refresh() {
  const p = state.params;
  state.result = simulate(p);
  const ok = isValid(state.result);
  byId("capture").disabled = byId("save").disabled = byId("compare").disabled = byId("link").disabled = !ok;
  if (state.page === "cad") renderCad();
  if (state.page === "runs") renderRuns();
  if (state.page === "learn") renderLearn();
  if (state.page === "evidence") renderEvidence();
  byId("flow").classList.toggle("broken", !ok);
  byId("contactBody").hidden = !ok;
  if (!ok) {
    setWarning(state.result.fail
      ? "The solver could not settle on an answer. Move the last input you changed back toward its old value, or press Undo changes."
      : "The device does not fit. The support overlaps the cuff or has no open bore. Change its size under Device, or switch Fit device off.");
    for (const id of ["edge", "methods", "explore", "day"])
      if (state.page === id) byId(id).innerHTML = '<article class="padded">Fix the setup above to continue.</article>';
    return;
  }
  setWarning(["runs", "learn", "evidence", "bench", "methods"].includes(state.page) ? "" : warnings(state.result).join(" "));
  if (state.page === "flow") {
    renderFlowResults();
    renderTraceTabs();
    paint();
  }
  if (state.page === "contact") renderContact();
  if (state.page === "edge") renderEdge(state.result);
  if (state.page === "explore") renderExplore();
  if (state.page === "day") renderDay();
  if (state.page === "methods") renderMethods();
}
