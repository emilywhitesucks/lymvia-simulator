/**
 * Model against measurement. Each row says how the comparison should be read:
 *   check   the measurement was not used to set the model
 *   fitted  a model value was chosen to match it, so agreement is expected
 * `band` is the measured mean ± SD, or a stated range. Misses stay in the list.
 */
import { DEFAULTS, sitePreset } from "../data/scenarios.js";
import { cuffTest, occludedPressure, pumpCurve } from "./experiments.js";
import { boundaryPressures, simulateChain } from "./lymphatic.js";
import { SCHEDULES, simulateDay, sitting } from "./tissue.js";

export function person(site, posture, health = "healthy", extra = {}) {
  return { ...structuredClone(DEFAULTS), ...sitePreset(site, posture, health), ...extra };
}
const run = (p) => simulateChain(p, { seconds: 1, frames: false });
const spread = (mean, sd) => ({ low: mean - sd, high: mean + sd, mean, text: `${mean} ± ${sd}` });
const range = (low, high) => ({ low, high, text: `${low} to ${high}` });
/** Studies that report a mean without a spread are judged within half to one and a half times it. */
const about = (mean, text) => ({ low: mean / 2, high: mean * 1.5, mean, text, strict: true });
const change = (a, b) => 100 * (b / a - 1);

export const TARGETS = [
  { id: "cuffLying", group: "Pumping", name: "Pumping pressure, leg, lying", unit: "mmHg", kind: "check", source: "unno10",
    band: spread(25.2, 16.7), model: () => cuffTest(person("Leg", "Lying")).pressure },
  { id: "cuffSitting", group: "Pumping", name: "Pumping pressure, leg, sitting", unit: "mmHg", kind: "check", source: "unno10",
    band: spread(29.3, 16), model: () => cuffTest(person("Leg", "Sitting")).pressure },
  { id: "cuffArm", group: "Pumping", name: "Pumping pressure, arm", unit: "mmHg", kind: "check", source: "modi",
    band: spread(39, 14), model: () => cuffTest(person("Arm", "Lying")).pressure },
  { id: "cuffSwollen", group: "Pumping", name: "Pumping pressure, swollen leg, sitting", unit: "mmHg", kind: "fitted", source: "unno10",
    band: { ...spread(13.2, 14.9), low: 0 }, model: () => cuffTest(person("Leg", "Sitting", "contraction")).pressure,
    note: "Thickened vessel. Its weakness was chosen to land in this range." },
  { id: "occluded", group: "Pumping", name: "Peak pressure with the outlet blocked", unit: "mmHg", kind: "check", source: "olszewski81",
    band: range(20, 50), model: () => occludedPressure(person("Leg", "Lying")) },
  { id: "chain", group: "Pumping", name: "Extra load held by 10 segments over 4", unit: "%", kind: "check", source: "razavi",
    band: { low: 10, high: 150, text: "clear rise (rat)", strict: true },
    model: () => { const stall = (count) => pumpCurve(person("Leg", "Lying", "healthy", { count })).stall; return change(stall(4), stall(10)); },
    note: "Known miss. Segments here contract almost together, so adding more barely helps. Any rise of 10% or more would have passed." },
  { id: "rateStanding", group: "Rhythm", name: "Contractions per minute, standing", unit: "/min", kind: "fitted", source: "holm",
    band: spread(1.2, 0.5), model: () => run(person("Leg", "Standing")).pump.frequency },
  { id: "amplitude", group: "Rhythm", name: "Narrowing with each contraction", unit: "%", kind: "check", source: "dixon",
    band: about(39, "39% (rat)"),
    model: () => 100 * (1 - Math.sqrt(1 - run(person("Leg", "Lying")).pump.ejection)),
    note: "Measured in a different animal and a much smaller vessel." },
  { id: "warm", group: "Flow", name: "Lymph flow gain from a warm foot bath", unit: "%", kind: "check", source: "olszewski77",
    band: about(117, "+117%"),
    model: () => change(run(person("Leg", "Lying")).mean, run(person("Leg", "Lying", "healthy", { warmth: 2.35 })).mean),
    note: "Known miss. Only the faster rhythm is modelled. Warm skin also filters more fluid, which this run leaves out." },
  { id: "exercise", group: "Flow", name: "Lymph flow gain from leg exercise", unit: "%", kind: "check", source: "olszewski77",
    band: about(83, "+83% (cycling)"),
    model: () => change(run(person("Leg", "Standing")).mean, run(person("Leg", "Walking")).mean),
    note: "Known miss. Walking against standing still. Real exercise also makes more lymph." },
  { id: "lvaFlow", group: "Join (LVA)", name: "Flow across a new join, lying", unit: "µL/min", kind: "check", source: "misere",
    band: range(20, 860), model: () => run(person("Leg", "Lying", "contraction", { mode: "side" })).mean },
  { id: "veinSitting", group: "Posture", name: "Leg vein pressure, sitting", unit: "mmHg", kind: "fitted", source: "noddeland",
    band: spread(48, 5), model: () => boundaryPressures(person("Leg", "Sitting")).vein },
  { id: "veinStanding", group: "Posture", name: "Leg vein pressure, standing", unit: "mmHg", kind: "fitted", source: "noddeland",
    band: spread(80, 5), model: () => boundaryPressures(person("Leg", "Standing")).vein },
  { id: "sit4", group: "Swelling", name: "Calf swelling after 4 h sitting", unit: "%", kind: "fitted", source: "singh",
    band: spread(2.7, 1.3), model: () => sitting(person("Leg", "Sitting")),
    note: "Reported as 216 ± 101 mL. Converted by assuming 8 L of leg below the knees." },
  { id: "sit8", group: "Swelling", name: "Calf swelling after 8 h sitting", unit: "%", kind: "check", source: "kurosawa",
    band: spread(4.9, 1.4), model: () => sitting(person("Leg", "Sitting"), { minutes: 480 }),
    note: "Reported as 2.4 ± 0.7% in girth. Converted to volume by squaring." },
  { id: "daily", group: "Swelling", name: "Leg swelling over a standing workday", unit: "%", kind: "fitted", source: "krijnen",
    band: range(0.8, 2.6), bandText: "1.6 to 1.8% on average", model: () => { const d = simulateDay(person("Leg", "Lying"), { hours: SCHEDULES.onfeet.hours }); return d.evening - d.morning; } },
  { id: "stocking", group: "Swelling", name: "Evening swelling prevented by a 15 mmHg stocking", unit: "%", kind: "check", source: "partsch04",
    band: range(50, 100), bandText: "reduced or prevented",
    model: () => { const g = (garment) => { const d = simulateDay(person("Leg", "Lying"), { hours: SCHEDULES.onfeet.hours, garment }); return d.evening - d.morning; }; return 100 * (1 - g(15) / g(0)); } },
];

export function judge(target, value) {
  if (value == null || !Number.isFinite(value)) return "none";
  const { low, high } = target.band;
  if (value >= low && value <= high) return "inside";
  if (target.band.strict) return "miss";
  // For a mean ± SD this reaches two standard deviations.
  const half = (high - low) / 2;
  return value >= low - half && value <= high + half ? "close" : "miss";
}

export async function validate({ onRow = () => {}, stop = () => false, wait = () => Promise.resolve() } = {}) {
  const rows = [];
  for (const target of TARGETS) {
    if (stop()) return null;
    const value = target.model();
    const row = { ...target, value, verdict: judge(target, value) };
    rows.push(row);
    onRow(row, rows.length / TARGETS.length);
    await wait();
  }
  return rows;
}
