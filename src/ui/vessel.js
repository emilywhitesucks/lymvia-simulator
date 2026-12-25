/** Live drawing of the pumping chain, drawn from the solver's own diameters, valves and volumes. */
import { PI, clamp } from "../engine/math.js";
import { COLOR, fitCanvas } from "./charts.js";
import { fmt } from "./dom.js";

/** Radius in pixels per mm of diameter. The isolated vessel has room to be drawn larger. */
const SCALE = { lymph: 84, end: 56, side: 46 };
const RADIUS_MAX = { lymph: 66, end: 52, side: 40 };
const FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif';

const LOOKS = {
  cut: { back: "#f6fafa", text: COLOR.ink, soft: COLOR.muted, lymphText: COLOR.lymph, veinText: COLOR.vein },
  camera: { back: "#10191d", text: "#e9f5ef", soft: "#9fb5b3", lymphText: "#c9f7df", veinText: "#9db5f0" },
};

/** Centre line of the lymph vessel as arc length in pixels, with position and heading. */
function route(mode, w, h) {
  const x0 = 16;
  if (mode === "side") {
    const y = h * 0.29, veinY = h * 0.72, bend = Math.min(veinY - y, w * 0.2);
    const straight = w * 0.68 - bend - x0, arc = (PI / 2) * bend, drop = Math.max(0, veinY - y - bend);
    const total = straight + arc + drop - 16;
    return {
      total, veinY, joinX: x0 + straight + bend,
      at(s) {
        if (s <= straight) return { x: x0 + s, y, rot: 0 };
        if (s <= straight + arc) {
          const a = (s - straight) / bend;
          return { x: x0 + straight + bend * Math.sin(a), y: y + bend * (1 - Math.cos(a)), rot: a };
        }
        return { x: x0 + straight + bend, y: y + bend + (s - straight - arc), rot: PI / 2 };
      },
    };
  }
  const y = h * 0.47, end = mode === "end" ? w * 0.7 : w - 16;
  return { total: end - x0, veinY: y, joinX: end, at: (s) => ({ x: x0 + s, y, rot: 0 }) };
}

function outline(g, points) {
  g.beginPath();
  for (const [x, y] of points) g.lineTo(x, y);
  g.closePath();
}

