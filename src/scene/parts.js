/** Building blocks for the vessel view: tube walls, valve leaflets, textures and device parts. */
import {
  BufferAttribute, BufferGeometry, CanvasTexture, Color, DoubleSide, Group, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace,
} from "three";
import { toCreasedNormals } from "three/addons/utils/BufferGeometryUtils.js";
import { PI, clamp } from "../engine/math.js";
import { along } from "./anatomy.js";

export function blend(a, b, k) {
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
}

/** A rectangular patch of (nu + 1) by (nv + 1) points whose shape is rewritten every frame. */
export class Patch extends Mesh {
  constructor(nu, nv, material, flip = false) {
    const count = (nu + 1) * (nv + 1), geometry = new BufferGeometry(), index = [];
    for (let i = 0; i < nu; i++)
      for (let j = 0; j < nv; j++) {
        const a = i * (nv + 1) + j, b = a + nv + 1;
        if (flip) index.push(a, a + 1, b, b, a + 1, b + 1);
        else index.push(a, b, a + 1, b, b + 1, a + 1);
      }
    geometry.setIndex(index);
    for (const [name, size] of [["position", 3], ["normal", 3], ["color", 3], ["uv", 2]])
      geometry.setAttribute(name, new BufferAttribute(new Float32Array(count * size), size));
    super(geometry, material);
    this.nv = nv;
    this.frustumCulled = false; // the shape changes, so a stored bounding sphere would be wrong
    const at = geometry.attributes;
    [this.p, this.n, this.c, this.t] = [at.position.array, at.normal.array, at.color.array, at.uv.array];
  }
  set(i, j, x, y, z, nx, ny, nz, color, u, v) {
    const k = i * (this.nv + 1) + j, a = 3 * k;
    this.p[a] = x; this.p[a + 1] = y; this.p[a + 2] = z;
    this.n[a] = nx; this.n[a + 1] = ny; this.n[a + 2] = nz;
    this.c[a] = color[0]; this.c[a + 1] = color[1]; this.c[a + 2] = color[2];
    this.t[2 * k] = u; this.t[2 * k + 1] = v;
  }
  done() {
    for (const name of ["position", "normal", "color", "uv"]) this.geometry.attributes[name].needsUpdate = true;
  }
}

/**
 * A tube with real wall thickness. A wedge can be left out so you can look inside.
 * Built from an outer skin, an inner lining, two cut edges and two end rings.
 */
