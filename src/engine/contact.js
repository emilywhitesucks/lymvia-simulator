import { PI, interpolate } from "./math.js";

export function seriesContact(e, t, n, a) {
  const i = (function (e, t) {
    let n = 0;
    let a = 0;
    let i = 0;
    const s = (e.device && e.design ? e.design.parts : []).map((e) => {
      let s;
      let o;
      if (e.role === "liner") {
        a += e.thick;
        s = e.thick / (1e3 * e.E);
        o = 0.001;
      } else if (e.role === "spring") {
        s = (4 * t * e.length ** 3) / (1e3 * e.E * e.width * e.thick ** 3);
        o = (6 * t * e.length) / (1e3 * e.width * e.thick ** 2);
      } else {
        const t = (e.od + e.id) / 4;
        const n = (e.od - e.id) / 2;
        s = (t * t) / (1e3 * e.E * n);
        o = t / (1e3 * n);
        if (e.role === "inner") {
          i += s;
        }
      }
      n += s;
      return {
        C: s,
        S: o,
      };
    });
    return {
      compliance: n,
      liner: a,
      inner: i,
      details: s,
    };
  })(e, t);
  const s = (e.clip - e.od) / 2 - i.liner;
  const o = Math.max(0, 1 - s / n);
  const r = e.compression.length > 0 && a === e.fixture;
  const l = (t) => (r ? interpolate(e.compression, 100 * t) : e.modulus * t);
  let c = o;
  let d = o ? l(o) : 0;
  if (i.compliance > 0 && o > 0 && e.loading === "gap") {
    const t = (e) => n * (e - o) + i.compliance * l(e);
    let a = r ? e.compression[0][0] / 100 : 0;
    let s = r ? Math.min(o, e.compression.at(-1)[0] / 100) : o;
    if (a > s || t(a) > 1e-10 || t(s) < -1e-10) {
      d = null;
      c = null;
    } else {
      for (let e = 0; e < 52; e++) {
        const e = (a + s) / 2;
        if (t(e) < 0) {
          a = e;
        } else {
          s = e;
        }
      }
      c = (a + s) / 2;
      d = l(c);
    }
  }
  const m = e.loading === "force" ? e.force / t : d;
  const u = e.od - 2 * e.support - 2 * i.inner * (m ?? 0);
  return {
    gap: s,
    strain: c,
    fromCurve: r,
    q: m,
    bore: u,
    el: i,
    nominal: o,
    invalid: s <= 0 || u <= 0,
  };
}

export function screenDevice(e) {
  const t = e.contact;
  const n = e.p;
  const a = n.device && n.design ? n.design.parts : [];
  const i = [];
  const s = [];
  const o = a.map((n, a) => {
    const o = e.maxContact == null ? null : e.maxContact * t.el.details[a].S;
    if (o != null && o >= n.yieldMPa) {
      i.push(n.name + " reaches yield proxy");
    }
    if (n.grade === "hdpe") {
      s.push("HDPE grade excludes implants");
    }
    if (
      t.mean != null &&
      t.el.details[a].C * t.mean >
        0.1 *
          (n.role === "spring"
            ? n.length
            : n.role === "liner"
              ? n.thick
              : n.id / 2)
    ) {
      s.push("Large component deflection");
    }
    return o;
  });
  const r = t.stack === n.fixture;
  const l =
    n.device && r && e.maxContact != null && n.crush != null
      ? e.maxContact / n.crush
      : null;
  if (l >= 1) {
    i.push("Compression endpoint reached");
  }
  if (r && t.testFailure && Math.max(n.pull, t.tensile || 0) >= t.testFailure) {
    i.push("Axial endpoint reached");
  }
  if (n.device && r && n.pullout && n.pull >= n.pullout) {
    i.push("Pullout endpoint reached");
  }
  if (r && n.fatigue && n.cycles >= n.fatigue) {
    i.push("Cycle endpoint reached");
  }
  if (e.extrapolate > 0.001) {
    s.push("Pressure curve extrapolated");
  }
  if (n.device && t.gap > t.wall) {
    s.push("Loose gap");
  }
  if (n.device && t.strain >= 0.6) {
    s.push("Large tissue compression");
  }
  if (n.device && n.od > (n.mode === "vein" ? n.dv : n.dl)) {
    s.push("Support exceeds reference lumen");
  }
  if (n.device && t.mean == null) {
    s.push("Compression outside measured range");
  }
  return {
    stress: o,
    ratio: l,
    notes: s,
    checks: i,
    summary:
      i.join(" · ") ||
      (l == null
        ? n.device
          ? "No matched pressure limit"
          : "No device"
        : "Below entered pressure limit"),
  };
}

export function deviceContact(e) {
  const t =
    e.stack === "auto"
      ? e.mode === "end"
        ? "both"
        : e.mode === "vein"
          ? "vein"
          : "lymph"
      : e.stack;
  const n = (t === "vein" ? 0 : e.tl) + (t === "lymph" ? 0 : e.tv);
  const a = (PI * e.od * e.width * e.coverage) / 100;
  const {
    gap: i,
    strain: s,
    invalid: o,
    fromCurve: r,
    q: l,
    bore: c,
    el: m,
    nominal: p,
  } = seriesContact(e, a, n, t);
  const h = e.device ? (o ? null : l) : 0;
  return {
    stack: t,
    wall: n,
    gap: i,
    strain: s,
    area: a,
    invalid: o,
    mean: h,
    peak: h == null ? null : h * e.peakFactor,
    normal: h == null ? null : h * a,
    fromCurve: r,
    testFailure: e.tear ?? (e.uts && e.area ? e.uts * e.area * 1e3 : null),
    tensile: interpolate(e.tensile, 100 * (e.stretch - 1)),
    bore: c,
    el: m,
    nominal: p,
    forceAtLimit: e.crush == null ? null : (e.crush * a) / e.peakFactor,
  };
}
