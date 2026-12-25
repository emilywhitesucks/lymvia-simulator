/** Virtual versions of published human experiments, plus parameter studies. */
import { simulateChain } from "./lymphatic.js";

/**
 * Cuff test (Modi 2007, Unno 2010): inflate a cuff over the downstream half of the
 * vessel, deflate in 10 mmHg steps, and record the highest cuff pressure that lymph
 * still passes. Each step is an independent run lasting `hold` seconds per step.
 */
export function cuffTest(p, { hold = 300, step = 5, max = 120 } = {}) {
  const setup = { ...p, mode: "lymph", device: false };
  const from = Math.max(1, Math.ceil(setup.count / 2));
  const flowAt = (pressure) => {
    const r = simulateChain(setup, {
      settle: hold, average: hold, seconds: 1, frames: false,
      cuff: { from, pressure: () => pressure },
    });
    return r.fail || r.invalid ? null : r.mean;
  };
  const open = flowAt(0);
  // Count the cuff as crossed while at least a tenth of uncuffed transport continues.
  // The cut-off is an assumption: imaging papers judge the arrival of dye by eye.
  const threshold = Math.max(0.15, 0.1 * Math.max(0, open ?? 0));
  const points = [[0, open]];
  let best = open > threshold ? 0 : null;
  for (let c = step; c <= max; c += step) {
    const flow = flowAt(c);
    points.push([c, flow]);
    if (flow > threshold) best = c;
    else if (best == null || c > best + 3 * step) break;
  }
  // No forward transport even without a cuff reads as a pressure of zero.
  return { pressure: best ?? 0, stalled: best == null, open, points };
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

/** End pressure with the outlet tied off (Olszewski 1981, Stranden 1982). */
export function occludedPressure(p) {
  const r = simulateChain({ ...p, mode: "lymph", device: false, outletR: 1e6 }, { settle: 900, average: 600, seconds: 1, frames: false });
  return r.fail ? null : r.pump.topPressure;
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
