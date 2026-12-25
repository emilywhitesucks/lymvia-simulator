import { PI } from "../engine/math.js";

export const meshCache = new Map();

export function readCad(e) {
  return new Promise((t, n) => {
    const a = new Worker("importer.js?v=" + IMPORTER_VERSION);
    const i = (e, i) => {
      clearTimeout(s);
      a.terminate();
      if (e) {
        n(Error(e));
      } else {
        t(i);
      }
    };
    const s = setTimeout(
      () => i("Conversion timed out. Try an STL or a simpler body."),
      6e4,
    );
    a.onmessage = (e) => i(e.data.error, e.data);
    a.onerror = () =>
      i("CAD reader failed. Try exporting a single part to STL.");
    a.postMessage(e);
  });
}

export function meshBounds(e) {
  const t = [1 / 0, 1 / 0, 1 / 0];
  const n = t.map((e) => -e);
  for (let a = 0; a < e.length; a++) {
    let i = a % 3;
    t[i] = Math.min(t[i], e[a]);
    n[i] = Math.max(n[i], e[a]);
  }
  return {
    span: t.map((e, t) => n[t] - e),
    mid: t.map((e, t) => (e + n[t]) / 2),
  };
}

export function axesFor(e) {
  return [(e + 1) % 3, (e + 2) % 3, e];
}

export function measurePart(e, t, n = false) {
  const { span: a, mid: i } = meshBounds(t);
  if (n) {
    e.axis = [2, 1, 0].sort(
      (e, t) =>
        Math.abs(a[(e + 1) % 3] - a[(e + 2) % 3]) -
        Math.abs(a[(t + 1) % 3] - a[(t + 2) % 3]),
    )[0];
  }
  const [s, o, r] = axesFor(e.axis);
  const l = e.origin || i;
  const c = (t) => Math.max(1e-6, +(t * e.scale).toFixed(6));
  e.span = a.map((t) => +(t * e.scale).toFixed(6));
  if (e.role === "liner" || e.role === "spring") {
    const [t, n, i] = a.slice().sort((e, t) => e - t);
    e.thick = c(t);
    e.width = c(n);
    e.length = c(i);
  } else {
    e.length = c(a[r]);
    e.od = c(Math.max(a[s], a[o]));
    let n = 1 / 0;
    for (let e = 0; e < t.length; e += 3) {
      n = Math.min(n, Math.hypot(t[e + s] - l[s], t[e + o] - l[o]));
    }
    e.id = c(2 * n);
    if (e.role === "outer" && n > 0) {
      let i = 1 / 0;
      let d = -1 / 0;
      for (let e = 0; e < t.length; e += 3) {
        if (Math.hypot(t[e + s] - l[s], t[e + o] - l[o]) <= 1.015 * n) {
          i = Math.min(i, t[e + r]);
          d = Math.max(d, t[e + r]);
        }
      }
      if (d - i > 0.1 * a[r]) {
        e.length = c(d - i);
      }
    }
  }
}

export function partMesh(e) {
  const t = [];
  const n = (e, n, a, i) => t.push(...e, ...n, ...a, ...e, ...a, ...i);
  if (["liner", "spring"].includes(e.role)) {
    const t = e.width / 2;
    const a = e.thick / 2;
    const i = e.length / 2;
    const s = (e) => [
      [-t, -a, e],
      [t, -a, e],
      [t, a, e],
      [-t, a, e],
    ];
    n(...s(-i));
    n(...s(i));
    for (let e = 0; e < 4; e++) {
      let t = (e + 1) % 4;
      n(s(-i)[e], s(-i)[t], s(i)[t], s(i)[e]);
    }
  } else {
    for (let t = 0; t < 80; t++) {
      const a = (t, n, a) => [
        (n / 2) * Math.cos((t * PI) / 40),
        (n / 2) * Math.sin((t * PI) / 40),
        (a * e.length) / 2,
      ];
      for (const i of [e.od, e.id]) {
        n(a(t, i, 1), a(t + 1, i, 1), a(t + 1, i, -1), a(t, i, -1));
      }
      for (const i of [-1, 1]) {
        n(a(t, e.od, i), a(t + 1, e.od, i), a(t + 1, e.id, i), a(t, e.id, i));
      }
    }
  }
  return t;
}

export function exampleCoil() {
  const e = ["# mm · illustrative wire only"];
  const t = 384;
  const n = 16;
  for (let a = 0; a <= t; a++) {
    const i = (2 * PI * 6 * a) / t;
    for (let s = 0; s < n; s++) {
      const o = (2 * PI * s) / n;
      const r = 0.24 + 0.02 * Math.cos(o);
      e.push(
        "v " +
          [
            r * Math.cos(i),
            r * Math.sin(i),
            (0.81 * a) / t + 0.02 * Math.sin(o),
          ]
            .map((e) => e.toFixed(7))
            .join(" "),
      );
      if (a) {
        let t = (a - 1) * n + s + 1;
        let i = (a - 1) * n + ((s + 1) % n) + 1;
        e.push("f " + [t, i, i + n, t + n].join(" "));
      }
    }
  }
  for (let a = 0; a < 2; a++) {
    e.push(
      "f " +
        Array.from(
          {
            length: n,
          },
          (e, i) => (a ? t * n + i + 1 : n - i),
        ).join(" "),
    );
  }
  return new File(
    [
      [
        ...e.filter((e) => !e.startsWith("f ")),
        ...e.filter((e) => e.startsWith("f ")),
      ].join("\n"),
    ],
    "Example-coil.obj",
    {
      type: "text/plain",
    },
  );
}

export const boundsCache = new WeakMap();

export function cachedBounds(e) {
  if (!boundsCache.has(e)) {
    boundsCache.set(e, meshBounds(e));
  }
  return boundsCache.get(e);
}

export function revolve(e, t = false, n = 0) {
  const a = [];
  const i = (e, n) => {
    const [a, i] = e;
    const s = (2 * n * PI) / 112;
    const o = i * Math.cos(s);
    const r = i * Math.sin(s);
    return t ? [o, a, t + r] : [o, r, a];
  };
  for (let s = 1; s < e.length; s++) {
    const o = e[s - 1];
    const r = e[s];
    for (let e = 0; e < 112; e++) {
      const s = i(o, e);
      const l = i(o, e + 1);
      const c = i(r, e + 1);
      const d = i(r, e);
      if (!(
        t &&
        s[2] < t &&
        Math.hypot((s[0] + l[0]) / 2, (o[0] + r[0]) / 2) < n
      )) {
        a.push(...s, ...l, ...c, ...s, ...c, ...d);
      }
    }
  }
  return new Float32Array(a);
}

export function wallProfile(e, t) {
  const n = [e[0]];
  for (let t = 1; t < e.length; t++) {
    const [a, i] = e[t - 1];
    const [s, o] = e[t];
    const r = i === o ? 1 : 20;
    for (let e = 1; e <= r; e++) {
      const t = e / r;
      n.push([a + (s - a) * t, i + (o - i) * t * t * (3 - 2 * t)]);
    }
  }
  return [...n, ...n.map(([e, n]) => [e, n + t]).reverse(), n[0]];
}

export const MAX_TRIANGLES = 9e5;
