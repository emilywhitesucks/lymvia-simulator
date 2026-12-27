import { EDGE_INPUTS } from "../data/fields.js";
import { PI } from "./math.js";

export function edgeValue(e, t) {
  return e.edge?.[t] ?? EDGE_INPUTS[t][3];
}

export function adjacentShear(e) {
  return Math.max(
    ...e.frames.map(
      (t) =>
        (32 *
          (e.p.mode === "vein" ? e.p.veinMu : e.p.lymphMu) *
          0.001 *
          Math.abs(t.q)) /
        (PI * t.diam[e.p.mode === "vein" ? 2 : 1] ** 3),
    ),
  );
}

/** Highest pressure and ring stress in each vessel. The original solver only reports the one it measures. */
function wallLoads(e) {
  return e.walls ?? { [e.p.mode === "vein" ? "vein" : "lymph"]: { pressure: e.peakTM, hoop: e.maxHoop } };
}

/**
 * Loads for the burst, ring and stitch tests, each as [value, whether the specimen matches].
 * An overlapped pair is burst at the join, so it is compared with the pressures on either side of the join.
 */
function benchLoads(e) {
  const p = e.p, walls = wallLoads(e), own = walls[p.fixture];
  const joined = p.mode === "side" || p.mode === "end";
  const pressure = own ? own.pressure : p.fixture === "both" && joined && walls.vein ? Math.max(e.peakTM, walls.vein.pressure) : null;
  let ring = own?.hoop ?? null;
  // An oversized support stretches the vessel it sits in, on top of the pressure.
  if (ring != null && p.ring != null && p.device && (p.mode === "vein") === (p.fixture === "vein")) {
    const edge = edgeStress(e);
    ring = edge?.ok ? ring + Math.max(0, ...edge.hoop) : null;
  }
  // The join carries whatever pulls the vessel lengthwise. A device takes that load off the stitches.
  const tension = p.pull || e.contact.tensile != null ? Math.max(p.pull, e.contact.tensile ?? 0) : null;
  return {
    burst: [pressure, pressure != null],
    ring: [ring, own != null],
    stitch: [joined && !p.device && tension != null ? tension / p.stitches : null, joined],
  };
}

/** Limits that the device screen does not check. */
const OWN_CHECKS = ["Mechanical shear tear", "Fluid shear response", "Burst pressure", "Ring stress", "Stitch load"];
/** Names of those limits this run reaches, for a matching specimen. */
export function reachedLimits(e) {
  return injuryScreen(e)
    .filter(([name, , value, limit, match]) => OWN_CHECKS.includes(name) && match && limit != null && value != null && value >= limit)
    .map(([name]) => name);
}

export function injuryScreen(e) {
  const { burst, ring, stitch } = benchLoads(e);
  const t = e.p;
  const n = e.contact;
  const a = n.stack === t.fixture;
  const i = (t.mode === "vein" ? "vein" : "lymph") === t.fixture;
  return [
    ["Local compression", "kPa", e.maxContact, t.crush, a && t.device],
    [
      "Mechanical shear tear",
      "mN",
      t.device ? edgeValue(t, "sliding") : null,
      t.transverse,
      a && t.device,
    ],
    ["Fluid shear response", "Pa", adjacentShear(e), t.fluidLimit, i],
    ["Axial pull", "mN", t.pull, n.testFailure, a],
    ["Axial stretch", "mN", n.tensile, n.testFailure, a],
    [
      "Device pullout",
      "mN",
      t.device ? t.pull : null,
      t.pullout,
      a && t.device,
    ],
    ["Wear", "cycles", t.cycles, t.fatigue, a],
    ["Burst pressure", "mmHg", burst[0], t.burst, burst[1]],
    ["Ring stress", "kPa", ring[0], t.ring == null ? null : 1e3 * t.ring, ring[1]],
    ["Stitch load", "mN", stitch[0], t.stitch, stitch[1]],
  ];
}