export function drawChain(canvas, result, frame, look = "cut") {
  const p = result.p, chain = frame.chain, n = chain.diam.length;
  const narrow = clamp(canvas.clientWidth / 620, 0.6, 1);
  const PX = SCALE[p.mode] * narrow, MAX = RADIUS_MAX[p.mode] * narrow;
  const height = p.mode === "lymph" ? clamp(canvas.clientWidth * 0.32, 210, 250) : clamp(canvas.clientWidth * 0.4, 230, 330);
  const { g, w, h } = fitCanvas(canvas, height);
  const L = LOOKS[look], camera = look === "camera";
  g.fillStyle = L.back;
  g.fillRect(0, 0, w, h);
  const r = route(p.mode, w, h);
  const cell = r.total / n;
  const joined = p.mode !== "lymph";
  const veinR = clamp((PX - 6) * frame.diam[2], 12, MAX + 4);

  const say = (text, x, y, color = L.soft, align = "left", size = 13, weight = 500) => {
    g.fillStyle = color;
    g.font = `${weight} ${size}px ${FONT}`;
    g.textAlign = align;
    g.textBaseline = "middle";
    g.fillText(text, x, y);
  };

  // --- vein first, so the join sits on top of it
  if (joined) {
    const from = p.mode === "side" ? w * 0.3 : r.joinX - 4;
    g.fillStyle = camera ? "#1b2a35" : "#c9d6f4";
    g.fillRect(from, r.veinY - veinR, w - from, 2 * veinR);
    if (!camera) {
      g.fillStyle = "#e6ecfb";
      g.fillRect(from, r.veinY - veinR * 0.55, w - from, veinR * 0.6);
    }
    g.strokeStyle = camera ? "#3c5566" : COLOR.vein;
    g.lineWidth = 3;
    for (const s of [-1, 1]) {
      g.beginPath();
      g.moveTo(from, r.veinY + s * veinR);
      g.lineTo(w, r.veinY + s * veinR);
      g.stroke();
    }
    const area = (PI * frame.diam[2] ** 2) / 4;
    const scale = cell / p.length;
    const cells = (track, a, b, count, color) => {
      const move = ((track / area) * scale * 0.12) % (b - a); // slowed: blood moves far faster than lymph
      g.fillStyle = color;
      for (let k = 0; k < count; k++) {
        const x = a + ((((k / count) * (b - a) + move) % (b - a)) + (b - a)) % (b - a);
        g.beginPath();
        g.ellipse(x, r.veinY + Math.sin(k * 2.4) * veinR * 0.6, 4.6, 2.6, 0.3, 0, 2 * PI);
        g.fill();
      }
    };
    const red = camera ? "#33495a" : "#6d8be0";
    if (p.mode === "side") cells(frame.track[3], from, r.joinX, 9, red);
    cells(frame.track[4], r.joinX, w, 11, red);
  }

  // --- lymph vessel, one lens per lymphangion
  const radius = (i, f) => clamp(PX * chain.diam[i], 3.5, MAX) * (0.68 + 0.32 * Math.sin(PI * clamp(f, 0, 1)) ** 0.7);
  const strengthMax = Math.max(1, p.strength);
  for (let i = 0; i < n; i++) {
    const top = [], low = [];
    for (let k = 0; k <= 16; k++) {
      const c = r.at((i + k / 16) * cell), rad = radius(i, k / 16);
      const nx = -Math.sin(c.rot), ny = Math.cos(c.rot);
      top.push([c.x - nx * rad, c.y - ny * rad]);
      low.push([c.x + nx * rad, c.y + ny * rad]);
    }
    const squeeze = clamp(chain.active[i] / strengthMax, 0, 1);
    outline(g, [...top, ...low.reverse()]);
    if (camera) {
      // Dye brightness follows the volume of lymph in the segment.
      const bright = clamp((chain.diam[i] / (p.dl * 1.02)) ** 2, 0.08, 1);
      g.save();
      g.shadowColor = `rgba(150,255,205,${bright})`;
      g.shadowBlur = 22 * bright;
      g.fillStyle = `rgb(${60 + 170 * bright},${100 + 155 * bright},${90 + 130 * bright})`;
      g.fill();
      g.restore();
    } else {
      g.fillStyle = "#d3efe6";
      g.fill();
      g.lineJoin = "round";
      g.lineWidth = 2.5 + 5 * squeeze; // wall thickens as the muscle works
      g.strokeStyle = squeeze > 0.05 ? "#005f50" : "#3ba38f";
      g.stroke();
    }
  }

  // --- tracer particles move by real volume divided by real cross-section
  for (let i = 0; i < n; i++) {
    const area = Math.max(0.01, (PI * chain.diam[i] ** 2) / 4);
    const move = (0.5 * (chain.track[i] + chain.track[i + 1])) / ((PI * p.dl ** 2) / 4) / p.length;
    const q = 0.5 * (chain.flow[i] + chain.flow[i + 1]);
    g.fillStyle = q < -1e-3 ? (camera ? "#ff9c66" : COLOR.back) : camera ? "#0d3b2e" : COLOR.lymph;
    const count = 4;
    for (let k = 0; k < count; k++) {
      const f = ((((k + 0.5) / count + move) % 1) + 1) % 1;
      const c = r.at((i + f) * cell), off = Math.sin(k * 2.1 + i) * radius(i, f) * 0.45;
      g.beginPath();
      g.arc(c.x - Math.sin(c.rot) * off, c.y + Math.cos(c.rot) * off, area < 0.03 ? 1.6 : 2.7, 0, 2 * PI);
      g.fill();
    }
  }

  // --- valves
  for (let i = 0; i <= n; i++) {
    if (i === n && joined) continue;
    const c = r.at(clamp(i * cell, 3, r.total - 3)), open = chain.valve[i] > 0.5;
    const rad = 0.72 * clamp(PX * (i ? chain.diam[i - 1] : chain.diam[0]), 5, MAX);
    g.save();
    g.translate(c.x, c.y);
    g.rotate(c.rot);
    g.lineWidth = 2.6;
    g.lineCap = "round";
    g.strokeStyle = camera ? "#07130f" : open ? "#1c5c52" : COLOR.ink;
    for (const s of [-1, 1]) {
      g.beginPath();
      g.moveTo(-6, s * rad);
      g.quadraticCurveTo(2, s * rad * (open ? 0.7 : 0.45), 9, s * rad * (open ? 0.5 : 0.02));
      g.stroke();
    }
    g.restore();
  }

  // --- join and device
  if (joined || p.device) {
    const c = r.at(r.total), half = clamp(PX * frame.bore, 4, 40);
    g.save();
    g.translate(c.x, c.y);
    g.rotate(c.rot);
    if (p.device) {
      const len = clamp(20 * p.width, 8, 34);
      for (const s of [-1, 1]) {
        g.fillStyle = "#38505f";
        g.fillRect(-len / 2, s * (half + 6) - 4, len, 8);
        g.fillStyle = "#d4984b";
        g.fillRect(-len * 0.7, s * half - 2, len * 1.4, 4);
      }
    } else {
      g.strokeStyle = camera ? "#e9f5ef" : "#41545f";
      g.lineWidth = 2;
      for (const s of [-1, 1])
        for (const k of [-1, 1]) {
          g.beginPath();
          g.moveTo(-5 * k, s * half - 5);
          g.lineTo(5 * k, s * half + 5);
          g.stroke();
        }
    }
    g.restore();
    const tx = p.mode === "side" ? c.x + 58 : clamp(c.x, 60, w - 60);
    const ty = p.mode === "side" ? r.veinY - veinR - 22 : c.y - Math.max(half, veinR) - 24;
    say(p.device ? "Device bore" : "Join", tx, ty - 9, L.text, p.mode === "side" ? "left" : "center", 13, 650);
    say(fmt(frame.bore, 2) + " mm wide", tx, ty + 8, L.soft, p.mode === "side" ? "left" : "center", 12);
  }

  // --- labels
  say("Lymph vessel", 16, 16, L.lymphText, "left", 14, 650);
  if (w > 480) say(`${n} pumping segments, valves between them`, 16, 34, L.soft, "left", 12);
  if (joined) say("Vein, to the heart", w - 14, r.veinY + veinR + 15, L.veinText, "right", 14, 650);
  else say("Up the limb", w - 14, h - 16, L.soft, "right", 13);
  const q = frame.rate;
  const state = q < -0.05 ? "Backward" : q > 0.05 ? "Forward" : "Still";
  const tint = q < -0.05 ? (camera ? "#ffab7d" : COLOR.back) : L.lymphText;
  say(`${state}  ${Math.abs(q).toFixed(1)} µL/min right now`, 16, h - 16, tint, "left", 14, 650);
}

