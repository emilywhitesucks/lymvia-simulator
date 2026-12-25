/** Turns a result into plain sentences and useful next steps. No interface code here. */
import { posturePreset } from "../data/scenarios.js";

const n0 = (x) => String(Math.round(x));
const n1 = (x) => (Math.abs(x) < 10 ? x.toFixed(1) : n0(x));

/** `tone` is "good", "weak" or "back". Suggestions carry the input changes they would make. */
export function explain(r) {
  const p = r.p;
  if (p.mode === "vein")
    return {
      tone: r.mean > 0 ? "good" : "back",
      headline: r.mean > 0 ? "Blood is moving toward the heart." : "Blood is moving backward.",
      points: ["This view shows the vein alone. Muscle squeezes push blood along, and breathing changes the pressure it empties into."],
      suggestions: [],
    };
  const joined = p.mode !== "lymph";
  const outlet = joined ? r.b.vein : r.b.downstream;
  const climb = outlet - r.b.lymph;
  const small = joined ? 0.5 : 0.2;
  const tone = r.mean < -small / 2 ? "back" : r.mean < small || r.back > r.forward * 0.6 ? "weak" : "good";
  const headline = {
    good: joined ? "Lymph is draining into the vein." : "Lymph is moving up the limb.",
    weak: joined ? "Very little lymph gets into the vein." : "The vessel is barely keeping lymph moving.",
    back: joined ? "Blood is pushing back into the lymph vessel." : "Lymph is slipping back down the limb.",
  }[tone];

  const points = [];
  const where = joined ? "The vein" : "The outlet";
  if (climb > 1)
    points.push(`${where} sits at ${n0(outlet)} mmHg and the vessel fills at ${n0(r.b.lymph)}. It has to pump uphill by ${n0(climb)} mmHg.`);
  else points.push(`${where} sits at ${n0(outlet)} mmHg and the vessel fills at ${n0(r.b.lymph)}. Lymph can drain without much pumping.`);
  if (r.pump)
    points.push(
      `The vessel contracts ${n1(r.pump.frequency)} times a minute and empties about ${n0(100 * r.pump.ejection)}% of its volume each time.`,
    );
  if (p.height > 20)
    points.push(`The vessel is ${n0(p.height)} cm below the heart. ${p.veinColumn < 0.9 ? "Walking keeps the vein partly empty, which removes most of that weight." : "Everything above it adds weight."}`);
  if (joined && r.back > 0.5)
    points.push(`${n1(r.back)} µL/min runs backward through the join. ${p.terminal > 50 ? "Nothing in this join stops it." : "The join blocks part of it."}`);
  if (!joined && r.back > r.forward * 0.2 && p.leak > 1) points.push("Leaky valves let some lymph fall back between contractions.");

  const suggestions = [];
  const upright = p.posture === "Sitting" || p.posture === "Standing";
  if (upright) {
    suggestions.push({ label: "Start walking", patch: posturePreset(p.site, "Walking") });
    if (!p.garment && r.pump) suggestions.push({ label: "Add 20 mmHg compression", patch: { garment: 20 } });
    suggestions.push({ label: "Lie down", patch: posturePreset(p.site, "Lying") });
  } else {
    suggestions.push({ label: "Stand up", patch: posturePreset(p.site, "Standing") });
    if (p.warmth === 1 && r.pump) suggestions.push({ label: "Warm the skin", patch: { warmth: 2 } });
  }
  if (!joined) suggestions.push({ label: "Join it to a vein", patch: { mode: "side" } });
  return { tone, headline, points, suggestions: suggestions.slice(0, 3) };
}