export function solvePentadiagonal(e, t, n, a) {
  const i = new Float64Array(e);
  const s = i.slice();
  const o = i.slice();
  const r = i.slice();
  for (let l = 0; l < e; l++) {
    if (l > 1) {
      o[l] = t / i[l - 2];
    }
    if (l > 0) {
      s[l] = (-4 * t - o[l] * s[l - 1]) / i[l - 1];
    }
    i[l] = Math.sqrt(6 * t + n[l] - s[l] ** 2 - o[l] ** 2);
    r[l] = (a[l] - s[l] * (r[l - 1] || 0) - o[l] * (r[l - 2] || 0)) / i[l];
  }
  for (let t = e - 1; t >= 0; t--) {
    r[t] =
      (r[t] -
        (t + 1 < e ? s[t + 1] * r[t + 1] : 0) -
        (t + 2 < e ? o[t + 2] * r[t + 2] : 0)) /
      i[t];
  }
  return r;
}

export function edgeStress(e, t = 1) {
  const n = e.p;
  if (!n.device) {
    return null;
  }
  const a = n.design?.parts.find((e) => e.role === "inner");
  const i = n.mode === "vein";
  const s = (e) => edgeValue(n, e);
  const o = s("wallE");
  const r = i ? n.tv : n.tl;
  const l =
    s("freeID") ||
    e.frames.map((e) => e.diam[i ? 2 : 1]).sort((e, t) => e - t)[
      Math.floor(e.frames.length / 2)
    ];
  const c = l / 2;
  const d = a?.length || n.width;
  const m = (n.od - l) / 2;
  const u = a ? e.contact.el.inner : 0;
  const p = (o * r) / c ** 2;
  const h = (o * r ** 3) / 9.57;
  const f = (h / p) ** 0.25;
  const g = u ? s("ringPct") / 100 / u : 1 / 0;
  const v = g === 1 / 0 ? 1 : 1 / (1 + p / g);
  const y = Math.min(d / 2, s("taper"));
  const b = d / 2 + 9 * f;
  const w = Math.min(3500, Math.max(160, Math.ceil((14 * b) / f))) * t;
  const x = 2 * w + 1;
  const k = b / w;
  const M = h / k ** 4;
  const C = Float64Array.from(
    {
      length: x,
    },
    (e, t) => (t - w) * k,
  );
  const S = C.map((e) => {
    const t = d / 2 - Math.abs(e);
    return t < 0 ? 0 : Math.min(g, 1e8 * p) * (y ? Math.min(1, t / y) : 1);
  });
  let A = C.map(() => 0);
  let P = true;
  if (m > 0) {
    P = false;
    for (let e = 0; e < 65; e++) {
      const e = S.map((e, t) => (A[t] < m ? e : 0));
      const t = solvePentadiagonal(
        x,
        M,
        e.map((e) => e + p),
        e.map((e) => e * m),
      );
      if (t.every((e, t) => Math.abs(e - A[t]) <= 1e-9 * Math.max(m, 1e-5))) {
        A = t;
        P = true;
        break;
      }
      A = t;
    }
  }
  const L = A.map((e) => (o * e) / c);
  const T = A.map(
    (e, t) =>
      (-o * r * ((A[t + 1] || 0) - 2 * e + (A[t - 1] || 0))) / (1.595 * k ** 2),
  );
  const E = Math.max(...T.map(Math.abs));
  const D = T.findIndex((e) => Math.abs(e) === E);
  const j = P && E ? Math.abs(C[D]) - d / 2 : null;
  return {
    ok: P && Number.isFinite(E),
    x: C,
    w: A,
    hoop: L,
    bend: T,
    peak: E,
    edgeDist: j,
    drop: m > 0 ? 100 * v : null,
    oversize: (m / c) * 100,
    D: l,
    L: d,
    taper: y,
    ell: f,
    thick: r / c > 0.2,
    rigid: !a,
    dx: k,
  };
}

export function edgeTable(e) {
  return [
    [
      "Axial coordinate (mm)",
      "Radial displacement (mm)",
      "Hoop increment (kPa)",
      "Bending surface (kPa)",
    ],
    ...Array.from(e.x, (t, n) => [t, e.w[n], e.hoop[n], e.bend[n]]),
  ];
}
