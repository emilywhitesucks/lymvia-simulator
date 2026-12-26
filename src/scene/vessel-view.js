/** The live 3D vessel. Every width, valve and particle position comes from the solver's frames. */
import {
  BackSide, Color, CylinderGeometry, Fog, Group, HalfFloatType, IcosahedronGeometry, InstancedMesh, LatheGeometry, Matrix4, Mesh,
  MeshPhysicalMaterial, MeshStandardMaterial, NeutralToneMapping, NoToneMapping, Object3D, Plane, PointLight, Quaternion, ShaderMaterial, TorusGeometry, Vector2, Vector3, WebGLRenderTarget,
} from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { PI, clamp } from "../engine/math.js";
import { along, bulge, layout, lymphRadii, readFrame, segmentCount, travel, veinRadii } from "./anatomy.js";
import { DEVICE_COLORS, Tube, Valve, blend, materials, partToMesh, rgb } from "./parts.js";
import { Stage } from "./stage.js";

const TISSUE = {
  rest: rgb("#e39c8a"), squeezed: rgb("#b3132f"), lining: rgb("#d98476"), liningSqueezed: rgb("#b83e48"), cut: rgb("#f3c3b0"), cutSqueezed: rgb("#d8384e"),
  vein: rgb("#5366c4"), veinLining: rgb("#6d7fd6"), veinCut: rgb("#aab5ee"),
};
/** Low to high pressure. One hue, light to dark. */
export const PRESSURE_RAMP = ["#fbeaf4", "#e3a0d0", "#a744a0", "#54145f"];
const ramp = PRESSURE_RAMP.map(rgb);
const pressureColor = (k) => {
  const x = clamp(k, 0, 1) * 3, i = Math.min(2, Math.floor(x));
  return blend(ramp[i], ramp[i + 1], x - i);
};
/** Blood runs far faster than lymph. It is slowed by this much so the eye can follow it. */
const BLOOD_SLOWED = 0.2;
/** The wedge faces the viewer and a little upward. */
const FACING = -0.5;

/** A lumpy ball. Fat grows in lobules, not in perfect spheres. */
function lobule() {
  const g = new IcosahedronGeometry(1, 5), p = g.attributes.position, v = new Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const bump = 1 + 0.05 * Math.sin(3.1 * v.x + 1.3) * Math.sin(3.7 * v.y) + 0.035 * Math.sin(5.3 * v.z + 2.1 * v.x);
    p.setXYZ(i, v.x * bump, v.y * bump, v.z * bump);
  }
  g.computeVertexNormals();
  return mergeSmooth(g);
}
/** Icosahedra repeat every corner. Average the copies so the ball shades smoothly. */
function mergeSmooth(g) {
  g.deleteAttribute("uv");
  g.deleteAttribute("normal");
  const merged = mergeVertices(g, 1e-4);
  merged.computeVertexNormals();
  return merged;
}

