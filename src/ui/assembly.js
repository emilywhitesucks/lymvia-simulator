/** Places device parts and tissue for the 3D views, and runs the viewer on the CAD page. */
import { PART_ROLES } from "../data/materials.js";
import { PI } from "../engine/math.js";
import { loadMeshes } from "./library.js";
import { cachedBounds, meshCache, partMesh, revolve, wallProfile } from "./mesh.js";
import { STAGE, load3d } from "./load3d.js";
import { state } from "./state.js";

export const ROLE_COLORS = { inner: "#e3a02f", outer: "#5b7391", liner: "#cf6f98", spring: "#9068c4", lymph: "#f0b9a8", vein: "#7f90d8" };
export const roleSwatch = (role) => `<i style="background:${ROLE_COLORS[role]}"></i>`;

export const VIEW_MODES = { cut: "Cutaway", full: "Assembled", xray: "X-ray", apart: "Exploded", part: "Selected part" };
const VIEW_NOTES = {
  cut: "The near half of the tissue and cuff is hidden.", full: "Use Cutaway to see inside.", xray: "Everything around the support is see-through.",
  apart: "Parts are pulled apart along the vessel.", part: "Only the selected part is shown.",
};

export function sceneMarkup() {
  return `<div class="viewport assembly" id="assemblyBox"><div class="chips top left" role="group" aria-label="View">${Object.entries(VIEW_MODES).map(([k, name]) => `<button data-view="${k}">${name}</button>`).join("")}</div>
<div class="chips bottom right"><button data-action="end">End view</button><button data-action="home">Reset view</button><button data-action="out" aria-label="Zoom out">−</button><button data-action="in" aria-label="Zoom in">+</button></div>
<div class="scaleBar" aria-hidden="true"><span></span><i></i></div></div><div class="sceneLegend"></div><p class="sceneHint"></p>`;
}

/** Tissue around the join: tubes that follow the support, then taper back to the vessel's own size. */
function tissue(design, p) {
  const inner = design.parts.find((e) => e.role === "inner"), outer = design.parts.find((e) => e.role === "outer");
  const support = (inner?.od || p.od) / 2, lymphR = p.dl / 2, veinR = p.dv / 2, main = p.mode === "vein" ? veinR : lymphR;
  const longest = Math.max(inner?.length || 0, outer?.length || 0, 0.15), shift = outer?.shift || 0, half = (outer?.length || longest) / 2;
  const reach = Math.max(longest, 2 * main, outer?.od || 0, 0.35);
  const from = Math.min((inner?.shift || 0) - (inner?.length || 0) / 2, shift - half), to = Math.max((inner?.shift || 0) + (inner?.length || 0) / 2, shift + half);
  const start = from - 1.02 * reach, end = to + 1.02 * reach, list = [];
  const wall = (role, points, thickness, offset = false, opening = 0) => list.push({ role, mesh: revolve(wallProfile(points, thickness), offset, opening), wall: true });
  const lead = [[start, lymphR], [from - 0.74 * reach, lymphR], [from, support], [to, support]];
  if (p.mode === "end") {
    const over = support + p.tl;
    wall("lymph", lead, p.tl);
    wall("vein", [[from, over], [to, over], [to + 0.78 * reach, veinR], [end, veinR]], p.tv);
  } else if (p.mode === "side") {
    const surface = to + 0.21 * reach, opening = Math.min(0.91 * veinR, support), length = Math.max(0.74 * reach, 1.42 * veinR, support + p.tl + 0.07);
    wall("vein", Array.from({ length: 49 }, (_, i) => [(2 * length * i) / 48 - length, veinR]), p.tv, surface + veinR + p.tv, opening);
    wall("lymph", [...lead, [surface + p.tv, opening]], p.tl);
  } else
    wall(p.mode, [[start, main], [from - 0.74 * reach, main], [from, support], [to, support], [to + 0.74 * reach, main], [end, main]], p.mode === "vein" ? p.tv : p.tl);
  return list;
}

/** Every part of a design in place, in mm along the vessel axis. */
export function assemblyItems(design, p, mode, partIndex = 0) {
  const single = mode === "part", spread = mode === "apart";
  const outer = design.parts.find((e) => e.role === "outer"), cuff = (outer?.id || p.clip) / 2;
  const gap = 0.32 * Math.max(...design.parts.map((e) => e.length || 0.3), 0.35);
  const items = single || spread || mode === "device" ? [] : tissue(design, p);
  let next = 0;
  for (const part of single ? [design.parts[partIndex]] : design.parts) {
    const stored = meshCache.get(part.key), axis = stored ? part.axis : 2, scale = stored ? part.scale : 1;
    const mesh = stored ?? partMesh(part.role === "liner"
      ? { ...part, role: "outer", od: 2 * cuff, id: Math.max(0.001, 2 * cuff - 2 * part.thick), length: outer?.length || part.length }
      : part);
    const bounds = cachedBounds(mesh), length = bounds.span[axis] * scale;
    const z = spread ? next + length / 2 : single ? 0 : part.shift || 0;
    next += length + gap;
    const lift = part.role === "spring" && !stored ? cuff + part.thick / 2 : 0;
    items.push({
      mesh, role: part.role, axis, m: scale, z, length, od: part.od, center: (stored && !single && part.origin) || bounds.mid,
      x: single ? 0 : part.dx || 0, y: single ? 0 : (part.dy || 0) + lift, spin: ((part.spin || 0) * PI) / 180, missing: part.key && !stored, key: part.key,
    });
  }
  return items;
}