/** Space-time picture: each row is a segment, each column a moment, darker means squeezed. */
const maps = new WeakMap();
export function drawContractionMap(canvas, result, time) {
  const n = result.frames[0].chain.diam.length, left = 74, bottom = 24;
  const row = clamp(Math.round(120 / n), 11, 24);
  const { g, w, h } = fitCanvas(canvas, row * n + bottom);
  const span = w - left - 10;
  let image = maps.get(result);
  if (!image) {
    const cols = result.frames.length;
    image = document.createElement("canvas");
    image.width = cols;
    image.height = n;
    const c = image.getContext("2d"), data = c.createImageData(cols, n);
    for (let i = 0; i < n; i++) {
      let lo = Infinity, hi = -Infinity;
      for (const f of result.frames) {
        lo = Math.min(lo, f.chain.diam[i]);
        hi = Math.max(hi, f.chain.diam[i]);
      }
      for (let t = 0; t < cols; t++) {
        const s = hi > lo ? (hi - result.frames[t].chain.diam[i]) / Math.max(hi - lo, 0.05 * hi) : 0;
        const k = 4 * ((n - 1 - i) * cols + t);
        data.data.set([225 - 225 * s, 242 - 156 * s, 236 - 164 * s, 255], k);
      }
    }
    c.putImageData(data, 0, 0);
    maps.set(result, image);
  }
  g.imageSmoothingEnabled = false;
  g.drawImage(image, left, 0, span, row * n);
  g.font = `500 12px ${FONT}`;
  g.fillStyle = COLOR.muted;
  g.textBaseline = "middle";
  g.textAlign = "right";
  g.fillText("Outlet end", left - 8, row / 2);
  g.fillText("Filling end", left - 8, row * n - row / 2);
  g.textAlign = "center";
  for (let t = 0; t <= result.seconds; t += w < 520 ? 40 : 20) g.fillText(t + " s", clamp(left + (span * t) / result.seconds, left + 10, w - 16), h - 10);
  g.strokeStyle = COLOR.back;
  g.lineWidth = 2;
  const x = left + (span * time) / result.seconds;
  g.beginPath();
  g.moveTo(x, 0);
  g.lineTo(x, row * n);
  g.stroke();
  return { left, span, row, n };
}