export class Tube extends Group {
  constructor(line, { outer, lining, edge }, around = 56) {
    super();
    const rows = line.frames.length - 1;
    this.line = line;
    this.around = around;
    // Corner order must match the normals, or two-sided materials light the wrong face.
    this.outer = new Patch(rows, around, outer, true);
    this.lining = new Patch(rows, around, lining);
    this.edges = [new Patch(rows, 1, edge, true), new Patch(rows, 1, edge)];
    this.ends = [new Patch(1, around, edge, true), new Patch(1, around, edge)];
    this.add(this.outer, this.lining, ...this.edges, ...this.ends);
    this.outer.castShadow = this.outer.receiveShadow = this.lining.receiveShadow = true;
  }
  /** wedge: opening angle in radians. facing: direction of its middle. paint(j) gives [outer, lining, edge] colours. */
  shape(radii, wall, wedge, facing, paint) {
    const { line, around } = this, last = line.frames.length - 1;
    const from = facing + wedge / 2, span = 2 * PI - wedge;
    const cos = [], sin = [];
    for (let j = 0; j <= around; j++) {
      cos[j] = Math.cos(from + (span * j) / around);
      sin[j] = Math.sin(from + (span * j) / around);
    }
    for (let i = 0; i <= last; i++) {
      const { at, tangent: t, front: f, side: s } = line.frames[i];
      const r = radii[i], w = typeof wall === "function" ? wall(i) : wall, R = r + w;
      const slope = (radii[Math.min(last, i + 1)] - radii[Math.max(0, i - 1)]) / (line.step * (i && i < last ? 2 : 1));
      const flat = 1 / Math.hypot(1, slope), [skin, inside, cut] = paint(i);
      for (let j = 0; j <= around; j++) {
        const dx = f[0] * cos[j] + s[0] * sin[j], dy = f[1] * cos[j] + s[1] * sin[j], dz = f[2] * cos[j] + s[2] * sin[j];
        const nx = (dx - t[0] * slope) * flat, ny = (dy - t[1] * slope) * flat, nz = (dz - t[2] * slope) * flat;
        const u = ((from + (span * j) / around) / PI) * 2, v = i * line.step * 0.7;
        this.outer.set(i, j, at[0] + dx * R, at[1] + dy * R, at[2] + dz * R, nx, ny, nz, skin, u, v);
        this.lining.set(i, j, at[0] + dx * r, at[1] + dy * r, at[2] + dz * r, -nx, -ny, -nz, inside, u, v);
        if (i === 0 || i === last) {
          const cap = this.ends[i ? 1 : 0], d = i ? 1 : -1;
          cap.set(0, j, at[0] + dx * r, at[1] + dy * r, at[2] + dz * r, t[0] * d, t[1] * d, t[2] * d, cut, 0, 0);
          cap.set(1, j, at[0] + dx * R, at[1] + dy * R, at[2] + dz * R, t[0] * d, t[1] * d, t[2] * d, cut, 0, 0);
        }
      }
      for (let k = 0; k < 2; k++) {
        const j = k * around, d = k ? 1 : -1;
        const dx = f[0] * cos[j] + s[0] * sin[j], dy = f[1] * cos[j] + s[1] * sin[j], dz = f[2] * cos[j] + s[2] * sin[j];
        const nx = d * (-f[0] * sin[j] + s[0] * cos[j]), ny = d * (-f[1] * sin[j] + s[1] * cos[j]), nz = d * (-f[2] * sin[j] + s[2] * cos[j]);
        this.edges[k].set(i, 0, at[0] + dx * r, at[1] + dy * r, at[2] + dz * r, nx, ny, nz, cut, 0, 0);
        this.edges[k].set(i, 1, at[0] + dx * R, at[1] + dy * R, at[2] + dz * R, nx, ny, nz, cut, 0, 0);
      }
    }
    for (const e of this.edges) e.visible = wedge > 0.01;
    for (const part of this.children) part.done();
  }
}

/** Pink where it leaves the wall, pale and thin at the free edge. */
const LEAF = Array.from({ length: 9 }, (_, j) => blend(new Color("#dc8f7e").toArray(), new Color("#fff1dc").toArray(), Math.min(1, j / 5)));

/** Two leaflets rooted on the wall in a curve. Their free edges meet when the valve is shut. */
export class Valve extends Group {
  constructor(material) {
    super();
    this.leaves = [1, -1].map(() => new Patch(18, 8, material));
    this.add(...this.leaves);
    for (const leaf of this.leaves) leaf.castShadow = leaf.receiveShadow = true;
  }
  /** start: sample index of the root. open: 0 shut to 1 open. gap: slit left by a valve that cannot shut. */
  shape(line, radii, start, open, gap) {
    const last = line.frames.length - 1;
    const radius = (index) => {
      const i = clamp(Math.floor(index), 0, last - 1), k = clamp(index - i, 0, 1);
      return radii[i] * (1 - k) + radii[i + 1] * k;
    };
    const size = clamp(1.7 * radius(start), 0.16, 0.95) / line.step;
    const tip = along(line, start + size), tipR = radius(start + size) * 0.985;
    const spread = tipR * Math.max(gap, 0.66 * open);
    this.leaves.forEach((leaf, n) => {
      const side = n ? -1 : 1;
      for (let i = 0; i <= 18; i++) {
        const u = i / 9 - 1, angle = (PI / 2) * (1 - u) * side, index = start + size * 0.86 * Math.abs(u) ** 1.7;
        const root = along(line, index), R = radius(index) * 0.995;
        const c = Math.cos(angle) * R, s = Math.sin(angle) * R;
        const round = Math.sqrt(Math.max(0, 1 - u * u)), reach = tipR * u, off = side * spread * round;
        const ahead = (size * line.step) * (0.16 * round - 0.12);
        for (let j = 0; j <= 8; j++) {
          const v = j / 8, belly = side * Math.sin(PI * v) * round * tipR * (0.1 + 0.16 * (1 - open));
          const at = (k) => (root.at[k] + root.front[k] * c + root.side[k] * s) * (1 - v)
            + (tip.at[k] + tip.tangent[k] * ahead + tip.front[k] * reach + tip.side[k] * off) * v + tip.side[k] * belly;
          leaf.set(i, j, at(0), at(1), at(2), 0, 1, 0, LEAF[j], u, v);
        }
      }
      leaf.done();
      leaf.geometry.computeVertexNormals();
    });
  }
}

