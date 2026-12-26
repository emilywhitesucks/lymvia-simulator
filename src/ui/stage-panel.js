/** The vessel window on the Simulate page: 3D view, its buttons, labels and readout. */
import { clamp } from "../engine/math.js";
import { deviceParts, turnKeys } from "./assembly.js";
import { byId, download, escapeHtml, plain } from "./dom.js";
import { canvasContext, drawVessels } from "./draw.js";
import { loadMeshes } from "./library.js";
import { STAGE, load3d } from "./load3d.js";
import { state } from "./state.js";
import { drawChain } from "./vessel.js";

const LOOKS = { cut: "Opened", whole: "Whole", dye: "Dye camera" };
const VIEWS = { overview: "Overview", valve: "A valve", inside: "Inside", end: "Along it", join: "The join" };
let view = null, kit = null, failed = false, shownResult = null;

const chip = (attr, key, name, on) => `<button data-${attr}="${key}" aria-pressed="${on}" class="${on ? "active" : ""}">${name}</button>`;

/** Redraw the button rows. The list of viewpoints depends on what is on stage. */
export function renderStageButtons() {
  const chained = !!state.result?.frames[0].chain;
  byId("looks").innerHTML = Object.entries(LOOKS).filter(([k]) => view || (k !== "whole" && chained)).map(([k, n]) => chip("look", k, n, state.look === k)).join("");
  byId("views").hidden = byId("layers").hidden = byId("zooms").hidden = !view;
  for (const b of byId("looks").children) b.onclick = () => {
    state.look = b.dataset.look;
    view?.set({ look: state.look });
    byId("viewport").classList.toggle("dye", state.look === "dye");
    renderStageButtons();
    paintVessel();
  };
  if (!view) return;
  byId("views").innerHTML = view.views().map((k) => chip("go", k, VIEWS[k], state.viewpoint === k)).join("");
  for (const b of byId("views").children) b.onclick = () => {
    state.viewpoint = b.dataset.go;
    view.goTo(state.viewpoint);
    renderStageButtons();
  };
  const pressure = state.colour === "pressure", dye = state.look === "dye";
  byId("layers").innerHTML = (state.params.mode === "vein" || dye ? "" : chip("layer", "colour", "Colour by pressure", pressure)) + (dye ? "" : chip("layer", "fat", "Fat", state.fat)) + chip("layer", "labels", "Labels", state.labels);
  for (const b of byId("layers").children) b.onclick = () => {
    const k = b.dataset.layer;
    if (k === "colour") state.colour = pressure ? "muscle" : "pressure";
    else state[k] = !state[k];
    view.set({ colour: state.colour, fat: state.fat });
    renderStageButtons();
    placeLabels();
  };
  renderKey();
}

function renderKey() {
  const p = state.params, items = [];
  if (state.look === "dye") items.push("Brighter means fuller. Surgeons see lymph vessels this way, using a dye called ICG.");
  else {
    if (p.mode !== "vein" && state.colour === "pressure") {
      const [lo, hi] = view.range();
      items.push(`<span class="ramp"><b>${lo}</b><i style="background:linear-gradient(90deg,${kit.PRESSURE_RAMP.join()})"></i><b>${hi} mmHg</b></span>`);
    } else if (p.mode !== "vein") items.push('<span><i style="background:#e39c8a"></i>Resting</span><span><i style="background:#b3132f"></i>Squeezing</span>');
    if (p.mode !== "vein") items.push('<span><i class="dot" style="background:#8ff0c8"></i>Moving forward</span><span><i class="dot" style="background:#ff8a1f"></i>Moving backward</span>');
    if (p.mode !== "lymph") items.push('<span><i class="dot" style="background:#b3202f"></i>Blood cells, slowed to follow</span>');
  }
  byId("stageKey").innerHTML = items.join("");
  byId("stageNote").textContent = `Vessel widths, valves, squeezing and flow come from the simulation. Widths are drawn ${plain(view.exaggeration(), 0)} times larger than lengths so you can see inside. The fat, stitches and number of cells are only for illustration.`;
}

const WORDS = {
  fill: () => "Lymph comes in",
  out: () => "On up the limb",
  valve: (a) => `Valve ${a.number}, ${a.open ? "open" : "shut"}`,
  muscle: (a) => (a.active > 0.15 ? "Muscle wall, squeezing" : "Muscle wall, resting"),
  vein: () => "Vein, to the heart",
  join: (a) => `${state.params.device ? "Device" : "Join"}, ${plain(a.bore, 2)} mm wide`,
};
const tags = new Map();
function placeLabels() {
  const host = byId("labels");
  host.hidden = !view || !state.labels || state.viewpoint === "inside";
  if (host.hidden) return;
  const w = host.clientWidth, h = host.clientHeight, seen = new Set(), taken = [];
  for (const a of view.anchors()) {
    let tag = tags.get(a.id);
    if (!tag) {
      tag = document.createElement("span");
      host.append(tag);
      tags.set(a.id, tag);
    }
    const text = WORDS[a.id](a);
    if (tag.textContent !== text) tag.textContent = text;
    // Rough width is enough to stop two labels from sitting on each other.
    const half = text.length * 3.7 + 8, x = clamp(a.x + (a.right ? half + 14 : 0), half + 6, w - half - 6), y = a.y + (a.below ? 26 : -26);
    const clash = taken.some((t) => Math.abs(t.x - x) < t.half + half && Math.abs(t.y - y) < 24);
    const show = a.ahead && a.x > -20 && a.x < w + 20 && y > 50 && y < h - 50 && !clash;
    tag.hidden = !show;
    if (!show) continue;
    taken.push({ x, y, half });
    seen.add(a.id);
    tag.className = a.below ? "below" : "";
    tag.style.transform = `translate(${x}px,${y}px) translate(-50%,-50%)`;
  }
  for (const [id, tag] of tags) if (!seen.has(id)) tag.hidden = true;
}

