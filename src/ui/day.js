/** Daily life page: a day of postures, limb swelling and what one join moves. */
import { HEALTH } from "../data/scenarios.js";
import { SCHEDULES, simulateDay, STILL } from "../engine/tissue.js";
import { COLOR, lineChart } from "./charts.js";
import { byId, plain, metric, table } from "./dom.js";
import { cite } from "./sources.js";
import { state } from "./state.js";

const KEYS = ["Sitting", "Standing", "Walking"];
const clock = (h) => `${String(Math.floor((h + 7) % 24)).padStart(2, "0")}:${String(Math.round((h % 1) * 60) % 60).padStart(2, "0")}`;

export function renderDay() {
  const day = (state.day ??= { schedule: "typical", hours: { ...SCHEDULES.typical.hours }, garment: 0, still: STILL, connections: 1 });
  const p = state.params;
  const slider = (id, name, min, max, step, value, unit, help) =>
    `<div class="field"><div><label for="${id}">${name}</label><output id="${id}_out">${value} ${unit}</output></div><input type="range" id="${id}" min="${min}" max="${max}" step="${step}" value="${value}">${help ? `<p class="help">${help}</p>` : ""}</div>`;
  byId("day").innerHTML = `<div class="panel"><div class="column" id="dayOut"></div><aside><div class="heading"><h2>The day</h2></div>
<div class="group first"><label>Pattern<select id="schedule">${Object.entries(SCHEDULES).map(([k, s]) => `<option value="${k}" ${day.schedule === k ? "selected" : ""}>${s.label}</option>`).join("")}<option value="own" ${day.schedule === "own" ? "selected" : ""}>My own hours</option></select></label>
${KEYS.map((k) => slider("h_" + k, k, 0, 16, 0.5, day.hours[k], "h")).join("")}<p id="lyingHours"></p></div>
<details open><summary>Treatment</summary><div class="group">${slider("dayGarment", "Compression while awake", 0, 40, 1, day.garment, "mmHg") + slider("dayJoins", "Number of joins (LVA)", 0, 6, 1, day.connections, "", "Each is treated as identical and independent.")}</div></details>
<details open><summary>Movement</summary><div class="group">${slider("dayStill", "Upright time spent completely still", 0, 100, 5, Math.round(100 * day.still), "%", "Small movements empty the veins. 20% matches the normal daily swelling of healthy workers.")}</div></details>
<div class="tail">Uses the ${p.site.toLowerCase()} and ${HEALTH[p.health].label.toLowerCase()} vessel chosen above.</div></aside></div>`;
  const later = () => {
    clearTimeout(state.dayTimer);
    state.dayTimer = setTimeout(compute, 60);
  };
  const lying = () => 24 - KEYS.reduce((a, k) => a + day.hours[k], 0);
  const showLying = () => (byId("lyingHours").textContent = `Lying down: ${lying()} h`);
  showLying();
  byId("schedule").onchange = (e) => {
    day.schedule = e.target.value;
    if (SCHEDULES[day.schedule]) day.hours = { ...SCHEDULES[day.schedule].hours };
    renderDay();
  };
  for (const k of KEYS)
    byId("h_" + k).oninput = (e) => {
      const others = KEYS.filter((o) => o !== k).reduce((a, o) => a + day.hours[o], 0);
      day.hours[k] = Math.min(+e.target.value, 24 - others);
      day.hours.Lying = lying();
      e.target.value = day.hours[k];
      byId("h_" + k + "_out").textContent = day.hours[k] + " h";
      byId("schedule").value = day.schedule = "own";
      showLying();
      later();
    };
  const bind = (id, key, unit, scale = 1) =>
    (byId(id).oninput = (e) => {
      day[key] = e.target.value * scale;
      byId(id + "_out").textContent = `${e.target.value} ${unit}`;
      later();
    });
  bind("dayGarment", "garment", "mmHg");
  bind("dayJoins", "connections", "");
  bind("dayStill", "still", "%", 0.01);
  byId("dayOut").innerHTML = '<article class="padded"><p>Working through a week…</p></article>';
  later();
}

