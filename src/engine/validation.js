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
  { id: "cuffLyingNir", group: "Pumping", name: "Pumping pressure, leg, second method", unit: "mmHg", kind: "check", source: "groenlund",
    band: spread(56.5, 9), model: () => cuffTest(person("Leg", "Lying")).pressure,
    note: "Known miss. Published leg readings differ twofold between labs, and the model sits near the lower set." },
  { id: "cuffArm", group: "Pumping", name: "Pumping pressure, arm", unit: "mmHg", kind: "check", source: "modi",
    band: spread(39, 14), model: () => cuffTest(person("Arm", "Lying")).pressure },
  { id: "cuffArmNir", group: "Pumping", name: "Pumping pressure, arm, second method", unit: "mmHg", kind: "check", source: "kelly",
    band: spread(59, 12), model: () => cuffTest(person("Arm", "Lying")).pressure },
  { id: "cuffSwollen", group: "Pumping", name: "Pumping pressure, swollen leg, sitting", unit: "mmHg", kind: "fitted", source: "unno10",
    band: spread(13.2, 14.9), model: () => cuffTest(person("Leg", "Sitting", "contraction")).pressure,
    note: "Thickened vessel. No lymph moves while sitting even without a cuff, which reads as 0. As strength rises the reading jumps from 0 to about 30, so the model cannot reproduce the measured middle." },
  { id: "occluded", group: "Pumping", name: "Highest pressure inside the vessel", unit: "mmHg", kind: "check", source: "olszewski81",
    band: range(20, 50), model: () => occludedPressure(person("Leg", "Lying")),
    note: "The model blocks the outlet to find its peak. The study placed a tube in the vessel, and its abstract does not say whether the outlet was blocked." },
  { id: "chain", group: "Pumping", name: "Extra load held by a chain three times as long", unit: "%", kind: "check", source: "razavi",
    band: about(133, "+133% (rat)"),
    model: () => { const stall = (count) => pumpCurve(person("Leg", "Lying", "healthy", { count })).stall; return change(stall(4), stall(12)); },
    note: "Known miss. Segments here contract almost together, so adding more barely helps." },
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
    note: "Known miss. The model compares walking with standing still, and the study does not state its resting posture. Real exercise also makes more lymph." },
  { id: "lvaFlow", group: "Join (LVA)", name: "Flow across a new join, lying", unit: "µL/min", kind: "check", source: "misere",
    band: range(20, 860), model: () => run(person("Leg", "Lying", "contraction", { mode: "side" })).mean,
    note: "The study pools arms and legs." },
  { id: "veinSitting", group: "Posture", name: "Leg vein pressure, sitting", unit: "mmHg", kind: "fitted", source: "noddeland",
    band: spread(48, 5), model: () => boundaryPressures(person("Leg", "Sitting")).vein },
  { id: "veinStanding", group: "Posture", name: "Leg vein pressure, standing", unit: "mmHg", kind: "fitted", source: "noddeland",
    band: spread(80, 5), model: () => boundaryPressures(person("Leg", "Standing")).vein },
  { id: "sit8", group: "Swelling", name: "Calf swelling after 8 h sitting", unit: "%", kind: "fitted", source: "kurosawa",
    band: spread(4.9, 1.4), model: () => sitting(person("Leg", "Sitting"), { minutes: 480 }),
    note: "Reported as 2.4 ± 0.7% in girth. Converted to volume by squaring." },
  { id: "sit4", group: "Swelling", name: "Leg swelling after 4 h sitting", unit: "%", kind: "check", source: "singh",
    band: spread(3.6, 1.7), model: () => sitting(person("Leg", "Sitting")),
    note: "Reported as 216 ± 101 mL. Converted by assuming both legs, 3 L each. A close relative of the 8 h fit, so this is a mild test." },
  { id: "daily", group: "Swelling", name: "Leg swelling over a standing workday", unit: "%", kind: "fitted", source: "krijnen",
    band: about(1.7, "1.6 to 1.8% on average"), model: () => { const d = simulateDay(person("Leg", "Lying"), { hours: SCHEDULES.onfeet.hours }); return d.evening - d.morning; } },
  { id: "stocking", group: "Swelling", name: "Evening swelling prevented by a 15 mmHg stocking", unit: "%", kind: "check", source: "partsch04",
    band: range(90, 100), bandText: "prevented by 11 to 21 mmHg",
    model: () => { const g = (garment) => { const d = simulateDay(person("Leg", "Lying"), { hours: SCHEDULES.onfeet.hours, garment }); return d.evening - d.morning; }; return 100 * (1 - g(15) / g(0)); },
    note: "Lighter support stockings only reduced swelling in the study. The model removes most of it even at 5 mmHg, which is probably too much." },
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