/** Streaks that wrap around the vessel at a slight angle, like smooth muscle. */
function fibres(draw) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 512;
  const g = canvas.getContext("2d");
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  draw(g, random);
  const texture = new CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.anisotropy = 8;
  return texture;
}
const streaks = (dark, light, count) => (g, random) => {
  g.fillStyle = "#fbf3f0";
  g.fillRect(0, 0, 512, 512);
  for (let k = 0; k < count; k++) {
    // u runs around the vessel, so lines along x wrap it. A slight slope gives the spiral.
    const y = random() * 512, x = random() * 512, length = 90 + random() * 230, bend = (random() - 0.5) * 22;
    g.strokeStyle = random() < 0.55 ? dark : light;
    g.globalAlpha = 0.12 + random() * 0.3;
    g.lineWidth = 1 + random() * 4;
    for (const [dx, dy] of [[0, 0], [-512, 0], [0, -512], [0, 512], [-512, 512], [-512, -512]]) {
      g.beginPath();
      g.moveTo(x + dx, y + dy);
      g.quadraticCurveTo(x + dx + length / 2, y + dy + bend, x + dx + length, y + dy + 14);
      g.stroke();
    }
  }
  g.globalAlpha = 1;
};

export function materials() {
  const muscle = fibres(streaks("#b9776a", "#ffffff", 620));
  muscle.colorSpace = SRGBColorSpace;
  const grain = fibres(streaks("#555555", "#ffffff", 620));
  const wet = { roughness: 0.5, clearcoat: 0.35, clearcoatRoughness: 0.35, vertexColors: true, side: DoubleSide };
  return {
    skin: new MeshPhysicalMaterial({ ...wet, map: muscle, bumpMap: grain, bumpScale: 1.6 }),
    lining: new MeshPhysicalMaterial({ ...wet, roughness: 0.3 }),
    edge: new MeshStandardMaterial({ roughness: 0.6, vertexColors: true, side: DoubleSide }),
    leaf: new MeshPhysicalMaterial({ vertexColors: true, roughness: 0.4, clearcoat: 0.5, clearcoatRoughness: 0.3, side: DoubleSide, transparent: true, opacity: 0.9, emissive: "#6b3f30", emissiveIntensity: 0.2 }),
  };
}

export const DEVICE_COLORS = { inner: "#e3a02f", outer: "#5b7391", liner: "#cf6f98", spring: "#9068c4" };
export const rgb = (hex) => new Color(hex).toArray();

/** Turn one placed part (from the CAD page or the manual sizes) into a mesh whose z axis is the vessel. */
export function partToMesh(item, material) {
  const source = item.mesh, axis = item.axis ?? 2, order = [(axis + 1) % 3, (axis + 2) % 3, axis];
  const m = item.m ?? 1, o = item.center || [0, 0, 0], c = Math.cos(item.spin || 0), s = Math.sin(item.spin || 0);
  const out = new Float32Array(source.length);
  for (let k = 0; k < source.length; k += 3) {
    const x = (source[k + order[0]] - o[order[0]]) * m, y = (source[k + order[1]] - o[order[1]]) * m;
    out[k] = x * c - y * s + (item.x || 0);
    out[k + 1] = x * s + y * c + (item.y || 0);
    out[k + 2] = (source[k + order[2]] - o[order[2]]) * m + (item.z || 0);
  }
  let geometry = new BufferGeometry().setAttribute("position", new BufferAttribute(out, 3));
  // Smoothing hashes every corner, so very large imports keep flat shading.
  if (out.length < 1.4e6) geometry = toCreasedNormals(geometry, 0.55);
  else geometry.computeVertexNormals();
  const mesh = new Mesh(geometry, material);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}
