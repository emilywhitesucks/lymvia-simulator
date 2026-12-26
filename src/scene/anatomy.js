/**
 * Shape of the vessel in scene units. No drawing library here, so tests can check it.
 * Widths come straight from the solver. Lengths are squashed, because a real segment is
 * about 20 times longer than it is wide and would look like a thread.
 */
import { PI, clamp } from "../engine/math.js";

/** Samples along one pumping segment. */
export const RINGS = 24;
/** Scene units per mm of width. Smaller for very wide vessels, so segments stay tube shaped. */
export const unitsPerMm = (p) =>
  Math.min(3.6, 3.3 / Math.max(p.mode === "vein" ? 0.01 : p.dl, 0.01), 4.4 / Math.max(p.mode === "lymph" ? 0.01 : p.dv, 0.01));
export const cellLength = (n) => clamp(15 / n, 2.5, 4.6);

const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** Centre line with a frame at each sample: tangent, front (toward the viewer) and side. */
function frameLine(points) {
  const last = points.length - 1;
  return points.map((at, i) => {
    const tangent = unit(add(points[Math.min(last, i + 1)], points[Math.max(0, i - 1)], -1));
    const z = [0, 0, 1], along = tangent[2];
    const front = unit(add(z, tangent, -along));
    return { at, tangent, front, side: cross(tangent, front) };
  });
}

/**
 * Lay out the vessels for a connection mode.
 * lymph.u runs from 0 at the first valve to n at the last. It is negative in the lead-in.
 * deviceMm is the length of an implanted device, which needs a straight run of vessel to sit on.
 */
export function layout(p, n, deviceMm = 0) {
  const scale = unitsPerMm(p), cell = cellLength(n);
  const veinR = (p.dv * scale) / 2;
  const joined = p.mode === "side" || p.mode === "end";
  const hold = p.device ? clamp((deviceMm * scale) / 2, 0.15, 2.6) : 0;
  const out = { scale, cell, n, joined, hold, stretch: (scale * p.length) / cell, lymph: null, vein: null, join: null, centre: [0, 0, 0] };
  if (p.mode === "vein") {
    const half = 8;
    out.vein = straight(-half, half, 0, 96);
    out.join = { x: 1.5, y: 0, along: "x", device: [1.5, 0] };
    out.size = [2 * half, 2 * veinR, 2 * veinR];
    return out;
  }
  // A device sits past the last valve, on its own stretch of vessel.
  const head = 0.9, tail = !joined ? Math.max(1.4, 2 * hold + 0.9) : !hold ? 0 : p.mode === "side" ? 2 * hold + 0.4 : hold + 0.3;
  const total = head + n * cell + tail;
  let line;
  if (p.mode === "side") {
    const bend = 2.1, drop = Math.max(0.75, 2 * hold + 0.35), y = veinR + bend + drop - 0.1;
    const arc = (PI / 2) * bend, run = total - arc - drop, x0 = -total / 2 + 0.6;
    line = (s) => {
      if (s <= run) return [x0 + s, y + ripple(s, run), 0];
      if (s <= run + arc) {
        const a = (s - run) / bend;
        return [x0 + run + bend * Math.sin(a), y - bend * (1 - Math.cos(a)), 0];
      }
      return [x0 + run + bend, y - bend - (s - run - arc), 0];
    };
    const joinX = x0 + run + bend;
    out.vein = straight(joinX - 6, joinX + 5.5, 0, 96);
    out.join = { x: joinX, y: veinR, along: "y", device: [joinX, veinR + hold + 0.18] };
    out.holdAt = total - hold - 0.18;
    out.size = [Math.max(joinX + 5.5 - x0, 11.5), y + veinR + 1, 2 * veinR];
    out.centre = [(joinX + 5.5 + Math.min(x0, joinX - 6)) / 2, (y - veinR) / 2, 0];
  } else {
    const x0 = -total / 2 - (joined ? 2.4 : 0);
    line = (s) => [x0 + s, joined ? 0 : ripple(s, total), 0];
    const joinX = x0 + total;
    if (joined) {
      out.vein = straight(joinX, joinX + 5.4, 0, 60);
      out.centre = [(x0 + joinX + 5.4) / 2, 0, 0];
    }
    out.holdAt = joined ? total : head + n * cell + Math.max(0.75, hold + 0.4);
    const y = joined ? 0 : ripple(out.holdAt, total);
    out.join = { x: x0 + out.holdAt, y, along: "x", device: [x0 + out.holdAt, y] };
    out.size = [total + (joined ? 5.4 : 0), 2 * Math.max(joined ? veinR : 0, (p.dl * scale) / 2), 2];
  }
  const samples = Math.round((total / cell) * RINGS);
  const u = Array.from({ length: samples + 1 }, (_, i) => ((total * i) / samples - head) / cell);
  out.lymph = { u, frames: frameLine(u.map((v) => line(v * cell + head))), step: total / samples };
  return out;
}
/** Living vessels are never ruler straight. The ends stay level so other parts line up. */
const ripple = (s, length) => 0.16 * Math.sin((s / length) * 2 * PI) * Math.sin((s / length) * PI);
function straight(a, b, y, samples) {
  const x = Array.from({ length: samples + 1 }, (_, i) => a + ((b - a) * i) / samples);
  return { x, frames: frameLine(x.map((v) => [v, y, 0])), step: (b - a) / samples };
}

