import { PI, clamp } from "./math.js";
import { deviceContact } from "./contact.js";

export function referenceWallPressure(e) {
  return 17.5063042 * (Math.exp(21.16 * (e - 1)) - 0.001 / (e * e * e) + 0.05);
}

export function makeWall(e) {
  const t = Math.sqrt(1.17 / e.stretch);
  const n = e.dl * t;
  const a = e.inflation;
  const i = [];
  const s = a.length ? Math.max(n, a.at(-1)[1] * t) : n;
  function o(t, n) {
    if (!n) {
      return referenceWallPressure(t);
    }
    const a = n[1] / e.dl;
    return n[0] + referenceWallPressure(t / a) - referenceWallPressure(1);
  }
  if (a.length) {
    const n = a[0];
    const s = a.at(-1);
    for (let e = 1; e < 700; e++) {
      const a = e / 700;
      i.push([
        n[0] + referenceWallPressure(0.91 * a) - referenceWallPressure(0.91),
        n[1] * t * a,
      ]);
    }
    for (const [e, n] of a) {
      i.push([e, n * t]);
    }
    for (let n = 1; n <= 300; n++) {
      const a = 1 + n / 1e3;
      i.push([o((a * s[1]) / e.dl, s), s[1] * t * a]);
    }
  } else {
    for (let e = 1; e <= 1400; e++) {
      i.push([referenceWallPressure(e / 1e3), (n * e) / 1e3]);
    }
  }
  return function (t) {
    const n = t / e.stiff;
    let a = 0;
    let o = i.length - 1;
    for (; o - a > 1;) {
      const e = (a + o) >> 1;
      if (i[e][0] > n) {
        o = e;
      } else {
        a = e;
      }
    }
    const [r, l] = i[a];
    const [c, d] = i[o];
    const m = (d - l) / (c - r);
    return [clamp(l + (n - r) * m, 1e-4, 2 * s), m / e.stiff];
  };
}

const veinShape = (e, pressure) => 0.5 + Math.atan((pressure - e.v50) / e.vwidth) / PI;

/** Inside width (mm) of the fully open vein. A bench curve sets it in place of the typed-in width. */
export function veinWidth(e) {
  const last = e.veinInflation?.at(-1);
  return last ? last[1] / veinShape(e, last[0]) : e.dv;
}

/**
 * Vein width (mm) and its slope at a pressure across the wall. Straight lines join bench points. Beyond
 * either end the built-in curve carries on, scaled in width to pass through the last measured point.
 */
export function veinDiameter(e, t) {
  const n = (t - e.v50) / e.vwidth;
  const rows = e.veinInflation;
  if (rows?.length) {
    const end = t <= rows[0][0] ? rows[0] : t >= rows.at(-1)[0] ? rows.at(-1) : null;
    if (end) {
      const full = end[1] / veinShape(e, end[0]);
      return [full * veinShape(e, t), full / (PI * e.vwidth * (1 + n * n))];
    }
    let lo = 0, hi = rows.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (rows[mid][0] > t) hi = mid;
      else lo = mid;
    }
    const slope = (rows[hi][1] - rows[lo][1]) / (rows[hi][0] - rows[lo][0]);
    return [rows[lo][1] + slope * (t - rows[lo][0]), slope];
  }
  return [
    e.dv * (0.5 + Math.atan(n) / PI),
    e.dv / (PI * e.vwidth * (1 + n * n)),
  ];
}

export function poiseuille(e, t, n) {
  return (128 * e * 0.001 * t) / (133.322 * PI * Math.pow(n, 4));
}

export function pulse(e, t, n) {
  const a = ((((e * t) / 60) % 1) + 1) % 1;
  return a >= n ? 0 : Math.sin((PI * a) / n) ** 2;
}