/** Pressure at each point along the vessel at one moment, with its range over two minutes. */
const ranges = new WeakMap();
export function drawPressureProfile(canvas, result, frame) {
  const { g, w, h } = fitCanvas(canvas, 210);
  const joined = result.p.mode !== "lymph", n = frame.chain.pressure.length;
  const outlet = joined ? result.b.vein : result.b.downstream;
  const now = [result.b.lymph, ...frame.chain.pressure, joined ? frame.pressure[2] : outlet];
  let range = ranges.get(result);
  if (!range) {
    range = Array.from({ length: n }, () => [Infinity, -Infinity]);
    for (const f of result.frames)
      f.chain.pressure.forEach((v, i) => {
        range[i][0] = Math.min(range[i][0], v);
        range[i][1] = Math.max(range[i][1], v);
      });
    ranges.set(result, range);
  }
  const hi = Math.max(outlet, ...range.map((r) => r[1])) * 1.08 + 1, lo = Math.min(0, ...range.map((r) => r[0]));
  const left = 46, X = (i) => left + 26 + ((w - left - 70) * i) / (n + 1), Y = (v) => 12 + ((h - 54) * (hi - v)) / (hi - lo);
  g.font = `400 12px ${FONT}`;
  g.textBaseline = "middle";
  for (let k = 0; k <= 4; k++) {
    const v = lo + ((hi - lo) * k) / 4;
    g.strokeStyle = COLOR.grid;
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(left, Y(v));
    g.lineTo(w - 10, Y(v));
    g.stroke();
    g.fillStyle = COLOR.muted;
    g.textAlign = "right";
    g.fillText(v.toFixed(0), left - 7, Y(v));
  }
  g.lineCap = "round";
  range.forEach(([a, b], i) => {
    g.strokeStyle = "#cfe5df";
    g.lineWidth = 13;
    g.beginPath();
    g.moveTo(X(i + 1), Y(a));
    g.lineTo(X(i + 1), Y(b));
    g.stroke();
  });
  g.strokeStyle = COLOR.lymph;
  g.lineWidth = 2;
  g.beginPath();
  now.forEach((v, i) => g.lineTo(X(i), Y(v)));
  g.stroke();
  now.forEach((v, i) => {
    g.fillStyle = i === n + 1 && joined ? COLOR.vein : COLOR.lymph;
    g.beginPath();
    g.arc(X(i), Y(v), 4.5, 0, 2 * PI);
    g.fill();
  });
  g.fillStyle = COLOR.muted;
  g.textAlign = "center";
  now.forEach((_, i) => {
    if (i && i <= n && w < 560 && i % 2 === 0) return;
    g.fillText(i === 0 ? "Fill" : i <= n ? String(i) : joined ? "Vein" : "Out", X(i), h - 28);
  });
  g.fillText("Segment along the vessel", (left + w) / 2, h - 10);
}