/** Bulge between two valves: widest just past the inlet valve, where real vessels have a sinus. */
export const bulge = (f) => Math.sin(PI * clamp(f, 0, 1) ** 0.72) ** 0.7;

/** 1 where the device holds the wall open, easing to 0 just past its ends. */
function held(plan, distance) {
  const k = 1 - clamp((Math.abs(distance) - plan.hold) / 0.7, 0, 1);
  return plan.hold ? k * k * (3 - 2 * k) : 0;
}

/** Inner radius at each lymph sample. The widest point of a segment equals the solver's diameter. */
export function lymphRadii(plan, diam, bore, out = []) {
  const { scale, n, lymph, joined } = plan, half = scale / 2;
  const neck = (i) => {
    if (i === n) return joined ? bore * half : 0.76 * diam[n - 1] * half;
    return 0.72 * half * (i ? (diam[i - 1] + diam[i]) / 2 : diam[0]);
  };
  for (let j = 0; j < lymph.u.length; j++) {
    const u = lymph.u[j];
    if (u <= 0) out[j] = neck(0) * (1 + 0.12 * clamp(-u * 3, 0, 1));
    else if (u >= n) out[j] = neck(n) + (bore * half - neck(n)) * clamp((u - n) * 5, 0, 1);
    else {
      const i = Math.floor(u), f = u - i, b = bulge(f);
      out[j] = Math.max(0.03, (neck(i) * (1 - f) + neck(i + 1) * f) * (1 - b) + diam[i] * half * b);
    }
    out[j] += (bore * half - out[j]) * held(plan, j * lymph.step - plan.holdAt);
  }
  return out;
}

/** Inner radius at each vein sample. It narrows to the bore where a device or an end-to-end join sits. */
export function veinRadii(plan, p, diameter, bore, out = []) {
  const { scale, vein, join } = plan, wide = (diameter * scale) / 2, narrow = (bore * scale) / 2;
  const pinch = p.mode === "end" || (p.mode === "vein" && p.device);
  for (let j = 0; j < vein.x.length; j++) {
    const away = vein.x[j] - join.x;
    const k = pinch ? Math.max(held(plan, away), Math.exp(-((away / 0.95) ** 2))) : 0;
    out[j] = Math.max(0.05, wide + (narrow - wide) * k);
  }
  return out;
}

/** Position on a centre line at a fractional sample index. */
export function along(line, index) {
  const last = line.frames.length - 1, i = clamp(Math.floor(index), 0, last - 1), k = clamp(index - i, 0, 1);
  const a = line.frames[i], b = line.frames[i + 1];
  const mix = (v, w) => [v[0] + (w[0] - v[0]) * k, v[1] + (w[1] - v[1]) * k, v[2] + (w[2] - v[2]) * k];
  return { at: mix(a.at, b.at), tangent: unit(mix(a.tangent, b.tangent)), front: unit(mix(a.front, b.front)), side: unit(mix(a.side, b.side)), i, k };
}

/** The version 1 engine has two segments and no chain. Give both engines the same shape. */
export function readFrame(r, frame) {
  const p = r.p, c = frame.chain;
  if (c) return { diam: c.diam, pressure: c.pressure, valve: c.valve, active: c.active.map((a) => clamp(a / Math.max(1, p.strength), 0, 1)), track: c.track, vein: frame.track };
  const open = (q) => (q > 1e-4 ? 1 : 0);
  return {
    diam: [frame.diam[0], frame.diam[1]], pressure: [frame.pressure[0], frame.pressure[1]],
    valve: [open(frame.flux[0]), open(frame.flux[1]), open(frame.flux[2])],
    active: [0, clamp(frame.intrinsic / Math.max(1, p.amp), 0, 1)], track: frame.track.slice(0, 3), vein: frame.track,
  };
}
export const segmentCount = (r) => r.frames[0].chain?.diam.length ?? 2;

/**
 * How far lymph moves, in segments, when a volume passes. Volume in µL equals mm³,
 * so distance is volume over the cross-section.
 */
export const travel = (volume, diameter, length) => volume / Math.max(0.004, (PI * diameter ** 2) / 4) / length;