function readout(hit, x, y) {
  const tip = byId("stageTip");
  view.hover(hit?.kind === "segment" ? hit.i : -1);
  tip.hidden = !hit;
  if (!hit) return;
  const a = view.live(), rows = hit.kind === "vein"
    ? [["Width", plain(a.veinWidth, 2) + " mm"], ["Pressure", plain(a.frame.pressure[2], 1) + " mmHg"]]
    : [["Width", plain(a.diam[hit.i], 2) + " mm"], ["Pressure", plain(a.pressure[hit.i], 1) + " mmHg"], ["Squeeze", plain(100 * a.active[hit.i], 0) + "% of full"], ["Valve ahead", hit.i + 1 < a.valve.length && (a.valve[hit.i + 1] > 0.5 ? "open" : "shut")]];
  tip.innerHTML = `<b>${hit.kind === "vein" ? "Vein" : `Segment ${hit.i + 1} of ${a.diam.length}`}</b>` + rows.filter((r) => r[1]).map(([k, v]) => `<div><span>${k}</span>${escapeHtml(v)}</div>`).join("");
  const box = byId("viewport");
  tip.style.transform = `translate(${clamp(x + 16, 8, box.clientWidth - 180)}px,${clamp(y + 16, 8, box.clientHeight - 120)}px)`;
}

export function startStage() {
  if (matchMedia("(pointer: coarse)").matches) byId("stageHint").textContent = "Drag sideways to turn it. Pinch to zoom.";
  renderStageButtons();
  load3d().then((k) => {
    kit = k;
    const canvas = byId("vessel3d");
    canvas.hidden = false;
    byId("vessels").hidden = true;
    byId("viewport").classList.remove("flat");
    view = k.createVesselView(canvas, { ...STAGE, onDraw: placeLabels });
    let pointer = null, down = false;
    canvas.addEventListener("pointerdown", (e) => {
      down = true;
      canvas.focus({ preventScroll: true });
      if (e.pointerType === "mouse") readout(null);
    });
    view.stage.controls.addEventListener("start", () => {
      view.stage.touched = true;
      byId("stageHint").hidden = true;
    });
    addEventListener("pointerup", () => (down = false));
    canvas.addEventListener("pointermove", (e) => {
      if (down || pointer) return;
      pointer = requestAnimationFrame(() => {
        pointer = null;
        const b = canvas.getBoundingClientRect();
        readout(view.pick(e.clientX - b.left, e.clientY - b.top), e.clientX - b.left, e.clientY - b.top);
      });
    });
    canvas.addEventListener("click", (e) => {
      const b = canvas.getBoundingClientRect();
      readout(view.pick(e.clientX - b.left, e.clientY - b.top), e.clientX - b.left, e.clientY - b.top);
    });
    canvas.addEventListener("pointerleave", () => readout(null));
    canvas.addEventListener("keydown", turnKeys(() => view.stage, () => view.goTo("overview")));
    canvas.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      goFlat();
    });
    byId("zoomIn").onclick = () => view.stage.zoom(1.25);
    byId("zoomOut").onclick = () => view.stage.zoom(0.8);
    byId("picture").onclick = () => savePicture();
    view.set({ look: state.look, colour: state.colour, fat: state.fat });
    shownResult = null;
    paintVessel();
    renderStageButtons();
  }).catch(goFlat);
}
function goFlat() {
  view = null;
  failed = true;
  byId("vessel3d").hidden = byId("labels").hidden = byId("stageTip").hidden = byId("stageHint").hidden = true;
  byId("vessels").hidden = false;
  byId("viewport").classList.add("flat");
  byId("stageKey").textContent = "";
  byId("stageNote").textContent = "This browser cannot draw 3D, so the flat view is shown.";
  if (state.look === "whole") state.look = "cut";
  renderStageButtons();
  paintVessel();
}
async function savePicture() {
  const blob = await (await fetch(view.picture())).blob();
  download("Lymvia-vessel.png", blob, "image/png");
}

/** Show the current moment. Called on every animation frame while playing. */
export function paintVessel() {
  const r = state.result;
  if (!r?.frames) return;
  if (view) {
    if (shownResult !== r) {
      shownResult = r;
      const parts = deviceParts(r.p);
      view.setResult(r, parts);
      if (!view.views().includes(state.viewpoint)) state.viewpoint = "overview";
      renderStageButtons();
      if (parts.some((x) => x.missing)) loadMeshes(r.p.design).then(() => {
        shownResult = null;
        paintVessel();
      }).catch(() => {});
    }
    return view.show(state.time);
  }
  if (!failed) return; // still loading
  const canvas = byId("vessels"), frame = r.frames[Math.min(r.frames.length - 1, Math.floor(state.time / r.dt))];
  if (frame.chain) return drawChain(canvas, r, frame, state.look === "dye" ? "camera" : "cut");
  canvas.style.height = "";
  canvas.width = 1680;
  canvas.height = 644;
  drawVessels(canvasContext(canvas), r, frame);
}
