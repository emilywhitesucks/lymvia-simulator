/**
 * Slow limb swelling over a day, and how much one LVA adds.
 *
 * Swelling V is extra tissue fluid in mL per 100 mL of limb:
 *   dV/dt = damp · Kf · (Pvein − garment − Piso − V / C) − LVA
 *
 * Kf    microvascular filtration capacity, Rossitto 2020
 * Piso  vein pressure at which lymph drainage just balances filtration, Rossitto 2020
 * C     tissue compliance (assumed; only slow drift over many hours depends on it)
 * damp  one factor fitted to four hours of sitting (Singh 2017). It stands for the reflexes and
 *       protein dilution that oppose filtration, which this model does not resolve.
 *
 * Laboratory sitting is motionless. Real days are not, and small movements empty the calf veins
 * (Stranden 2000, Stick 1992). `still` is the share of upright time spent motionless. Its default
 * is fitted to the 1.7% daily leg swelling of 197 healthy standing workers (Krijnen 1998).
 */
import { boundaryPressures, simulateChain } from "./lymphatic.js";
import { occludedPressure } from "./experiments.js";
import { DEFAULTS, posturePreset, sitePreset } from "../data/scenarios.js";

export const TISSUE = {
  Leg: { kf: 4.66, piso: 22, limb: 3000 },
  Groin: { kf: 4.66, piso: 22, limb: 3000 },
  // Forearm Kf scaled by the forearm / calf filtration ratio in Mahy 1998 (6.1 / 3.7).
  Arm: { kf: 7.7, piso: 25, limb: 1200 },
};
export const COMPLIANCE = 0.65; // mL/100 mL per mmHg
export const DAMP = 0.103;
export const STILL = 0.2;
const PUMPED = 0.21; // share of the blood column left while the calf pump works (Noddeland 1983)
const PISO_FLOOR = 5; // mmHg, balance point with no lymph pumping. Assumption.

/** Hours per posture follow the daily schedule used by Kim 2026. */
export const SCHEDULES = {
  typical: { label: "Typical day", hours: { Lying: 8, Sitting: 10, Standing: 4, Walking: 2 } },
  desk: { label: "Desk day", hours: { Lying: 7, Sitting: 14, Standing: 2, Walking: 1 } },
  onfeet: { label: "On your feet", hours: { Lying: 7, Sitting: 5, Standing: 9, Walking: 3 } },
  active: { label: "Active day", hours: { Lying: 8, Sitting: 7, Standing: 4, Walking: 5 } },
  rest: { label: "Resting, leg up", hours: { Lying: 18, Sitting: 4, Standing: 1, Walking: 1 } },
};

/** Spread the waking hours through the day so postures alternate instead of clumping. */
export function dayPlan(hours) {
  const wake = Object.entries(hours).filter(([k, h]) => k !== "Lying" && h > 0);
  const total = wake.reduce((a, [, h]) => a + h, 0);
  const blocks = [];
  const rounds = 4;
  for (let i = 0; i < rounds; i++)
    for (const [posture, h] of wake) blocks.push({ posture, hours: h / rounds });
  if (total < 24) blocks.push({ posture: "Lying", hours: 24 - total });
  return blocks;
}

/** One step of the swelling balance. `lva` in mL per 100 mL per minute. */
export function swellRate(V, vein, garment, site, piso, lva = 0) {
  const { kf } = TISSUE[site];
  const drive = vein - garment - piso - V / COMPLIANCE;
  const rate = (DAMP * kf * drive) / 1000 - lva;
  return V <= 0 && rate < 0 ? 0 : rate;
}

let healthyCache = {};
/** Pump reserve compared with a healthy vessel in the same region, from the tied-off pressure. */
export function pumpReserve(p) {
  const normal = (healthyCache[p.site] ??= occludedPressure({
    ...structuredClone(DEFAULTS), ...sitePreset(p.site, "Lying", "healthy"),
  }));
  const own = occludedPressure({ ...p, ...posturePreset(p.site, "Lying"), garment: 0 });
  return own == null || !normal ? 1 : Math.min(1, own / normal);
}

/**
 * Simulate repeated days. Garment is worn while awake.
 * Returns the last day (settled), per-posture flows and the volume the LVA moves.
 */
export function simulateDay(p, { hours, garment = 0, connections = 1, days = 7, still = STILL }) {
  const site = TISSUE[p.site];
  const reserve = pumpReserve(p);
  const piso = PISO_FLOOR + (site.piso - PISO_FLOOR) * reserve;
  const mode = p.mode === "vein" || p.mode === "lymph" ? "side" : p.mode;
  const postures = {};
  for (const posture of Object.keys(hours)) {
    if (!(hours[posture] > 0)) continue;
    const worn = posture === "Lying" ? 0 : garment;
    const setup = { ...p, engine: "physiology", mode, ...posturePreset(p.site, posture), garment: worn };
    const lva = simulateChain(setup, { seconds: 1, frames: false });
    const own = simulateChain({ ...setup, mode: "lymph", device: false }, { seconds: 1, frames: false });
    if (lva.fail || lva.invalid || own.fail) return { fail: true };
    const quietVein = boundaryPressures(setup).vein;
    const pumpedVein = boundaryPressures({ ...setup, veinColumn: Math.min(PUMPED, setup.veinColumn) }).vein;
    postures[posture] = {
      vein: still * quietVein + (1 - still) * pumpedVein, quietVein, garment: worn, lva: lva.mean, lvaBack: lva.back,
      adverse: lva.adverseFraction, own: own.mean, frequency: own.pump.frequency,
    };
  }
  const plan = dayPlan(hours);
  const step = 1; // minutes
  let V = 0, minute = 0;
  const trace = [];
  for (let d = 0; d < days; d++) {
    for (const block of plan) {
      const at = postures[block.posture];
      const lvaShare = (connections * Math.max(0, at.lva)) / 1000 / (site.limb / 100);
      const until = Math.round((block.hours * 60) / step);
      for (let k = 0; k < until; k++) {
        V = Math.max(0, V + step * swellRate(V, at.vein, at.garment, p.site, piso, lvaShare));
        if (d === days - 1 && k % 5 === 0)
          trace.push({ hour: (minute % 1440) / 60, V, posture: block.posture, lva: at.lva });
        minute += step;
      }
    }
  }
  let drained = 0, reverse = 0;
  for (const [k, h] of Object.entries(hours)) {
    if (!postures[k]) continue;
    drained += (postures[k].lva * 60 * h) / 1000;
    if (postures[k].adverse > 0.5) reverse += h;
  }
  return {
    postures, trace, plan, reserve, piso, connections, limb: site.limb,
    drained: drained * connections, reverseHours: reverse,
    morning: trace[0].V, evening: Math.max(...trace.map((x) => x.V)),
  };
}

/** Four hours of sitting from a flat start, the experiment used to fit DAMP (Singh 2017). */
export function sitting(p, { minutes = 240, vein, garment = 0 } = {}) {
  const pv = vein ?? boundaryPressures({ ...p, ...posturePreset(p.site, "Sitting") }).vein;
  let V = 0;
  for (let i = 0; i < minutes; i++) V += swellRate(V, pv, garment, p.site, TISSUE[p.site].piso);
  return V;
}