export function simulate(e, t = 0.05, n = 120, a = 120) {
  const i = makeWall(e);
  const s = deviceContact(e);
  const o = (function (e) {
    const t = e.height;
    return {
      lymph: e.pin + 0.736 * t * e.column,
      vein: e.pout + 0.78 * t,
      downstream: e.lymphOut + 0.736 * t * e.column,
    };
  })(e);
  const r = e.tissue + e.local;
  const l = e.mode !== "vein";
  const c = e.mode !== "lymph";
  const d = l && c;
  const m = (e.length * e.stretch) / 1.17;
  const p = (15 * e.stretch) / 1.17;
  const h = [(PI * m) / 4, (PI * m) / 4, (PI * p) / 4];
  const f = [];
  let g = 0;
  let v = 0;
  let y = 0;
  let b = 0;
  let w = 1 / 0;
  let A = 0;
  let P = 0;
  let L = 0;
  let T = 0;
  let E = 1 / 0;
  let D = -1 / 0;
  let j = 1 / 0;
  let R = 0;
  let H = 0;
  let N = -1 / 0;
  let F = false;
  const O = [0, 0, 0, 0, 0];
  const V = [o.lymph, o.lymph, o.vein];
  const I = [0, 0, 0];
  const $ = [0, 0, 0];
  const B = [0, 0, 0];
  const q = [0, 0, 0];
  const z = [l, l, c];
  const U = (t) => poiseuille(e.lymphMu, m / 2, t);
  function _(t, n) {
    for (let a = 0; a < 3; a++) {
      if (!z[a]) {
        q[a] = 0;
        B[a] = 1;
        $[a] = a === 2 ? e.dv : e.dl;
        continue;
      }
      const [s, o] = a === 2 ? veinDiameter(e, t[a] - n[a]) : i(t[a] - n[a]);
      $[a] = s;
      q[a] = h[a] * s * s;
      B[a] = 2 * h[a] * s * o;
    }
  }
  _(V, [r, r, r]);
  for (let J = 0; J < 3; J++) {
    I[J] = q[J];
  }
  const W = Math.round((a + n) / t);
  const G = Math.round(a / t);
  for (let Y = 0; Y < W; Y++) {
    const K = (Y - G + 1) * t;
    const Q = e.amp * pulse(K, e.rate, 0.31);
    const X = e.amp * pulse(K - (0.12 * 60) / e.rate, e.rate, 0.31);
    const Z = e.motion * pulse(K, e.motionRate, 0.4);
    const ee =
      e.motion * pulse(K - (0.06 * 60) / e.motionRate, e.motionRate, 0.4);
    const te = e.breath * Math.sin((2 * PI * K) / 5);
    const ne = r + 0.65 * ee;
    const ae = [r + Z + Q, r + ee + X, ne];
    const ie = o.vein - te;
    const se = o.vein + e.venousDrop;
    const oe = o.downstream - te;
    const re = U($[0]);
    const le = U($[1]);
    const ce = poiseuille(e.veinMu, p / 2, $[2]);
    const de = d ? (Math.min($[1], $[2]) * e.opening) / 100 : l ? $[1] : $[2];
    const me = e.device ? s.bore : de;
    if (me <= 0 || (e.device && s.invalid)) {
      return {
        invalid: true,
        contact: s,
      };
    }
    const ue = poiseuille(l ? e.lymphMu : e.veinMu, e.throatLength, me);
    const pe = l ? 1 / (e.feed + re + 0.15) : 0;
    const he = l ? 1 / (re + le + 0.15) : 0;
    const fe = l ? 1 / (le + ue + (d ? ce : 0.6)) : 0;
    const ge = c && e.mode !== "end" ? 1 / (ce + 0.8) : 0;
    const ve = c ? 1 / (ce + e.runoff + (l ? 0 : ue)) : 0;
    const ye = e.leak / 100;
    const be = d ? e.terminal / 100 : ye;
    let we;
    let xe;
    let ke;
    let Me;
    let Ce;
    let Se;
    let Ae;
    let Pe;
    const Le = [0, 0, 0];
    function Te(e) {
      _(e, ae);
      const n = d ? e[2] : oe;
      Se = pe * (o.lymph >= e[0] ? 1 : ye);
      Ae = he * (e[0] >= e[1] ? 1 : ye);
      Pe = fe * (e[1] >= n ? 1 : be);
      we = Se * (o.lymph - e[0]);
      xe = Ae * (e[0] - e[1]);
      ke = Pe * (e[1] - n);
      Me = ge * (se - e[2]);
      Ce = ve * (e[2] - ie);
      Le[0] = q[0] - I[0] + t * (xe - we);
      Le[1] = q[1] - I[1] + t * (ke - xe);
      Le[2] = q[2] - I[2] + t * (Ce - Me - (d ? ke : 0));
      return Math.max(...Le.map(Math.abs));
    }
    let Ee = Te(V);
    for (let Ue = 0; Ue < 40 && Ee > 1e-8; Ue++) {
      const _e = B[0] + t * (Se + Ae);
      const We = B[2] + t * (ge + ve + (d ? Pe : 0));
      const Ge = t * Ae;
      const Je = d ? t * Pe : 0;
      const Ye = B[1] + t * (Ae + Pe) - (Ge * Ge) / _e - (Je * Je) / We;
      const Ke = (-Le[1] - (Ge * Le[0]) / _e - (Je * Le[2]) / We) / Ye;
      const Qe = (Ge * Ke - Le[0]) / _e;
      const Xe = (Je * Ke - Le[2]) / We;
      let Ze;
      let et;
      let tt = 1;
      do {
        Ze = [V[0] + tt * Qe, V[1] + tt * Ke, V[2] + tt * Xe];
        et = Te(Ze);
        tt *= 0.5;
      } while (et >= Ee && tt > 1e-8);
      for (let nt = 0; nt < 3; nt++) {
        V[nt] = Ze[nt];
      }
      Ee = et;
    }
    if (!Number.isFinite(Ee) || Ee > 1e-5) {
      F = true;
      break;
    }
    for (let at = 0; at < 3; at++) {
      I[at] = q[at];
    }
    if (Y < G) {
      continue;
    }
    g += Math.abs(Le[0]) + Math.abs(Le[1]) + Math.abs(Le[2]);
    v = Math.max(v, Ee);
    const De = l ? ke : Ce;
    const je = l ? V[1] : V[2];
    const Re = d ? V[2] : l ? oe : ie;
    const He = je - Re;
    const Ne =
      (32 * (l ? e.lymphMu : e.veinMu) * 0.001 * Math.abs(De)) / (PI * me ** 3);
    const Fe = (0.133322 * Math.abs(He) * PI * me * me) / 4;
    const Oe = l ? r + ee : ne;
    const Ve = 0.133322 * Oe * e.projected;
    const Ie =
      e.device && s.normal != null
        ? ((s.normal + (Ve * e.transfer) / 100) / s.area) * e.peakFactor
        : null;
    const $e = je - Oe;
    const Be = (0.133322 * $e * (l ? $[1] / e.tl : $[2] / e.tv)) / 2;
    const qe = V[1] - ae[1];
    if (l) {
      const it = e.inflation.length
        ? [e.inflation[0][0], e.inflation.at(-1)[0]]
        : [0, 18.388975];
      if (
        [qe, V[0] - ae[0]].some(
          (t) => t / e.stiff < it[0] || t / e.stiff > it[1],
        )
      ) {
        y++;
      }
    }
    A += De * t;
    P += Math.max(0, De) * t;
    L += Math.max(0, -De) * t;
    T = Math.max(T, Math.abs(De));
    E = Math.min(E, He);
    D = Math.max(D, He);
    b = Math.max(b, $e);
    w = Math.min(w, $e);
    j = Math.min(j, me);
    R = Math.max(R, Ne);
    H = Math.max(H, Fe);
    N = Math.max(N, Be);
    const ze = [we, xe, ke, Me, Ce];
    for (let st = 0; st < 5; st++) {
      O[st] += ze[st] * t;
    }
    f.push({
      t: K,
      q: De,
      dp: He,
      tm: $e,
      bore: me,
      thrust: Fe,
      shear: Ne,
      hoop: Be,
      upstream: je,
      sink: Re,
      passive: qe,
      ext: l ? ee : 0.65 * ee,
      external: Oe,
      outsideForce: Ve,
      interfacePeak: Ie,
      intrinsic: X,
      resp: te,
      diam: $.slice(),
      pressure: V.slice(),
      flux: ze,
      track: O.slice(),
    });
  }
  return F
    ? {
        fail: true,
      }
    : {
        p: e,
        frames: f,
        dt: t,
        seconds: n,
        contact: s,
        mean: (60 * A) / n,
        forward: (60 * P) / n,
        back: (60 * L) / n,
        peak: T,
        lo: E,
        hi: D,
        minD: j,
        maxThrust: H,
        maxShear: R,
        maxHoop: N,
        lowTM: w,
        peakTM: b,
        maxOutside: Math.max(...f.map((e) => e.outsideForce)),
        maxContact:
          f[0].interfacePeak == null
            ? null
            : Math.max(...f.map((e) => e.interfacePeak)),
        mass: g,
        peakResidual: v,
        extrapolate: y / f.length,
        b: o,
      };
}
