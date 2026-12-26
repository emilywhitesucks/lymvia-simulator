import { PI, clamp } from "../engine/math.js";
import { fmt } from "./dom.js";

export const LYMPH_COLOR = "#00806b";

export const VEIN_COLOR = "#3159c4";

export const INK = "#173747";

export const WARN_COLOR = "#b95227";

export function canvasContext(e, t = 840) {
  const n = e.getContext("2d");
  n.setTransform(e.width / t, 0, 0, e.width / t, 0, 0);
  return n;
}

export function drawText(e, t, n, a, i = INK, s = 15, o = "left", r = 550) {
  e.fillStyle = i;
  e.font = r + " " + s + "px \"Atkinson Hyperlegible Next\", system-ui, sans-serif";
  e.textAlign = o;
  e.textBaseline = "middle";
  e.fillText(t, n, a);
}

export function drawLine(e, t, n, a = 1) {
  e.beginPath();
  for (const [n, a] of t) {
    e.lineTo(n, a);
  }
  e.lineWidth = a;
  e.strokeStyle = n;
  e.stroke();
}

export function drawDot(e, t, n, a, i) {
  e.beginPath();
  e.arc(t, n, a, 0, 2 * PI);
  e.fillStyle = i;
  e.fill();
}

export function drawGrid(e, t, n) {
  e.fillStyle = "#f7fbfc";
  e.fillRect(0, 0, t, n);
  for (let a = 12; a < t; a += 21) {
    for (let t = 12; t < n; t += 21) {
      drawDot(e, a, t, 0.7, "#dce8e9");
    }
  }
}

export const VESSEL_SHADES = {
  lymph: [
    "#087265",
    "#54bc9e",
    "#a9e5d2",
    "#ddfbef",
    "#8fd8c1",
    "#409f8a",
    "#146754",
  ],
  vein: [
    "#345998",
    "#7699d9",
    "#bed6ff",
    "#edf6ff",
    "#a2c2f3",
    "#668bc8",
    "#345799",
  ],
};

export function drawTube(e, t, n, a) {
  const i = VESSEL_SHADES[n];
  const s = (e, t) => [
    e.x - Math.sin(e.rot) * e.r * t,
    e.y + Math.cos(e.rot) * e.r * t,
  ];
  function o(n, a, i) {
    e.beginPath();
    for (const a of t) {
      e.lineTo(...s(a, n));
    }
    for (let n = t.length - 1; n >= 0; n--) {
      e.lineTo(...s(t[n], a));
    }
    e.closePath();
    e.fillStyle = i;
    e.fill();
  }
  const r = [-1, -0.95, -0.79, -0.52, 0.22, 0.76, 0.94, 1];
  for (let e = 0; e < 7; e++) {
    o(r[e], r[e + 1], i[e]);
  }
  for (let n = 0; n < 2; n++) {
    const o = n ? 1 : -1;
    for (let n = 0; n < 7; n++) {
      const i = t.map((e, t) =>
        s(
          e,
          o *
            (0.875 +
              0.07 * Math.sin(0.42 * t + 2.3 * n + a) +
              0.02 * Math.sin(0.84 * t + n)),
        ),
      );
      drawLine(e, i, n % 2 ? "#ffffff70" : "#23485930", 0.65);
    }
    drawLine(
      e,
      t.map((e) => s(e, 0.78 * o)),
      i[0],
      1.3,
    );
  }
  for (let n = 0; n < t.length - 3; n += 5) {
    const a = t[n];
    for (const t of [-1, 1]) {
      const [n, i] = s(a, 0.85 * t);
      e.save();
      e.translate(n, i);
      e.rotate(a.rot + 0.15 * t);
      e.beginPath();
      e.ellipse(0, 0, 3.8, 1.35, 0, 0, 2 * PI);
      e.fillStyle = "#133e6259";
      e.fill();
      e.restore();
    }
  }
}

export function drawValve(e, t, n) {
  const a = n > 2e-4 ? 0.48 : n < -2e-4 ? 0.18 : 0.015;
  e.save();
  e.translate(t.x, t.y);
  e.rotate(t.rot);
  for (const n of [-1, 1]) {
    const i = t.r * n;
    e.beginPath();
    e.moveTo(-14, 0.79 * i);
    e.bezierCurveTo(-7, 0.41 * i, 0, a * i, 19, a * i);
    e.quadraticCurveTo(7, i * (a + 0.25), -14, 0.79 * i);
    e.fillStyle = "#fffef4";
    e.fill();
    e.strokeStyle = "#247e76";
    e.lineWidth = 1.6;
    e.stroke();
  }
  e.restore();
}

