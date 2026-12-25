/**
 * Guided experiments. Each asks for a prediction, then runs the model live.
 * `answer` is the option the model should support. test/lessons.test.js checks every one.
 */
import { healthPreset, posturePreset } from "./scenarios.js";

const leg = (posture, extra = {}, health = "healthy") => ({ site: "Leg", posture, health, extra });
const arm = (posture, extra = {}, health = "healthy") => ({ site: "Arm", posture, health, extra });

export const LESSONS = [
  {
    id: "gravity", title: "Standing up", minutes: 1,
    intro: "A lymph vessel near the ankle has to lift lymph toward the heart. Lying down, there is almost nothing to lift against.",
    question: "When does a healthy leg vessel move the most lymph?",
    options: ["Lying down", "Sitting", "Standing still"], answer: 0,
    measure: "flow", runs: [["Lying down", leg("Lying")], ["Sitting", leg("Sitting")], ["Standing still", leg("Standing")]],
    why: "Upright, vein pressure climbs a lot while filling pressure in the skin rises only a little. The vessel still beats, but each beat pushes against a taller column. How much of that column rests on the lymph outlet has not been measured. The model uses 40%, because direct sampling found that posture changes leg flow only a little.",
    sources: ["franzeck", "olszewski02"],
  },
  {
    id: "rhythm", title: "The vessel fights back", minutes: 1,
    intro: "Lymph vessels set their own rhythm. Stretching the wall makes them fire sooner.",
    question: "What happens to the number of contractions when you stand up?",
    options: ["It drops", "It stays the same", "It roughly doubles"], answer: 2,
    measure: "frequency", runs: [["Lying down", leg("Lying")], ["Standing still", leg("Standing")]],
    why: "Standing fills and stretches the vessel, and stretch speeds the pacemaker. People measured with a near-infrared camera went from about 0.5 to 1.2 contractions a minute. The model was tuned to that result, so this shows the mechanism and does not test it.",
    sources: ["holm", "bertram18"],
  },
  {
    id: "walking", title: "Walking and the join", minutes: 1,
    intro: "Some people with lymphedema have a lymph vessel joined to a small vein, called an LVA. The hope is that lymph drains into the vein.",
    question: "A healthy leg vessel is joined to a vein. In which posture does blood win and push back?",
    options: ["Lying down", "Standing still", "Walking"], answer: 1,
    measure: "flow", runs: [["Lying down", leg("Lying", { mode: "side" })], ["Standing still", leg("Standing", { mode: "side" })], ["Walking", leg("Walking", { mode: "side" })]],
    why: "Standing still leaves a full column of blood in the vein, near 80 mmHg at the ankle. Each walking step empties the vein, so pressure falls to about 21 and lymph can get in again.",
    sources: ["noddeland", "kang"],
  },
  {
    id: "damage", title: "Damaged vessels", minutes: 2,
    intro: "In lymphedema, vessels stretch, then thicken, then scar. Doctors can test the pump by inflating a cuff and finding the highest pressure lymph still gets past.",
    question: "How does a scarred vessel compare with a healthy one on the cuff test, lying down?",
    options: ["About the same", "Around a fifth as strong", "Stronger, because the wall is stiff"], answer: 1,
    measure: "cuff", runs: [["Healthy", leg("Lying")], ["Stretched", leg("Lying", {}, "ectasis")], ["Thickened", leg("Lying", {}, "contraction")], ["Scarred", leg("Lying", {}, "sclerosis")]],
    why: "Muscle is replaced by scar, so the vessel cannot build pressure. The order of the stages comes from biopsies. The exact strengths here are assumptions guided by cuff readings in patients.",
    sources: ["mihara", "unno10"],
  },
  {
    id: "stocking", title: "What a stocking does", minutes: 1,
    intro: "A compression stocking squeezes the tissue around the vessel from outside.",
    question: "You are sitting with a healthy leg. What does a 20 mmHg stocking do to lymph flow?",
    options: ["Raises it", "Lowers it, because the vessel is squashed", "Nothing"], answer: 0,
    measure: "flow", runs: [["No stocking", leg("Sitting")], ["20 mmHg stocking", leg("Sitting", { garment: 20 })]],
    why: "The stocking also squeezes the tissue that fills the vessel, so the push at the entrance goes up while the outlet stays put. This is a prediction. The studies below found higher pumping pressure and less swelling with stockings, and neither measured lymph flow.",
    sources: ["sugisawa", "partsch04"],
  },
  {
    id: "armleg", title: "Arm or leg", minutes: 1,
    intro: "The same operation is done in arms and legs. The main difference is how far each sits below the heart.",
    question: "Sitting, with a thickened vessel, where does the join still drain?",
    options: ["The arm", "The leg", "Both equally"], answer: 0,
    measure: "flow", runs: [["Arm, sitting", arm("Sitting", { mode: "side" }, "contraction")], ["Leg, sitting", leg("Sitting", { mode: "side" }, "contraction")]],
    why: "A resting hand is only a little below the heart. The ankle is about 55 cm below, and the vein there carries that whole column. Flow measured during surgery was also higher in arms.",
    sources: ["misere", "kim"],
  },
  {
    id: "warmth", title: "Warm skin", minutes: 1,
    intro: "Warming the skin to about 40 °C makes the vessel contract roughly 2.4 times as often.",
    question: "What happens to lymph flow?",
    options: ["It falls, because fast beats fill poorly", "It hardly changes", "It more than doubles"], answer: 2,
    measure: "flow", runs: [["Normal skin", leg("Lying")], ["Warm skin", leg("Lying", { warmth: 2.35 })]],
    why: "Two things change at once. The vessel beats faster, and warm tissue leaks more fluid, so there is more lymph to move. Warm foot baths raised flow by 117% in one study. The model gives a little more than that.",
    sources: ["olszewski77", "hyman"],
  },
];

export function lessonParams(defaults, sites, { site, posture, health, extra }) {
  return { ...structuredClone(defaults), site, dv: sites[site].dv, rate: sites[site].rate, ...healthPreset(site, health), ...posturePreset(site, posture), ...extra };
}

export const GLOSSARY = [
  ["Lymph", "Clear fluid that leaves the blood, passes through tissue and drains back through its own vessels."],
  ["Lymphangion", "One pumping segment of a lymph vessel, with a valve at each end. A chain of them works like a row of small hearts."],
  ["Valve", "Two thin flaps that let lymph go one way. They need a small backward push to close."],
  ["Net flow", "Forward flow minus backward flow, averaged over many contractions."],
  ["µL/min", "Microlitres per minute. A drop of water is about 50 µL."],
  ["mmHg", "The unit used for blood pressure. A 13.6 mm column of water weighs 1 mmHg."],
  ["Filling pressure", "Pressure pushing lymph from tissue into the first segment."],
  ["Pumping pressure", "The highest cuff pressure that lymph still gets past. It measures pump strength."],
  ["Ejection fraction", "Share of a segment's volume pushed out by one contraction."],
  ["Lymphedema", "Lasting swelling from lymph that cannot drain."],
  ["LVA", "Lymphovenous anastomosis. A surgeon joins a lymph vessel to a small vein so lymph can drain into blood."],
  ["End-to-end, end-to-side", "Two ways to make the join. The lymph vessel meets the cut end of the vein, or its side."],
  ["Reflux", "Flow in the wrong direction."],
  ["Wall shear", "Drag of moving fluid on the vessel lining. Fast flow relaxes the muscle."],
  ["Transmural pressure", "Pressure inside minus pressure outside. It decides how stretched the vessel is."],
];
