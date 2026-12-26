/** Virtual versions of published human experiments, plus parameter studies. */
import { SITES } from "../data/scenarios.js";
import { lymphWidth, simulateChain } from "./lymphatic.js";

/**
 * How four labs ran the cuff test. Each cuff starts above pumping pressure and is let down in steps.
 *   packet  read when the first packet of lymph crosses an emptied stretch of vessel
 *   fill    read when dye has filled the vessel under the whole cuff
 */
export const LABS = {
  aarhus: { label: "First packet", start: 70, step: 5, hold: 300, rest: 600, rule: "packet" }, // Telinius 2014, Kelly 2020
  holm: { label: "First packet, 10 mmHg steps", start: 80, step: 10, hold: 300, rest: 600, rule: "packet" }, // Holm-Weber 2022
  unno: { label: "Dye fills the cuffed vessel", start: 60, step: 10, hold: 300, rest: 600, rule: "fill" }, // Unno 2010
  modi: { label: "Tracer fills the cuffed vessel", start: 60, step: 10, hold: 900, rest: 1800, rule: "fill" }, // Modi 2007
};
/**
 * Pumping pressure builds along the vessel, so the test uses the real stretch from foot to calf: about
 * 22 cm, or 24 segments of 9 mm. Any length from 14 to 28 gives the same matches on the Evidence page.
 */
const CUFF_CHAIN = 24, UNDER_CUFF = 3;
const PACKET = 0.75; // share of a healthy segment pushed out by one contraction, lying down

/** Cuff test, run the way a given lab ran it. `trace` carries on down to zero to draw the whole curve. */
export function cuffTest(p, lab = LABS.aarhus, { trace = false } = {}) {
  const setup = { ...p, mode: "lymph", device: false, count: Math.max(CUFF_CHAIN, p.count) };
  const { start, step, hold, rest } = lab;
  const open = simulateChain(setup, { settle: 600, average: 600, seconds: 1, frames: false });
  if (open.fail || open.invalid) return { pressure: null, stalled: false, open: null, points: [] };
  const lumen = (Math.PI / 4) * p.length * lymphWidth(p) ** 2; // µL in one segment
  // A camera needs the same amount of dye whatever the vessel, so a packet is what a healthy segment ejects.
  const healthy = (Math.PI / 4) * p.length * (SITES[p.site]?.dl ?? p.dl) ** 2;
  const needed = lab.rule === "packet" ? healthy * PACKET : lumen * UNDER_CUFF;
  const from = setup.count - UNDER_CUFF, steps = Math.floor(start / step);
  const level = (t) => start - step * Math.min(steps, Math.max(0, Math.floor((t - rest) / hold)));
  let current = start, into = 0, past = 0, last = rest, pressure = null;
  const points = [];
  const finish = () => points.unshift([current, Math.max(0, Math.min(into, past))]);
  const r = simulateChain(setup, {
    settle: rest + hold * (steps + 1), average: 1, seconds: 1, frames: false, cuff: { from, pressure: level },
    onStep: (t, q) => {
      if (t < rest) return true;
      // Each step is judged on its own, or a slow seep would add up to a false packet.
      if (level(t) !== current) {
        finish();
        current = level(t);
        into = past = 0;
      }
      into += q[from] * (t - last);
      past += q[setup.count] * (t - last);
      last = t;
      if (pressure == null && Math.min(into, past) >= needed) pressure = current;
      return trace || pressure == null;
    },
  });
  if (r.fail) return { pressure: null, stalled: false, open: open.mean, points };
  finish();
  // Nothing crossing even with an empty cuff reads as zero.
  return { pressure: pressure ?? 0, stalled: pressure == null, open: open.mean, needed, points };
}

/** Net flow against rising outlet pressure: the pump function curve. */
export function pumpCurve(p, { points = 13, span = 60 } = {}) {
  const setup = { ...p, mode: "lymph", device: false };
  const rows = [];
  for (let i = 0; i < points; i++) {
    const added = (span * i) / (points - 1);
    const r = simulateChain({ ...setup, lymphOut: setup.lymphOut + added }, { settle: 600, average: 900, seconds: 1, frames: false });
    if (r.fail) continue;
    rows.push({ load: added, flow: r.mean, frequency: r.pump.frequency, ejection: r.pump.ejection });
  }
  let stall = null;
  for (let i = 1; i < rows.length; i++)
    if (rows[i - 1].flow > 0.05 && rows[i].flow <= 0.05) {
      const a = rows[i - 1], b = rows[i];
      stall = a.load + ((a.flow - 0.05) * (b.load - a.load)) / (a.flow - b.flow);
      break;
    }
  return { rows, stall };
}