export function drawTracers(e, t, n, a, i, s = 14) {
  const o = a < -1e-4 ? WARN_COLOR : i === "lymph" ? "#007963" : "#345eae";
  const r = Math.atan(10 * a);
  for (let l = 0; l < s; l++) {
    const c = (((0.48 * n + l / s) % 1) + 1) % 1;
    const d = t[Math.floor(c * (t.length - 1))];
    e.save();
    e.translate(d.x, d.y);
    e.rotate(d.rot);
    const m = Math.sin(4.62 * l) * d.r * 0.35;
    const p = Math.min(1, d.r / 16);
    e.scale(p, p);
    e.globalAlpha = 0.75;
    e.fillStyle = o;
    e.beginPath();
    e.ellipse(
      0,
      m,
      i === "vein" ? 5 : 3.2,
      i === "vein" ? 2.8 : 3.2,
      i === "vein" ? 0.33 : 0,
      0,
      2 * PI,
    );
    e.fill();
    if (Math.abs(a) > 0.003) {
      drawLine(
        e,
        [
          [0, m],
          [-7 * r, m],
        ],
        o + "6a",
        2.4,
      );
    }
    e.restore();
  }
}

export function drawVessels(e, t, n) {
  const a = t.p;
  const i = a.mode === "side";
  const s = a.mode === "vein";
  const o = a.mode === "lymph";
  const r = !s && !o;
  drawGrid(e, 840, 322);
  const l = i ? 105 : 159;
  const c = i ? 230 : 159;
  const d = (e) => clamp(14 + (22 * n.diam[e]) / 0.65, 13, 49);
  const m = clamp(14 + 30 * n.diam[2], 18, 54);
  const p = i ? 545 : r ? 497 : 559;
  const h = clamp(9 + 28 * n.bore, 10, 47);
  const f = (e, t, n, a = 0) => ({
    x: e,
    y: t,
    r: n,
    rot: a,
  });
  const g = (e, t, n, a) =>
    Array.from(
      {
        length: 121,
      },
      (i, s) => {
        const o = e + ((t - e) * s) / 120;
        return f(o, n, typeof a == "function" ? a(o) : a);
      },
    );
  const v = (e, t, n) => Math.exp(-(((e - t) / n) ** 2));
  if (!o) {
    const t = g(i ? 283 : s ? 28 : p, 810, c, (e) => {
      const t = s ? v(e, p, 25) : i ? 0 : v(e, p, 44);
      return m + (h - m) * t;
    });
    drawTube(e, t, "vein", 0);
    const a = i ? 60 : s ? 82 : 0;
    if (a) {
      drawTracers(e, t.slice(0, a + 1), n.track[3], n.flux[3], "vein", 11);
    }
    drawTracers(e, t.slice(a), n.track[4], n.flux[4], "vein", i ? 10 : 15);
    if (i) {
      drawText(e, "Distal venule", 282, 300, VEIN_COLOR, 15);
    }
    drawText(
      e,
      s ? "Venous outlet" : "Proximal vein",
      804,
      i ? 300 : 249,
      VEIN_COLOR,
      16,
      "right",
    );
    if (s) {
      drawText(e, "Venous inlet", 33, 249, VEIN_COLOR, 16);
    }
  }
  if (!s) {
    const t = r ? 254 : 358;
    const a = g(28, i ? 455 : r ? p : 810, l, (e) => {
      const n = 1 / (1 + Math.exp((t - e) / 12));
      let a = d(0) * (1 - n) + d(1) * n;
      a += 4 * v(e, 92, 18) + 5 * v(e, t, 20);
      if (!i) {
        a += (h - a) * v(e, p, 28);
      }
      return a;
    });
    if (i) {
      for (let e = 1; e <= 48; e++) {
        const t = (e * PI) / 96;
        a.push(
          f(
            455 + 90 * Math.sin(t),
            l + 90 * (1 - Math.cos(t)),
            d(1) + (h - d(1)) * (e / 48) ** 3,
            t,
          ),
        );
      }
      a.push(f(p, c - 0.4 * m, h, PI / 2));
    }
    drawTube(e, a, "lymph", 2);
    const s = (e) => a.findIndex((t) => t.x >= e);
    const y = s(92);
    const b = s(t);
    drawTracers(e, a.slice(0, y + 1), n.track[0], n.flux[0], "lymph", 3);
    drawTracers(e, a.slice(y, b + 1), n.track[1], n.flux[1], "lymph", 8);
    drawTracers(e, a.slice(b), n.track[2], n.flux[2], "lymph", r ? 12 : 17);
    drawValve(e, a[y], n.flux[0]);
    drawValve(e, a[b], n.flux[1]);
    if (o) {
      drawValve(e, a.at(-7), n.flux[2]);
    }
    drawText(e, "Collecting lymphatic", 28, i ? 29 : 54, LYMPH_COLOR, 17);
    drawText(e, "Inlet valve", 90, l + 71, LYMPH_COLOR, 14, "center");
    drawText(e, "Valve", t, l + 71, LYMPH_COLOR, 14, "center");
    drawLine(
      e,
      [
        [t, l + 55],
        [t, l + 41],
      ],
      "#64aa99",
      1,
    );
    if (o) {
      drawText(e, "Lymphatic outlet", 808, 249, LYMPH_COLOR, 16, "right");
    }
    const w = r ? 373 : 460;
    if (n.intrinsic > 0.03 || n.ext > 0.03) {
      const t = l - d(1) - 10;
      for (let a = -1; a <= 1; a++) {
        const i = w + 25 * a;
        drawLine(
          e,
          [
            [i, t - (4 + Math.min(23, 3 * (n.intrinsic + n.ext)))],
            [i, t],
          ],
          LYMPH_COLOR,
          1.5,
        );
        drawLine(
          e,
          [
            [i - 4, t - 5],
            [i, t],
            [i + 4, t - 5],
          ],
          LYMPH_COLOR,
          1.7,
        );
      }
    }
  }
  const b = i ? c - 0.68 * m : l;
  if (a.device || r) {
    e.save();
    e.translate(p, b);
    if (i) {
      e.rotate(PI / 2);
    }
    const t = a.device ? clamp(23 * a.width, 9, 42) : 5;
    for (const n of [-1, 1]) {
      if (a.device) {
        e.fillStyle = "#314d60";
        e.fillRect(-t / 2, h * n - 4, t, 8);
        e.fillStyle = "#d4984b";
        e.fillRect(0.75 * -t, 0.72 * h * n - 2, 1.5 * t, 4);
      } else {
        drawLine(
          e,
          [
            [-6, n * h * 0.81],
            [5, n * h * 1.05],
          ],
          "#455968",
          2,
        );
        drawLine(
          e,
          [
            [-5, n * h * 1.04],
            [6, n * h * 0.81],
          ],
          "#455968",
          2,
        );
      }
    }
    e.restore();
  }
  const w = a.device ? "Supported bore" : r ? "Anastomosis" : "Outlet";
  if (r || a.device) {
    const t = i ? 612 : 593;
    const a = i ? 86 : 52;
    drawLine(
      e,
      [
        [p + 8, b - (i ? 18 : h + 3)],
        [t - 16, a],
        [t - 5, a],
      ],
      "#637e8a",
      1.15,
    );
    drawText(e, w, t, a - 7, INK, 16);
    drawText(e, fmt(n.bore, 3) + " mm", t, a + 14, "#506873", 15);
  }
  const x = n.q < -1e-4 ? "Reverse" : n.q > 1e-4 ? "Forward" : "Stalled";
  const k = n.q < -1e-4 ? WARN_COLOR : s ? VEIN_COLOR : LYMPH_COLOR;
  drawText(
    e,
    x + "   " + fmt(60 * Math.abs(n.q), 1) + " µL/min",
    30,
    299,
    k,
    16,
  );
  if (!(r || a.device)) {
    drawText(e, w + "  " + fmt(n.bore, 3) + " mm", 800, 52, INK, 16, "right");
  }
}