/** Device parts for the live vessel: the applied design, or rings built from the manual sizes. */
export function deviceParts(p) {
  if (!p.device) return [];
  if (p.design) return assemblyItems(p.design, p, "device");
  const ring = (role, od, id, length) => ({ mesh: partMesh({ role, od, id, length }), role, axis: 2, m: 1, od, length, center: [0, 0, 0], x: 0, y: 0, z: 0, spin: 0 });
  return [ring("inner", p.od, Math.max(0.02, p.od - 2 * p.support), p.width * 1.4), ring("outer", p.clip + 0.16, p.clip, p.width)];
}

/** One canvas is reused for the life of the page, because browsers allow only a few 3D contexts. */
let canvas = null, view = null;
export function mountScene(host, design) {
  const box = host.querySelector(".viewport"), bar = host.querySelector(".scaleBar");
  const sizeBar = () => {
    if (!view || !bar.isConnected) return;
    const perMm = view.pixelsPerMm(), wanted = 90 / perMm, base = 10 ** Math.floor(Math.log10(wanted));
    const length = ([5, 2, 1].find((k) => k * base <= wanted) ?? 1) * base;
    bar.firstElementChild.textContent = +length.toPrecision(2) + " mm";
    bar.lastElementChild.style.width = length * perMm + "px";
  };
  const draw = () => {
    if (!box.isConnected) return;
    const items = assemblyItems(design, state.params, state.viewMode, state.partIndex);
    for (const b of host.querySelectorAll("[data-view]")) {
      b.classList.toggle("active", b.dataset.view === state.viewMode);
      b.setAttribute("aria-pressed", b.dataset.view === state.viewMode);
    }
    const names = { ...PART_ROLES, lymph: "Lymph vessel", vein: "Vein" };
    host.querySelector(".sceneLegend").innerHTML = [...new Set(items.map((i) => i.role))].map((r) => `<span>${roleSwatch(r)}${names[r]}</span>`).join("");
    const loaded = items.filter((i) => i.key && !i.missing).length;
    host.querySelector(".sceneHint").textContent = [
      items.some((i) => i.missing) && "An imported mesh is missing, so a plain shape stands in for it.",
      VIEW_NOTES[state.viewMode], loaded && `${loaded} imported ${loaded > 1 ? "meshes" : "mesh"}.`, view && (matchMedia("(pointer: coarse)").matches ? "Drag sideways to turn. Pinch to zoom." : "Drag to turn. Click, then scroll to zoom."),
    ].filter(Boolean).join(" ");
    view?.show(items, state.viewMode);
    sizeBar();
  };
  load3d().then((kit) => {
    if (!box.isConnected) return;
    if (!canvas) {
      canvas = document.createElement("canvas");
      canvas.tabIndex = 0;
      canvas.setAttribute("role", "img");
      canvas.setAttribute("aria-label", "3D view of the device on the vessel. Use the arrow keys to turn it.");
      box.prepend(canvas);
      view = kit.createAssemblyView(canvas, { background: STAGE.background, calm: STAGE.calm, onDraw: () => view?.bar?.() });
      canvas.onpointerdown = () => {
        view.stage.touched = true;
        canvas.focus({ preventScroll: true });
      };
      canvas.onkeydown = turnKeys(() => view.stage, () => view.home());
    } else box.prepend(canvas);
    view.bar = sizeBar;
    draw();
  }).catch(() => {
    box.classList.add("flat");
    box.insertAdjacentHTML("afterbegin", '<p class="empty">This browser cannot draw 3D, so the preview is off. Sizes, fit and results below still work.</p>');
  });
  for (const b of host.querySelectorAll("[data-view]")) b.onclick = () => {
    state.viewMode = b.dataset.view;
    draw();
  };
  for (const b of host.querySelectorAll("[data-action]")) b.onclick = () => {
    const a = b.dataset.action;
    if (a === "home" || a === "end") view?.[a]();
    else view?.stage.zoom(a === "in" ? 1.25 : 0.8);
  };
  draw();
  if (assemblyItems(design, state.params, "device").some((i) => i.missing)) loadMeshes(design).then(draw).catch(() => {});
  return draw;
}

/** Arrow keys turn, plus and minus zoom, 0 returns to the start. */
export const turnKeys = (stage, home) => (e) => {
  const step = 0.13;
  const act = {
    ArrowLeft: () => stage().turn(-step, 0), ArrowRight: () => stage().turn(step, 0), ArrowUp: () => stage().turn(0, -step), ArrowDown: () => stage().turn(0, step),
    "+": () => stage().zoom(1.15), "=": () => stage().zoom(1.15), "-": () => stage().zoom(0.87), 0: home,
  }[e.key];
  if (!act || e.metaKey || e.ctrlKey) return;
  e.preventDefault();
  act();
};

/** Start the CAD view from its first position, for a newly opened design. */
export const resetView = () => view?.stage && (view.stage.touched = false);
