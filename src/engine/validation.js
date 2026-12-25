/**
 * Model against measurement. Each row says how the comparison should be read:
 *   check   the measurement was not used to set or change the model
 *   guided  an earlier version missed it, or its setup was reworked while watching the result. The new
 *           physics or lab procedure comes from other papers, but the row is no longer a clean test
 *   fitted  a model value was chosen to match it, so agreement is expected
 * `band` is the measured mean ± SD, or a stated range. Misses stay in the list.
 */
import { DEFAULTS, sitePreset } from "../data/scenarios.js";
import { cuffTest, LABS, occludedPressure, ratTail } from "./experiments.js";
import { boundaryPressures, simulateChain } from "./lymphatic.js";
import { SCHEDULES, simulateDay, sitting } from "./tissue.js";

export function person(site, posture, health = "healthy", extra = {}) {
  return { ...structuredClone(DEFAULTS), ...sitePreset(site, posture, health), ...extra };
}
/** One lab's cuff reading in people of the age it studied. */
const cuff = (site, posture, age, lab, health) => cuffTest(person(site, posture, health, { age }), lab).pressure;
const run = (p) => simulateChain(p, { seconds: 1, frames: false });
const spread = (mean, sd) => ({ low: mean - sd, high: mean + sd, mean, text: `${mean} ± ${sd}` });
const range = (low, high) => ({ low, high, text: `${low} to ${high}` });
/** Studies that report a mean without a spread are judged within half to one and a half times it. */
const about = (mean, text) => ({ low: mean / 2, high: mean * 1.5, mean, text, strict: true });
const change = (a, b) => 100 * (b / a - 1);

export const TARGETS = [
  { id: "cuffLying", group: "Pumping", name: "Pumping pressure, leg, lying, age 58", unit: "mmHg", kind: "guided", source: "unno10",
    band: spread(25.2, 16.7), model: () => cuff("Leg", "Lying", 58, LABS.unno) },
  { id: "cuffSitting", group: "Pumping", name: "Pumping pressure, leg, sitting, age 58", unit: "mmHg", kind: "guided", source: "unno10",
    band: spread(29.3, 16), model: () => cuff("Leg", "Sitting", 58, LABS.unno) },
  { id: "cuffLyingNir", group: "Pumping", name: "Pumping pressure, leg, lying, age 25", unit: "mmHg", kind: "guided", source: "groenlund",
    band: spread(56.5, 9), model: () => cuff("Leg", "Lying", 25, LABS.aarhus),
    note: "This lab stops at the first packet of lymph to cross the cuff. The lab above waits for dye to fill the vessel under it. Each row follows its own lab." },
  { id: "cuffArm", group: "Pumping", name: "Pumping pressure, arm, age 54", unit: "mmHg", kind: "guided", source: "modi",
    band: spread(39, 14), model: () => cuff("Arm", "Lying", 54, LABS.modi) },
  { id: "cuffArmNir", group: "Pumping", name: "Pumping pressure, arm, age 26", unit: "mmHg", kind: "guided", source: "kelly",
    band: spread(59, 12), model: () => cuff("Arm", "Lying", 26, LABS.aarhus),
    note: "The cuff started at 70 mmHg, and 3 of 10 people still pumped past it there. A model reading of 70 means the same thing." },
  { id: "cuffOlder", group: "Pumping", name: "Pumping pressure, leg, lying, age 57", unit: "mmHg", kind: "check", source: "mohanakumar20",
    band: spread(54.7, 9.4), model: () => cuff("Leg", "Lying", 57, LABS.aarhus),
    note: "This lab found almost no fall with age. A larger study elsewhere did, and the model follows that one." },
  { id: "cuffStanding", group: "Pumping", name: "Rise in pumping pressure on standing", unit: "mmHg", kind: "check", source: "holm",
    band: range(2, 15), bandText: "+9 (95% interval 2 to 15)", model: () => cuff("Leg", "Standing", 28, LABS.holm) - cuff("Leg", "Lying", 28, LABS.holm),
    note: "The test moves in 10 mmHg steps, so one run can only show a rise of 0, 10 or more." },
  { id: "cuffSwollenArm", group: "Pumping", name: "Pumping pressure, swollen arm, age 60", unit: "mmHg", kind: "check", source: "modi",
    band: spread(24, 19), model: () => cuff("Arm", "Lying", 60, LABS.modi, "contraction") },
  { id: "cuffSwollen", group: "Pumping", name: "Pumping pressure, swollen leg, sitting", unit: "mmHg", kind: "fitted", source: "unno10",
    band: spread(13.2, 14.9), model: () => cuff("Leg", "Sitting", 58, LABS.unno, "contraction"),
    note: "Thickened vessel. A reading of 0 means no lymph crosses even with the cuff empty." },
  { id: "occluded", group: "Pumping", name: "Highest pressure with the outlet blocked", unit: "mmHg", kind: "guided", source: "olszewski80",
    band: range(12, 70), model: () => occludedPressure(person("Leg", "Lying")),
    note: "Replaces an earlier row against 20 to 50 mmHg from a 1981 summary that did not say whether the outlet was blocked. This paper did block it." },
  { id: "freePeak", group: "Pumping", name: "Highest pressure with lymph flowing freely", unit: "mmHg", kind: "check", source: "olszewski80",
    band: range(5, 30), model: () => run(person("Leg", "Lying")).pump.topPressure },
  { id: "chain", group: "Pumping", name: "Extra load held by a chain three times as long", unit: "%", kind: "guided", source: "razavi",
    band: { low: 50, high: 214, mean: 132, text: "+132% ± 82 (rat)", strict: true },
    model: () => change(ratTail(DEFAULTS, 12), ratTail(DEFAULTS, 36)),
    note: "A rat tail vessel with 12 and then 36 segments, built from that paper's sizes, muscle tension and valves. Human vessels in this model gain much less, because their valves need a push to shut." },
  { id: "rateStanding", group: "Rhythm", name: "Contractions per minute, standing", unit: "/min", kind: "fitted", source: "holm",
    band: spread(1.2, 0.5), model: () => run(person("Leg", "Standing")).pump.frequency },
  { id: "amplitude", group: "Rhythm", name: "Narrowing with each contraction", unit: "%", kind: "check", source: "dixon",
    band: about(39, "39% (rat)"),
    model: () => 100 * (1 - Math.sqrt(1 - run(person("Leg", "Lying")).pump.ejection)),
    note: "Measured in a different animal and a much smaller vessel." },
  { id: "restFlow", group: "Flow", name: "Resting lymph flow in one leg vessel", unit: "µL/min", kind: "check", source: "olszewski80",
    band: about(4.2, "4.2 on average (0.25 mL an hour)"), model: () => run(person("Leg", "Lying")).mean },
  { id: "warm", group: "Flow", name: "Lymph flow gain from a warm foot bath", unit: "%", kind: "guided", source: "olszewski77",
    band: about(117, "+117%"),
    model: () => change(run(person("Leg", "Lying")).mean, run(person("Leg", "Lying", "healthy", { warmth: 2.35 })).mean),
    note: "Warmth now also raises filtration by 40%, measured separately in warmed calves. How that raises filling pressure is an assumption." },
  { id: "exercise", group: "Flow", name: "Lymph flow gain from leg exercise", unit: "%", kind: "fitted", source: "olszewski77",
    band: about(83, "+83% (cycling)"),
    model: () => change(run(person("Leg", "Lying")).mean, run(person("Leg", "Walking")).mean),
    note: "The share of the lymph column left while walking was chosen to match this. The model walks and the volunteers cycled." },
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