export function createVesselView(canvas, { background, dark, calm, onDraw }) {
  const stage = new Stage(canvas, { background, calm, onDraw });
  const { scene, renderer, camera } = stage;
  renderer.localClippingEnabled = true;
  const world = new Group();
  scene.add(world);
  scene.fog = new Fog(background, 40, 90);
  const mats = materials();
  const glass = new MeshPhysicalMaterial({ color: "#7fd8c0", roughness: 0.6, transparent: true, opacity: 0.08, depthWrite: false });
  // Dye glows brightest where you look through the most of it, which is the middle of the tube.
  const glow = new ShaderMaterial({
    vertexColors: true,
    vertexShader: "varying vec3 tint; varying vec3 n; varying vec3 v; void main() { tint = color; vec4 p = modelViewMatrix * vec4(position, 1.0); n = normalMatrix * normal; v = -p.xyz; gl_Position = projectionMatrix * p; }",
    fragmentShader: "varying vec3 tint; varying vec3 n; varying vec3 v; void main() { float depth = abs(dot(normalize(n), normalize(v))); gl_FragColor = vec4(tint * (0.1 + 1.1 * pow(depth, 1.6)), 1.0); }",
  });
  const lamp = new PointLight("#ffe2cf", 0, 9, 1.4); // carried by the camera inside the vessel
  scene.add(lamp);
  const half = new Plane(new Vector3(0, 0, -1), 0);

  const now = { look: "cut", colour: "muscle", fat: true, wedge: 0, hover: -1, valves: [], moved: 0 };
  let result = null, plan = null, build = null, live = null, time = 0, composer = null, bloom = null, device = [];

  // --- dye camera: a glow pass, made only when first used
  function useComposer() {
    if (composer) return;
    const size = renderer.getDrawingBufferSize(new Vector2());
    composer = new EffectComposer(renderer, new WebGLRenderTarget(size.x, size.y, { type: HalfFloatType, samples: 4 }));
    bloom = new UnrealBloomPass(size, 0.36, 0.5, 0.35);
    composer.addPass(new RenderPass(scene, camera));
    composer.addPass(bloom);
    composer.addPass(new OutputPass());
  }
  stage.onResize = (w, h) => {
    composer?.setPixelRatio(stage.quality);
    composer?.setSize(w, h);
  };
  stage.draw = () => (now.look === "dye" ? composer.render() : renderer.render(scene, camera));

  // --- building the scene for a layout
  function clear() {
    world.traverse((o) => o.geometry?.dispose());
    world.clear();
  }
  function rebuild() {
    clear();
    const p = result.p;
    build = { valves: [], radii: [], veinR: [] };
    if (plan.lymph) {
      build.lymph = new Tube(plan.lymph, { outer: mats.skin, lining: mats.lining, edge: mats.edge });
      build.core = new Tube(plan.lymph, { outer: glow, lining: glow, edge: glow }, 28);
      world.add(build.lymph, build.core);
      for (let i = 0; i <= plan.n; i++) {
        if (i === plan.n && plan.joined) continue; // the join has no valve of its own
        const v = new Valve(mats.leaf);
        build.valves.push(v);
        world.add(v);
      }
      now.valves = [];
    }
    if (plan.vein) {
      const skin = mats.skin.clone(), lining = mats.lining.clone(), edge = mats.edge.clone();
      if (p.mode === "side") for (const m of [skin, lining, edge]) hole(m);
      build.vein = new Tube(plan.vein, { outer: skin, lining, edge }, 72);
      world.add(build.vein);
    }
    addCells(p);
    addFat();
    if (plan.joined && !p.device) addStitches();
    addDevice();
    if (p.garment > 0) addGarment(p);
    build.glassy = null;
    applyLook();
  }

  /** Cut the vein wall where the lymph vessel enters its side. */
  const opening = { value: new Vector3() };
  function hole(material) {
    material.onBeforeCompile = (shader) => {
      shader.uniforms.opening = opening;
      shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vSpot;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvSpot = position;");
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vSpot;\nuniform vec3 opening;")
        .replace("#include <clipping_planes_fragment>", "#include <clipping_planes_fragment>\nif (vSpot.y > 0.0 && length(vec2(vSpot.x - opening.x, vSpot.z)) < opening.z) discard;");
    };
    material.customProgramCacheKey = () => "side-opening";
  }

  function addCells() {
    let seed = 11;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    if (plan.lymph) {
      const span = plan.lymph.u.at(-1) - plan.lymph.u[0], count = Math.min(420, Math.round(34 * span));
      build.cells = Array.from({ length: count }, (_, k) => {
        const rho = 0.86 * Math.sqrt(random());
        return { u: plan.lymph.u[0] + (span * (k + random())) / count, rho, angle: random() * 2 * PI, lane: 2 * (1 - rho * rho), size: 0.55 + random() * 0.75, tint: 0 };
      });
      build.crossed = plan.joined ? Array.from({ length: 90 }, () => ({ x: null })) : [];
      build.nextCrossed = 0;
      build.cellMesh = new InstancedMesh(new IcosahedronGeometry(0.062, 2), new MeshStandardMaterial({ roughness: 0.4, emissive: "#1f6b52", emissiveIntensity: 0.45 }), count + build.crossed.length);
      build.cellMesh.frustumCulled = false;
      world.add(build.cellMesh);
    }
    if (plan.vein) {
      const x0 = plan.vein.x[0], span = plan.vein.x.at(-1) - x0, count = Math.round(17 * span);
      const disc = new LatheGeometry([[0, -0.012], [0.05, -0.016], [0.1, -0.035], [0.13, -0.03], [0.145, 0], [0.13, 0.03], [0.1, 0.035], [0.05, 0.016], [0, 0.012]].map((q) => new Vector2(...q)), 20);
      build.blood = Array.from({ length: count }, (_, k) => {
        const rho = 0.84 * Math.sqrt(random());
        return { x: x0 + (span * (k + random())) / count, rho, angle: random() * 2 * PI, lane: 2 * (1 - rho * rho), spin: random() * 6, tilt: random() * 3 };
      });
      build.bloodMesh = new InstancedMesh(disc, new MeshPhysicalMaterial({ color: "#b3202f", roughness: 0.4, clearcoat: 0.4, emissive: "#5a0d16", emissiveIntensity: 0.4 }), count);
      build.bloodMesh.frustumCulled = false;
      world.add(build.bloodMesh);
    }
  }

  /** Fat lobules around the vessels. Those between you and the vessel shrink away, so the view stays clear from any side. */
  function addFat() {
    let seed = 5;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const p = result.p, list = [];
    const around = (line, reach, density, keep = () => true) => {
      const length = line.frames.length * line.step, count = Math.round(length * density);
      for (let k = 0; k < count; k++) {
        const f = line.frames[Math.floor(random() * line.frames.length)], a = random() * 2 * PI;
        const size = 0.2 + random() ** 1.7 * 0.3, d = reach + size * 0.8 + 0.16 + random() ** 1.6 * 1.25;
        const dir = f.front.map((v, i) => v * Math.cos(a) + f.side[i] * Math.sin(a)), at = f.at.map((v, i) => v + dir[i] * d);
        if (keep(at, size)) list.push({ axis: f.at, dir, d, size, squash: 0.75 + random() * 0.4, turn: random() * 6, shown: 1, tone: random() });
      }
    };
    const lymphR = (p.dl * plan.scale) / 2, veinR = (p.dv * plan.scale) / 2;
    const clearOf = (line, reach) => (at, size) => line.frames.every((f, i) => i % 4 || Math.hypot(at[0] - f.at[0], at[1] - f.at[1], at[2] - f.at[2]) > reach + size * 0.9);
    if (plan.lymph) around(plan.lymph, lymphR, 44, plan.vein ? clearOf(plan.vein, veinR) : undefined);
    if (plan.vein) around(plan.vein, veinR, 46, plan.lymph ? clearOf(plan.lymph, lymphR) : undefined);
    build.fat = list;
    build.fatMesh = new InstancedMesh(lobule(), new MeshPhysicalMaterial({ roughness: 0.55, sheen: 0.5, sheenColor: "#fff3c9", emissive: "#7a5416", emissiveIntensity: 0.32 }), list.length);
    build.fatMesh.frustumCulled = false;
    build.fatMesh.receiveShadow = true;
    const pale = new Color("#f6dc93"), deep = new Color("#d9a54e");
    list.forEach((l, i) => build.fatMesh.setColorAt(i, pale.clone().lerp(deep, clamp(l.tone * 0.5 + (l.d - 1) * 0.28, 0, 1))));
    world.add(build.fatMesh);
  }

  function addStitches() {
    const count = 9, mesh = new InstancedMesh(new TorusGeometry(0.15, 0.02, 8, 18), new MeshStandardMaterial({ color: "#1b2450", roughness: 0.35 }), count);
    mesh.frustumCulled = false;
    build.stitches = mesh;
    world.add(mesh);
  }
  function addGarment(p) {
    const length = plan.size[0] + 2, r = Math.max(plan.size[1] / 2, 1.2) + 2.3 - 0.012 * p.garment;
    const sleeve = new Mesh(new CylinderGeometry(r, r, length, 72, 1, true), new MeshStandardMaterial({ color: "#3e7f86", roughness: 0.95, side: BackSide, bumpMap: mats.skin.bumpMap, bumpScale: 3 }));
    sleeve.rotation.z = PI / 2;
    sleeve.position.set(...plan.centre);
    build.sleeve = sleeve;
    world.add(sleeve);
  }
  function addDevice() {
    build.device = null;
    if (!result.p.device || !device.length) return;
    const g = new Group();
    for (const item of device) {
      const material = new MeshPhysicalMaterial({ color: DEVICE_COLORS[item.role] ?? "#5b7391", metalness: item.role === "inner" ? 0.3 : 0.1, roughness: 0.32, clearcoat: 0.3 });
      const mesh = partToMesh(item, material);
      mesh.userData.outside = item.role !== "inner";
      g.add(mesh);
    }
    const j = plan.join;
    g.scale.setScalar(plan.scale);
    if (j.along === "y") {
      g.rotation.x = PI / 2; // part axis runs down toward the vein
    } else g.rotation.y = PI / 2;
    g.position.set(...j.device, 0);
    build.device = g;
    world.add(g);
  }

  function applyLook() {
    const dye = now.look === "dye";
    if (dye) useComposer();
    scene.background = new Color(dye ? dark : background);
    renderer.toneMapping = dye ? NoToneMapping : NeutralToneMapping;
    scene.fog.color.set(dye ? dark : background);
    scene.environmentIntensity = dye ? 0.05 : 0.3;
    stage.key.intensity = dye ? 0.12 : 2.1;
    stage.rim.intensity = dye ? 0.25 : 1.5;
    if (!build) return;
    if (build.core) {
      build.core.visible = dye;
      build.lymph.outer.material = dye ? glass : mats.skin;
      build.lymph.lining.visible = !dye;
      for (const e of [...build.lymph.edges, ...build.lymph.ends]) e.material = dye ? glass : mats.edge;
      build.cellMesh.visible = !dye || plan.joined; // past the join, dye shows as bright specks
      build.cellMesh.material.emissive.set(dye ? "#5dffb4" : "#1f6b52");
      build.cellMesh.material.emissiveIntensity = dye ? 1 : 0.45;
    }
    if (build.bloodMesh) build.bloodMesh.visible = !dye; // the dye camera only sees dye
    for (const v of build.valves) v.visible = !dye;
    build.fatMesh.visible = now.fat && !dye;
    if (build.sleeve) build.sleeve.visible = !dye;
    if (build.device) for (const m of build.device.children) m.material.clippingPlanes = now.look === "cut" && m.userData.outside ? [half] : null;
  }

  // --- one moment in time
  const dummy = new Object3D(), matrix = new Matrix4();
  function shapeVessel() {
    const p = result.p, a = live, dye = now.look === "dye", pressures = now.colour === "pressure";
    const range = build.range ??= pressureRange();
    const support = p.device ? Math.max(a.bore, ...device.filter((d) => d.role === "inner").map((d) => d.od || 0)) : a.bore;
    const wedge = dye ? 0 : now.wedge;
    if (plan.lymph) {
      const { u } = plan.lymph, radii = lymphRadii(plan, a.diam, support, build.radii), n = plan.n;
      const wallRest = Math.max(0.055, p.tl * plan.scale * 0.8);
      const rest = p.dl;
      const seg = (j) => clamp(Math.floor(u[j]), 0, n - 1);
      build.lymph.shape(radii, (j) => {
        const i = seg(j); // the wall keeps its volume, so it thickens as the vessel narrows
        return wallRest * clamp(rest / Math.max(a.diam[i], 0.05), 0.8, 2.6);
      }, wedge, FACING, (j) => {
        const i = seg(j), f = u[j] - i, inSegment = u[j] >= 0 && u[j] <= n;
        const lit = now.hover === i && inSegment ? 1.22 : 1;
        if (pressures) {
          const c = pressureColor((a.pressure[i] - range[0]) / (range[1] - range[0])).map((v) => v * lit);
          return [c, c, blend(c, TISSUE.cut, 0.4)];
        }
        // Muscle is sparse at the valves, so the colour change sits between them.
        const k = inSegment ? a.active[i] * (0.25 + 0.75 * bulge(f)) : 0;
        return [blend(TISSUE.rest, TISSUE.squeezed, k).map((v) => v * lit), blend(TISSUE.lining, TISSUE.liningSqueezed, k).map((v) => v * lit), blend(TISSUE.cut, TISSUE.cutSqueezed, k)];
      });
      if (dye)
        build.core.shape(radii.map((r) => r * 0.9), 0.01, 0, FACING, (j) => {
          const i = seg(j), b = clamp((a.diam[i] / rest) ** 2, 0.05, 1.15);
          const c = [0.3 * b * b, 1.05 * b * b, 0.62 * b * b];
          return [c, c, c];
        });
      build.valves.forEach((v, i) => {
        const start = (clamp(i, 0, n) - u[0]) / (u[1] - u[0]);
        v.shape(plan.lymph, radii, start, now.valves[i] ?? 1, clamp(p.leak * 0.09, 0, 0.3));
      });
      const endR = radii.at(-1) + 0.05;
      opening.value.set(plan.join?.x ?? 0, 0, endR - 0.03);
    }
    if (plan.vein) {
      const radii = veinRadii(plan, p, a.veinWidth, support, build.veinR);
      const pinked = [TISSUE.vein, TISSUE.veinLining, TISSUE.veinCut];
      build.vein.shape(radii, Math.max(0.075, p.tv * plan.scale * 0.8), dye ? 1.6 : wedge, FACING, () => pinked);
    }
    if (build.stitches) {
      const j = plan.join, r = (plan.lymph ? build.radii.at(-1) : 0.5) + 0.07;
      for (let k = 0; k < 9; k++) {
        const angle = (k / 9) * 2 * PI + 0.35, c = Math.cos(angle), s = Math.sin(angle);
        // Each loop lies in the plane of the vessel axis and its own radius, so it bridges the seam.
        const axis = j.along === "y" ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0);
        const out = j.along === "y" ? new Vector3(c, 0, s) : new Vector3(0, s, c);
        const at = j.along === "y" ? new Vector3(j.x + out.x * r, Math.sqrt(Math.max(0.01, (j.y + 0.07) ** 2 - (out.z * r) ** 2)), out.z * r) : new Vector3(j.x, out.y * r, out.z * r);
        // Leave out loops that would hang in the air where the wall has been opened.
        const around = Math.atan2(-at.y, at.z), off = Math.abs(((around - FACING + 3 * PI) % (2 * PI)) - PI);
        const keep = off > wedge / 2 - 0.05 ? 1 : 0;
        matrix.makeBasis(axis, out, new Vector3().crossVectors(axis, out)).scale(new Vector3(keep, keep, keep)).setPosition(at);
        build.stitches.setMatrixAt(k, matrix);
      }
      build.stitches.instanceMatrix.needsUpdate = true;
    }
    if (build.device) build.device.visible = true;
  }

  function pressureRange() {
    let lo = Infinity, hi = -Infinity;
    for (let k = 0; k < result.frames.length; k += 5) for (const v of readFrame(result, result.frames[k]).pressure) {
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
    return [Math.floor(lo), Math.max(Math.floor(lo) + 1, Math.ceil(hi))];
  }

  const CELL = new Color("#8ff0c8"), BACKWARD = new Color("#ff8a1f"), mixColor = new Color();
  /** Send a copy of a cell into the vein. The oldest copy is reused. */
  function release(cell) {
    const c = build.crossed[(build.nextCrossed = (build.nextCrossed + 1) % build.crossed.length)];
    Object.assign(c, { x: plan.join.x + (result.p.mode === "side" ? Math.cos(cell.angle) * cell.rho * 0.3 : 0.02), rho: cell.rho, angle: cell.angle, lane: cell.lane, size: cell.size });
  }
  function place(k, size, tint) {
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(size);
    dummy.updateMatrix();
    build.cellMesh.setMatrixAt(k, dummy.matrix);
    build.cellMesh.setColorAt(k, mixColor.copy(CELL).lerp(BACKWARD, tint));
  }
  function moveCells(then) {
    const p = result.p, a = live;
    const passed = then && a.track.map((v, i) => v - then.track[i]);
    const vein = then ? a.vein.map((v, i) => v - then.vein[i]) : [0, 0, 0, 0, 0];
    const mm = plan.cell / p.length;
    // The solver gives flow at the two ends of the vein. In between it changes evenly, and it runs faster where the vein is narrow.
    const inVein = (x) => {
      const line = plan.vein.x, k = clamp((x - line[0]) / (line.at(-1) - line[0]), 0, 1);
      const volume = p.mode === "end" ? vein[4] : vein[3] + (vein[4] - vein[3]) * k;
      return travel(volume, (2 * build.veinR[Math.round(k * (line.length - 1))]) / plan.scale, 1) * mm * BLOOD_SLOWED;
    };
    if (build.cells) {
      const u0 = plan.lymph.u[0], u1 = plan.lymph.u.at(-1), per = plan.lymph.u[1] - u0;
      build.cells.forEach((c, k) => {
        if (passed) {
          const i = clamp(Math.floor(c.u), 0, plan.n - 1), f = clamp(c.u - i, 0, 1);
          const step = clamp(travel(passed[i] * (1 - f) + passed[i + 1] * f, a.diam[i], p.length) * c.lane, -0.8, 0.8);
          c.u += step;
          c.tint += ((step < -2e-4 ? 1 : 0) - c.tint) * 0.18;
          if (c.u > u1) {
            c.u = u0 + ((c.u - u1) % (u1 - u0));
            if (plan.joined) release(c);
          } else if (c.u < u0) c.u = u1 - ((u0 - c.u) % (u1 - u0));
        }
        const index = (c.u - u0) / per, q = along(plan.lymph, index), next = Math.min(q.i + 1, build.radii.length - 1);
        const r = (build.radii[q.i] * (1 - q.k) + build.radii[next] * q.k) * c.rho * 0.92 * throat(c.u);
        const cx = Math.cos(c.angle) * r, sx = Math.sin(c.angle) * r;
        dummy.position.set(q.at[0] + q.front[0] * cx + q.side[0] * sx, q.at[1] + q.front[1] * cx + q.side[1] * sx, q.at[2] + q.front[2] * cx + q.side[2] * sx);
        place(k, c.size * clamp(build.radii[q.i] / 0.4, 0.4, 1), c.tint);
      });
      // Lymph that has crossed the join spreads into the blood stream and fades out downstream.
      build.crossed.forEach((c, k) => {
        if (c.x != null) c.x += inVein(c.x + 0.01) * c.lane;
        const gone = c.x == null ? 1 : clamp((c.x - plan.join.x) / 4.6, -0.2, 1);
        if (gone >= 1 || gone <= -0.2) c.x = null;
        else {
          const spread = clamp((c.x - plan.join.x) / 1.6, 0, 1), side = p.mode === "side", r = build.veinR[0] * c.rho * 0.9;
          const top = side ? plan.join.y * 0.8 * (1 - spread) : 0;
          dummy.position.set(c.x, top + Math.sin(c.angle) * r * (side ? spread : 1), Math.cos(c.angle) * r * (side ? 0.3 + 0.7 * spread : 1));
        }
        place(build.cells.length + k, c.x == null ? 0 : c.size * Math.min(1, 3 * (1 - gone)), 0);
      });
      build.cellMesh.instanceMatrix.needsUpdate = build.cellMesh.instanceColor.needsUpdate = true;
    }
    if (build.blood) {
      const { x } = plan.vein, x0 = x[0], span = x.at(-1) - x0;
      build.blood.forEach((c, k) => {
        const step = inVein(c.x) * c.lane;
        c.x = x0 + (((c.x - x0 + step) % span) + span) % span;
        c.spin += step * 2;
        const j = Math.round(((c.x - x0) / span) * (x.length - 1)), r = build.veinR[j] * c.rho * 0.92;
        dummy.position.set(c.x, Math.sin(c.angle) * r, Math.cos(c.angle) * r);
        dummy.rotation.set(c.tilt, c.spin, c.angle);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        build.bloodMesh.setMatrixAt(k, dummy.matrix);
      });
      build.bloodMesh.instanceMatrix.needsUpdate = true;
    }
  }

  /** Cells funnel between the leaflets just past each valve. */
  function throat(u) {
    const f = u - Math.floor(u + 0.06);
    return u > plan.n + 0.3 || u < -0.1 ? 1 : 1 - 0.42 * Math.exp(-(((f - 0.17) / 0.13) ** 2));
  }

  const toCamera = new Vector3(), quat = new Quaternion();
  function placeFat() {
    if (!build?.fatMesh.visible) return;
    const press = live ? clamp(live.squeeze / 40, 0, 0.35) : 0;
    build.fat.forEach((l, i) => {
      toCamera.set(camera.position.x - l.axis[0], camera.position.y - l.axis[1], camera.position.z - l.axis[2]).normalize();
      const front = l.dir[0] * toCamera.x + l.dir[1] * toCamera.y + l.dir[2] * toCamera.z;
      const show = clamp((-0.12 - front) / 0.22, 0, 1), d = l.d - press * (l.d - 0.4) * 0.5;
      dummy.position.set(l.axis[0] + l.dir[0] * d, l.axis[1] + l.dir[1] * d, l.axis[2] + l.dir[2] * d);
      dummy.quaternion.copy(quat.setFromAxisAngle(toCamera.set(...l.dir), l.turn));
      dummy.scale.set(l.size * show, l.size * show * l.squash, l.size * show);
      dummy.updateMatrix();
      build.fatMesh.setMatrixAt(i, dummy.matrix);
    });
    build.fatMesh.instanceMatrix.needsUpdate = true;
  }

  let lastDraw = 0;
  stage.beforeDraw = (t) => {
    if (!build) return;
    const dt = Math.min(0.1, (t - (lastDraw || t)) / 1000);
    lastDraw = t;
    // Opening and closing the wall is animated, so it is clear what was removed.
    const goal = now.look === "cut" && now.view !== "inside" ? 2.2 : 0;
    lamp.position.copy(camera.position);
    lamp.intensity = now.view === "inside" && now.look !== "dye" ? 1.6 : 0;
    if (Math.abs(goal - now.wedge) > 0.004) {
      now.wedge = calm ? goal : now.wedge + (goal - now.wedge) * (1 - Math.exp(-dt * 7 - 0.02));
      if (Math.abs(goal - now.wedge) <= 0.004) now.wedge = goal;
      now.dirty = true;
      stage.invalidate();
    }
    if (live) {
      live.valve.forEach((open, i) => {
        const was = now.valves[i] ?? open;
        const next = calm || now.jumped ? open : was + (open - was) * (1 - Math.exp(-dt * 16));
        if (Math.abs(next - was) > 1e-3) {
          now.dirty = true;
          stage.invalidate();
        }
        now.valves[i] = next;
      });
      now.jumped = false;
      if (now.dirty) {
        shapeVessel();
        moveCells(now.then);
        now.then = null;
        now.dirty = false;
      }
    }
    placeFat();
  };

  // --- camera positions
  const narrow = () => camera.aspect < 1.15;
  const overview = () => {
    const theta = narrow() ? -0.95 : -0.34, phi = narrow() ? 1.12 : 1.2;
    // The near end looks larger, so aim a little toward it to centre the picture.
    const target = [plan.centre[0] - 0.035 * plan.size[0], plan.centre[1], plan.centre[2]];
    return { target, theta, phi, distance: stage.fit(plan.size, theta, phi, narrow() ? 1.12 : 1.1) };
  };
  const spot = (u) => along(plan.lymph, (u - plan.lymph.u[0]) / (plan.lymph.u[1] - plan.lymph.u[0]));
  const VIEWS = {
    overview,
    valve: () => {
      const q = spot(Math.min(plan.n - 1, Math.ceil(plan.n / 2)) + 0.12);
      return { target: q.at, theta: -0.3, phi: 1.2, distance: narrow() ? 5.4 : 4.1 };
    },
    inside: () => {
      if (!plan.lymph) return { target: [-3, 0, 0], theta: -PI / 2, phi: PI / 2, distance: 2.4 };
      const q = spot(1.35), e = spot(1.95);
      const back = new Vector3(q.at[0] - e.at[0], q.at[1] - e.at[1], q.at[2] - e.at[2]), l = back.length();
      return { target: e.at, theta: Math.atan2(back.x, back.z), phi: Math.acos(back.y / l), distance: l };
    },
    end: () => {
      const size = plan.size;
      return { target: plan.centre, theta: 1.12, phi: 1.2, distance: stage.fit([size[0] * 0.8, size[1], size[2]], 1.12, 1.2, 1.1) };
    },
    join: () => ({ target: [plan.join.x, plan.join.y, 0], theta: -0.35, phi: 1.12, distance: narrow() ? 7.5 : 5.8 }),
  };

  return {
    kind: "3d",
    stage,
    /** New solution. Keeps the camera unless the layout changes. */
    setResult(r, parts = []) {
      const n = segmentCount(r), p = r.p;
      const key = [p.mode, n, p.dl, p.dv, p.length, p.device, p.garment, p.engine].join();
      const changed = key !== now.key || JSON.stringify(parts.map((x) => [x.role, x.x, x.y, x.z, x.spin, x.m, x.mesh.length, x.od])) !== now.partsKey;
      result = r;
      device = parts;
      if (changed) {
        const sameShape = now.shape === p.mode + n + p.device;
        plan = layout(p, n, Math.max(0, ...parts.filter((x) => x.role === "inner" || x.role === "outer").map((x) => x.length + 2 * Math.abs(x.z || 0))));
        now.key = key;
        now.partsKey = JSON.stringify(parts.map((x) => [x.role, x.x, x.y, x.z, x.spin, x.m, x.mesh.length, x.od]));
        now.shape = p.mode + n + p.device;
        rebuild();
        if (!sameShape) {
          stage.touched = false;
          stage.home = overview;
          stage.goTo(overview, true);
        }
      } else build.range = null;
      now.jumped = true;
      now.dirty = true;
      stage.invalidate();
    },
    /** Show a moment, in seconds. Cells drift only for short forward steps. */
    show(t) {
      if (!result) return;
      const at = clamp(t / result.dt, 0, result.frames.length - 1), i = Math.floor(at), k = at - i;
      const f = result.frames[i], g = result.frames[Math.min(i + 1, result.frames.length - 1)];
      const a = readFrame(result, f), b = readFrame(result, g), mix = (x, y) => x.map((v, j) => v + (y[j] - v) * k);
      const next = {
        diam: mix(a.diam, b.diam), pressure: mix(a.pressure, b.pressure), active: mix(a.active, b.active), track: mix(a.track, b.track), vein: mix(a.vein, b.vein),
        valve: a.valve, bore: f.bore + (g.bore - f.bore) * k, veinWidth: f.diam[2] + (g.diam[2] - f.diam[2]) * k, squeeze: f.ext ?? 0, rate: f.rate ?? 60 * f.q, frame: f,
      };
      const step = t - time;
      if (live && live.track.length === next.track.length && step > 0 && step < 2) now.then ??= live;
      else {
        now.then = null;
        now.jumped = true;
      }
      live = next;
      time = t;
      now.dirty = true;
      stage.invalidate();
    },
    set(options) {
      Object.assign(now, options);
      if (options.look || options.fat != null) applyLook();
      now.dirty = true;
      stage.invalidate();
    },
    views: () => ["overview", ...(plan.lymph ? ["valve", "inside"] : ["inside"]), "end", ...(plan.joined || result.p.device ? ["join"] : [])],
    goTo(name) {
      stage.touched = name !== "overview";
      now.view = name;
      now.dirty = true;
      stage.goTo(VIEWS[name]);
    },
    range: () => (build ? (build.range ??= pressureRange()) : [0, 1]),
    exaggeration: () => plan.stretch,
    /** Label positions in page pixels. */
    anchors() {
      if (!plan || !live) return [];
      const list = [], put = (id, at, extra) => list.push({ id, ...stage.project(at), ...extra });
      if (plan.lymph) {
        const u = plan.lymph.u, n = plan.n, lift = (q, r) => [q.at[0] - q.side[0] * r, q.at[1] - q.side[1] * r, q.at[2]];
        const middle = Math.min(n - 1, Math.ceil(n / 2));
        put("fill", lift(spot(u[0]), 0.62));
        put("valve", lift(spot(middle + 0.12), -(live.diam[middle] * plan.scale) / 2 - 0.12), { below: true, open: live.valve[middle] > 0.5, number: middle + 1 });
        const m = Math.max(0, middle - 2);
        put("muscle", lift(spot(m + 0.5), (live.diam[m] * plan.scale) / 2 + 0.12), { active: live.active[m] });
        if (!plan.joined) put("out", lift(spot(u.at(-1)), 0.62));
      }
      if (plan.vein) put("vein", [plan.vein.x.at(-1) - 0.7, -build.veinR.at(-1) - 0.1, 0], { below: true });
      if (plan.joined || result.p.device) put("join", [plan.join.x + (plan.join.along === "y" ? (live.bore * plan.scale) / 2 : 0), plan.join.y + (plan.join.along === "y" ? 0.15 : (live.bore * plan.scale) / 2 + 0.15), 0], { bore: live.bore, right: plan.join.along === "y" });
      return list;
    },
    /** Nearest segment to a pointer position, or null. */
    pick(x, y) {
      if (!plan || !live) return null;
      let best = null;
      const test = (at, radius, hit) => {
        const s = stage.project(at);
        if (!s.ahead) return;
        const reach = (radius * canvas.clientHeight) / (2 * Math.tan((camera.fov * PI) / 360) * s.depth), d = Math.hypot(s.x - x, s.y - y);
        if (d < reach * 1.15 + 4 && (!best || d / reach < best.score)) best = { ...hit, score: d / reach };
      };
      if (plan.lymph) for (let j = 0; j < plan.lymph.u.length; j += 3) {
        const u = plan.lymph.u[j];
        if (u >= 0 && u <= plan.n) test(plan.lymph.frames[j].at, build.radii[j], { kind: "segment", i: Math.min(plan.n - 1, Math.floor(u)) });
      }
      if (plan.vein) for (let j = 0; j < plan.vein.x.length; j += 3) test(plan.vein.frames[j].at, build.veinR[j], { kind: "vein" });
      return best;
    },
    hover(i) {
      if (now.hover === i) return;
      now.hover = i;
      now.dirty = true;
      stage.invalidate();
    },
    live: () => live,
    /** Draw now and return a picture. */
    picture() {
      stage.beforeDraw(performance.now());
      stage.draw();
      return canvas.toDataURL("image/png");
    },
  };
}