function compute() {
  if (state.page !== "day") return;
  const day = state.day, p = state.params;
  const own = simulateDay(p, day), bare = day.garment ? simulateDay(p, { ...day, garment: 0 }) : null;
  if (own.fail || bare?.fail) {
    byId("dayOut").innerHTML = '<article class="padded"><h1>This day could not be solved</h1><p>One posture did not converge, or the device does not fit. Undo recent input changes in Simulate, then come back.</p></article>';
    return;
  }
  const limb = p.site === "Arm" ? "arm" : "leg";
  const level = own.evening < 0.3 ? "The model shows almost no daily swelling."
    : own.evening < 1 ? `The ${limb} swells less than an average healthy workday.`
    : own.evening < 2.6 ? "Swelling is close to an average healthy workday."
    : own.evening < 6 ? `The ${limb} swells more than an average healthy workday.`
    : `The ${limb} swells well beyond an average healthy workday.`;
  const carry = own.evening < 0.3 ? "" : own.morning > 0.5 ? `About ${plain(own.morning, 1)}% is still there in the morning.` : "It clears overnight.";
  const caution = day.garment ? "This probably makes compression look too effective. The model passes the garment's full pressure to the tissue, and it was only checked on healthy legs." : "";
  let h = 0;
  const strips = own.plan.map((b) => ({ from: h, to: (h += b.hours), label: b.posture, tone: b.posture.toLowerCase() }));
  byId("dayOut").innerHTML = `<article><div class="summary ${own.evening < 2.6 ? "good" : own.evening < 6 ? "weak" : "back"}"><h1>${level}</h1>${[carry, caution].filter(Boolean).map((t) => `<p>${t}</p>`).join("")}</div>
<div class="metrics">${metric("Peak swelling", plain(own.evening, 1), "% of limb volume") + metric("Left by morning", plain(own.morning, 1), "% of limb volume") + metric("Moved by the joins", day.connections ? plain(own.drained, 0) : "—", `mL a day, ${day.connections} join${day.connections === 1 ? "" : "s"}`, own.drained < 0 ? "warn" : "") + metric("Vein pushes back", plain(own.reverseHours, 0), "hours a day")}</div></article>
<article class="padded"><h2>Swelling through a settled day</h2><div id="dayChart"></div></article>
<article class="padded"><h2>What each posture does</h2>${table(
    ["Posture", "Hours", "Vein pressure (mmHg)", "Lymph vessel alone (µL/min)", "One join (µL/min)"],
    Object.entries(own.postures).map(([k, v]) => [k, day.hours[k], plain(v.vein, 0), plain(v.own, 1), `<span class="${v.lva < 0 ? "warn" : ""}">${plain(v.lva, 1)}</span>`]),
  )}<p>Vein pressure is averaged over still and moving time. The join column uses the still posture, so standing looks as bad as it can get.</p></article>
<article class="padded"><h2>How far to trust this</h2><p>Swelling is fitted to eight hours of sitting (${cite(["kurosawa"])}) and to the average working day of healthy men (${cite(["krijnen"])}), where legs grew 1.6 to 1.8%. Healthy people vary a lot around that average. Without further fitting it lands near four hours of sitting (${cite(["singh"])}) and agrees that 11 to 21 mmHg stockings prevent swelling (${cite(["partsch04"])}). It probably overstates what stockings do, most of all light ones and in damaged limbs, which it was never checked against. Damaged vessels lower the vein pressure a limb can tolerate, scaled from pump strength. That link is an assumption with no direct test.</p>
<p>One join moves millilitres a day against a limb of about ${plain(own.limb / 1000, 1)} litres. The model counts that volume only. It leaves out protein, inflammation, tissue hardening and clotting, and it does not predict whether a join stays open. The lasting swelling of lymphedema is much larger than this daily change.</p></article>`;
  const points = (d) => d.trace.map((t) => [t.hour, t.V]);
  lineChart("dayChart", {
    label: "Limb swelling over 24 hours",
    series: [{ name: day.garment ? "With compression" : "Swelling", color: COLOR.lymph, points: points(own) }, ...(bare ? [{ name: "Without compression", color: COLOR.back, points: points(bare), dash: true }] : [])],
    x: { label: "Time of day, waking at 07:00", min: 0, max: 24, ticks: [0, 4, 8, 12, 16, 20, 24], format: clock },
    y: { label: "Extra volume, % of limb", unit: "%", min: 0 },
    strips,
  });
}