/** End pressure with the outlet tied off (Olszewski 1980, Stranden 1982). */
export function occludedPressure(p) {
  const r = simulateChain({ ...p, mode: "lymph", device: false, outletR: 1e6 }, { settle: 900, average: 600, seconds: 1, frames: false });
  return r.fail ? null : r.pump.topPressure;
}

/**
 * The rat tail chain of Razavi 2017, built from that paper: segment size, 6 mmHg inlet, muscle tension of
 * 0.06 mN/mm and valves that shut without a backward push. Rhythm is ours; they found it did not matter.
 * Returns the highest outlet pressure the chain can still pump against.
 */
export function ratTail(base, count) {
  const dl = 0.22, scale = (base.dl / dl) ** 3;
  const p = {
    ...base, mode: "lymph", device: false, dl, length: 3.33, count, pin: 6, valveBias: 0, age: 30,
    strength: (7.5006 * 0.06) / (dl / 2), twitch: 3, rate: 6, motion: 0, breath: 0, tissue: 0,
    feed: base.feed * scale, outletR: 0.6 * scale,
  };
  let low = 0, high = 60;
  for (let i = 0; i < 8; i++) {
    const middle = (low + high) / 2;
    const r = simulateChain({ ...p, lymphOut: middle }, { settle: 600, average: 300, seconds: 1, frames: false });
    if (!r.fail && r.mean > 0.002) low = middle;
    else high = middle;
  }
  return low;
}

const quick = { seconds: 1, frames: false };
/** Let the page repaint. Message events are not slowed in background tabs the way timers are. */
export const pause = () =>
  new Promise((done) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      done();
    };
    port2.postMessage(0);
  });

/** Change each input down and up on its own and record the effect on net flow. */
export async function sensitivity(p, keys, { swing = 0.2, limits, onProgress = () => {}, stop = () => false } = {}) {
  const base = simulateChain(p, quick);
  const rows = [];
  for (const [i, key] of keys.entries()) {
    if (stop()) return null;
    const [, min, max] = limits[key];
    const at = (f) => {
      let value = Math.min(max, Math.max(min, p[key] * f));
      if (key === "count") value = Math.round(value);
      const r = simulateChain({ ...p, [key]: value }, quick);
      return { value, flow: r.fail || r.invalid ? null : r.mean };
    };
    const low = at(1 - swing), high = at(1 + swing);
    if (low.flow != null && high.flow != null)
      rows.push({ key, low, high, span: Math.max(Math.abs(low.flow - base.mean), Math.abs(high.flow - base.mean)) });
    onProgress((i + 1) / keys.length);
    await pause();
  }
  rows.sort((a, b) => b.span - a.span);
  return { base: base.mean, rows };
}

/** Small repeatable random generator (mulberry32), so a study gives the same answer twice. */
export function seeded(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Person-to-person spread. Inputs are drawn together by Latin hypercube sampling from
 * lognormal distributions whose coefficients of variation are given in `spread`.
 */
export async function uncertainty(p, spread, { samples = 60, seed = 7, limits, onProgress = () => {}, stop = () => false } = {}) {
  const random = seeded(seed);
  const keys = Object.keys(spread).filter((k) => p[k] > 0);
  const columns = keys.map(() => {
    const order = Array.from({ length: samples }, (_, i) => i);
    for (let i = samples - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    return order.map((k) => normalQuantile((k + random()) / samples));
  });
  const flows = [];
  let failed = 0;
  for (let i = 0; i < samples; i++) {
    if (stop()) return null;
    const trial = { ...p };
    keys.forEach((key, c) => {
      const s = Math.sqrt(Math.log(1 + spread[key] ** 2));
      const [, min, max] = limits[key];
      trial[key] = Math.min(max, Math.max(min, p[key] * Math.exp(s * columns[c][i] - (s * s) / 2)));
    });
    const r = simulateChain(trial, quick);
    if (r.fail || r.invalid) failed++;
    else flows.push(r.mean);
    onProgress((i + 1) / samples);
    if (i % 3 === 2) await pause();
  }
  flows.sort((a, b) => a - b);
  const at = (f) => flows[Math.min(flows.length - 1, Math.floor(f * flows.length))];
  return {
    flows, failed, median: at(0.5), low: at(0.05), high: at(0.95),
    forward: flows.filter((f) => f > 0).length / flows.length,
  };
}

/** Inverse normal distribution, Acklam's rational approximation. */
export function normalQuantile(p) {
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  if (p < 0.02425 || p > 0.97575) {
    const q = Math.sqrt(-2 * Math.log(p < 0.5 ? p : 1 - p));
    const x = (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
    return p < 0.5 ? x : -x;
  }
  const q = p - 0.5, r = q * q;
  return ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}