export function drawSection(e, t, n) {
  drawGrid(e, 820, 318);
  const a = 210;
  const i = 157;
  const s = 119 / Math.max(t.clip / 2 + 0.07, t.od / 2 + n.wall + 0.055);
  const o = (t.od / 2) * s;
  const r = Math.max(0, (n.bore / 2) * s);
  const l = (t.clip / 2) * s;
  const c = (t.device ? Math.max(0, Math.min(n.wall, n.gap)) : n.wall) * s;
  const d = (t.device, o);
  if (t.device) {
    drawDot(e, a, i, l + 14, "#304959");
    drawDot(e, a, i, l, "#f7fbfc");
    for (let n = 0; n < 6; n++) {
      e.beginPath();
      e.arc(a, i, l + 7, (n * PI) / 3, ((n + t.coverage / 100) * PI) / 3);
      e.lineWidth = 7;
      e.strokeStyle = "#c9d8e1";
      e.stroke();
    }
  }
  drawDot(e, a, i, d + c, n.stack === "lymph" ? "#55bfa6" : "#7396d9");
  if (n.stack === "both") {
    drawDot(e, a, i, d + (c * t.tl) / n.wall, "#55bfa6");
  }
  if (t.device) {
    drawDot(e, a, i, o, "#da9e55");
  }
  drawDot(e, a, i, t.device ? r : o, "#f7fbfc");
  if (t.device && r > 30) {
    drawText(e, fmt(n.bore, 2) + " mm", a, i, INK, 14, "center");
  }
  const m = [
    ["#304959", "External cuff", fmt(t.clip, 2) + " mm ID"],
    ["#da9e55", "Internal support", fmt(t.od, 2) + " mm OD"],
    ["#55bfa6", "Lymphatic wall", fmt(1e3 * t.tl, 0) + " µm"],
    ["#7396d9", "Venous wall", fmt(1e3 * t.tv, 0) + " µm"],
  ];
  let p = 0;
  for (const [a, [i, s, o]] of m.entries()) {
    if (
      (a === 2 && n.stack === "vein") ||
      (a === 3 && n.stack === "lymph") ||
      (!t.device && a < 2)
    ) {
      continue;
    }
    const r = 70 + 45 * p++;
    drawDot(e, 414, r, 6, i);
    drawText(e, s, 432, r, INK, 17);
    drawText(e, o, 781, r, INK, 17, "right");
  }
  drawText(
    e,
    t.device
      ? "Nominal interface geometry"
      : "Fit device to simulate the interface",
    410,
    262,
    INK,
    16,
  );
  drawText(
    e,
    "Cross section enlarged • circular approximation",
    410,
    285,
    "#58717f",
    14,
  );
}

