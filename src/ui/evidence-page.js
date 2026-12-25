/** Model check page: published measurements beside live model output. */
import { SOURCES } from "../data/evidence.js";
import { pause } from "../engine/experiments.js";
import { TARGETS, validate } from "../engine/validation.js";
import { byId, plain } from "./dom.js";
import { cite } from "./sources.js";
import { state } from "./state.js";

const VERDICT = { inside: ["✓", "Matches"], close: ["≈", "Near"], miss: ["✕", "Misses"], none: ["–", "No result"] };
/** Descriptions in words already carry their unit. */
const withUnit = (t) => {
  const text = t.bandText ?? t.band.text;
  return /\d$/.test(text) ? `${text} ${t.unit}` : text;
};
let rows = null, running = false;

export async function renderEvidence() {
  draw();
  if (rows || running) return;
  running = true;
  const found = [];
  await validate({ onRow: (r) => { found.push(r); if (state.page === "evidence") draw(found); }, wait: pause });
  rows = found;
  running = false;
  if (state.page === "evidence") draw();
}

function draw(partial) {
  const list = rows ?? partial ?? [], done = list.length === TARGETS.length;
  const score = (...kinds) => {
    const some = list.filter((r) => kinds.includes(r.kind));
    return `${some.filter((r) => r.verdict === "inside").length} of ${some.length}`;
  };
  const row = (t) => {
    const r = list.find((x) => x.id === t.id), { low, high } = t.band, v = r?.value;
    const lo = Math.min(low, v ?? low), hi = Math.max(high, v ?? high), pad = (hi - lo) * 0.12 || 1, X = (x) => (100 * (x - lo + pad)) / (hi - lo + 2 * pad);
    const [icon, word] = VERDICT[r?.verdict] ?? ["", "Running"];
    return `<div class="check"><div><b>${t.name}</b><small>${cite([t.source])}. Measured ${withUnit(t)}</small>${t.note ? `<small>${t.note}</small>` : ""}</div>
<div class="range" role="img" aria-label="Accepted range ${plain(low, 1)} to ${plain(high, 1)}, model ${plain(v, 1)} ${t.unit}"><i style="left:${X(low)}%;width:${X(high) - X(low)}%"></i>${v == null ? "" : `<u class="${r.verdict}" style="left:${X(v)}%"></u>`}<small style="left:${X(low)}%">${plain(low, 0)}</small><small style="left:${X(high)}%">${plain(high, 0)}</small></div>
<div class="modelValue"><b>${v == null ? "…" : plain(v, Math.abs(v) < 10 ? 1 : 0)}</b> ${t.unit}</div><div class="verdict ${r?.verdict ?? ""}">${icon} ${word}</div></div>`;
  };
  const block = (title, text, kind) => `<article class="padded"><h2>${title}</h2><p>${text}</p><div class="checks">${TARGETS.filter((t) => t.kind === kind).map(row).join("")}</div></article>`;
  byId("evidence").innerHTML = `<article class="padded"><h1>${done ? `The model matches ${score("check", "guided")} published measurements` : `Checking the model, ${list.length} of ${TARGETS.length}`}</h1>
<p>Each row runs the simulator now, in your browser, and sets the answer beside a published measurement. The pale band is the accepted range and the marker is the model.</p>
<p>Human studies of small lymph vessels are few and vary widely, so many of these ranges are broad. Falling inside one is a low bar. It does not make the model fit for treating anyone.</p>
${done ? `<p><b>${score("check")}</b> untouched checks match. This is the fairest test. <b>${score("guided")}</b> match after the model was improved. Values fitted on purpose are not counted.</p>` : ""}</article>
${block("Untouched checks", "These measurements were not used to set or change the model.", "check")}
${block("Matched after improvement", "Earlier versions missed or nearly missed five of these. The added physics and lab procedures come from other papers, but we watched these results while working, so they are a weaker test. Changing one main input by 10 to 40% moves at most one of them out of range.", "guided")}
${block("Used to set the model", "A value was chosen so the model would match, so agreement here proves little.", "fitted")}
<article class="padded"><h2>What this model cannot tell you</h2><ul class="plainList">
<li>Whether a join will stay open. Published rates in patients range widely (${cite(["fabi"])}), and in dogs about half stayed open (${cite(["tourani"])}). Clotting and healing are not modelled.</li>
<li>How a particular patient will respond. No patient data were used to tune it to a person.</li>
<li>How strong human leg vessels really are. Muscle strength comes from the thoracic duct (${cite(["telinius"])}), a much larger vessel.</li>
<li>How human valves behave. Their rules come from rat vessels (${cite(["davis"])}) with corrections for size and for how valves behave in a chain.</li>
<li>What a blocked vein does to lymph flow. One study found leg flow halved (${cite(["olszewski77"])}). The model has no link between the two.</li>
<li>How strong diseased vessels are. The stages come from biopsies (${cite(["mihara"])}). The numbers attached to them are assumptions.</li></ul></article>
<article class="padded"><h2>Sources behind the physiology</h2><div class="sourceList">${Object.values(SOURCES).map((s) => `<div><a href="${s.url}" target="_blank" rel="noopener">${s.title}</a><small>${s.who}. ${s.use}</small></div>`).join("")}</div></article>`;
}