export function drawGraph(e, t, n, a) {
  e.clearRect(0, 0, 840, 182);
  const i = (e) => 72 + (739 * e) / t.seconds;
  let s = 0;
  let o = 0.001;
  for (const e of t.frames) {
    for (const [, t] of a) {
      s = Math.min(s, e[t]);
      o = Math.max(o, e[t]);
    }
  }
  const r = 0.05 * (o - s);
  s -= r;
  o += r;
  const l = (e) => 12 + (130 * (o - e)) / (o - s);
  for (let t = 0; t <= 4; t++) {
    const n = s + ((o - s) * t) / 4;
    drawLine(
      e,
      [
        [72, l(n)],
        [811, l(n)],
      ],
      "#e3ebee",
    );
    drawText(
      e,
      n.toFixed(o - s < 2 ? 2 : 1),
      64,
      l(n),
      "#566d78",
      14,
      "right",
      400,
    );
  }
  drawLine(
    e,
    [
      [72, l(0)],
      [811, l(0)],
    ],
    "#a1b3bb",
  );
  for (let t = 0; t <= 120; t += 20) {
    drawText(e, t + " s", i(t), 162, "#566d78", 14, "center", 400);
  }
  for (const [, s, o] of a) {
    drawLine(
      e,
      t.frames.map((e) => [i(e.t), l(e[s])]),
      o,
      1.9,
    );
    drawDot(
      e,
      i(n),
      l(t.frames[Math.max(0, Math.round(n / t.dt) - 1)][s]),
      4,
      o,
    );
  }
  drawLine(
    e,
    [
      [i(n), 12],
      [i(n), 142],
    ],
    "#304c5b90",
    1.4,
  );
}
