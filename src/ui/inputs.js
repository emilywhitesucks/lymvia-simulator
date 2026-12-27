/** Side panel controls for the Simulate and Contact pages. */
import { DEFAULTS, POSTURES, sitePreset } from "../data/scenarios.js";
import { HELP, INPUTS } from "../data/fields.js";
import { deviceContact } from "../engine/contact.js";
import { clamp } from "../engine/math.js";
import { requestRefresh, renderNav } from "./app.js";
import { byId, optionList } from "./dom.js";
import { state } from "./state.js";

const DEVICE_KEYS = ["od", "support", "clip", "width", "coverage", "force", "modulus", "peakFactor", "pull", "cycles", "stitches", "projected", "transfer"];

/** Inputs that differ from the chosen region, posture and vessel health. */
export function changedInputs(p) {
  const preset = { ...DEFAULTS, ...sitePreset(p.site, p.posture, p.health) };
  return Object.keys(INPUTS).filter((k) => !DEVICE_KEYS.includes(k) && p[k] !== preset[k] && !(p.engine !== "classic" && k === "amp"));
}

function field(key) {
  const [name, min, max, step, unit] = INPUTS[key], value = state.params[key], help = HELP[key];
  return `<div class="field"><div><label for="n_${key}">${name}</label><input type="number" id="n_${key}" value="${value}" min="${min}" max="${max}" step="any"${help ? ` aria-describedby="h_${key}"` : ""}><small>${unit}</small></div>
<input aria-label="${name}" type="range" id="s_${key}" value="${value}" min="${min}" max="${max}" step="${step}">${help ? `<p class="help" id="h_${key}">${help}</p>` : ""}</div>`;
}
function group(title, keys, { note = "", open = false, extra = "" } = {}) {
  const list = keys.filter(Boolean);
  if (!list.length) return "";
  return `<details ${open ? "open" : ""}><summary>${title}</summary><div class="group">${extra}${list.map(field).join("")}${note ? `<p>${note}</p>` : ""}</div></details>`;
}
const choice = (key, name, options) => `<label>${name}<select id="${key}">${optionList(options, state.params[key])}</select></label>`;

function simpleInputs(p) {
  const lymph = p.mode !== "vein", joined = lymph && p.mode !== "lymph";
  return (
    group("Body", ["height", "motion", p.engine !== "classic" && "garment"], { open: true }) +
    group("Vessel", lymph ? [p.engine === "classic" ? "amp" : "strength", p.engine !== "classic" && "age", p.engine !== "classic" && "warmth", "pin", "leak"] : ["dv", "pout"], { open: true }) +
    (joined ? group("Join", ["pout", !p.device && "opening", "terminal"], { open: true }) : "")
  );
}

function allInputs(p) {
  const lymph = p.mode !== "vein", vein = p.mode !== "lymph", joined = lymph && vein, chain = p.engine !== "classic";
  return (
    group("Posture and outside pressure", ["height", "local", chain && "garment", "motion", "motionRate", "breath"], {
      open: true, note: "Choosing a posture resets height, contact pressure and muscle squeeze.",
    }) +
    group("Pumping", lymph ? [chain ? "strength" : "amp", "rate", ...(chain ? ["age", "warmth", "rateGain", "shearGain", "twitch", "conduct"] : [])] : [], { open: true }) +
    group("Valves and join", [lymph && "leak", lymph && chain && "valveBias", joined && "terminal", joined && !p.device && "opening", "throatLength"]) +
    group("Pressures", [lymph && "pin", vein && "pout", !vein && "lymphOut", vein && p.mode !== "end" && "venousDrop", "tissue", lymph && !vein && "column", lymph && chain && "supplyColumn", vein && chain && "veinColumn"], {
      note: "Set at heart level. Gravity is added from the height above.",
    }) +
    group("Vessel size", [lymph && "dl", vein && "dv", lymph && chain && "count", lymph && "length", "stretch"]) +
    group("Wall, fluid and resistance", [lymph && "stiff", lymph && "lymphMu", vein && "veinMu", lymph && "feed", lymph && !vein && chain && "outletR", vein && "runoff", vein && "v50", vein && "vwidth"], {
      note: "R is mmHg·s/µL.",
    }) +
    `<div class="group engineBox"><label>Pump model${`<select id="engine">${optionList({ physiology: "Physiology (version 2)", classic: "Original (version 1)" }, p.engine)}</select>`}</label><p>The original keeps the old two-segment pump with a fixed squeeze. Use it to repeat earlier runs.</p></div>`
  );
}

function contactInputs(p) {
  return (
    (p.design ? '<div class="tail">Dimensions come from CAD &amp; materials. Choose Use manual device there to unlock them.</div>' : "") +
    group("Test configuration", ["od", "support", "clip", "width", "coverage"], {
      open: true, note: "The manual support acts as a rigid tube. Set coverage below 100% for partial contact.",
      extra: choice("stack", "Layer being compressed", { auto: "Auto by configuration", lymph: "Lymph wall", vein: "Vein wall", both: "Overlapped walls" }),
    }) +
    group("Contact mechanics", [p.loading === "force" ? "force" : !deviceContact(p).fromCurve && "modulus", "peakFactor", "tl", "tv"], {
      open: true, note: "Force control uses the total normal load. Gap control uses wall compression. The peak multiplier is a sensitivity assumption.",
      extra: choice("loading", "Control mode", { gap: "Specified cuff gap", force: "Specified normal load" }),
    }) +
    group("Posture and load transfer", ["height", "tissue", "local", "motion", "projected", "transfer"], {
      open: true, note: "External force = pressure × projected area. Only the share you set reaches the cuff.",
    }) +
    group("Tension and cycling", ["stretch", "pull", p.mode !== "lymph" && p.mode !== "vein" && !p.device && "stitches", "cycles"], { note: "Axial pull is a separate applied load." })
  );
}

export function renderInputs() {
  const p = state.params, onContact = state.page === "contact";
  if (state.page !== "flow" && !onContact) return;
  const box = byId(onContact ? "fit" : "settings");
  const openBefore = [...box.querySelectorAll("details")].map((d) => [d.querySelector("summary").textContent, d.open]);
  byId("fit").replaceChildren();
  byId("settings").replaceChildren();
  box.innerHTML = onContact ? contactInputs(p) : state.expert ? allInputs(p) : simpleInputs(p);
  const known = new Map(openBefore);
  for (const d of box.querySelectorAll("details")) {
    const was = known.get(d.querySelector("summary").textContent);
    if (was != null) d.open = was;
  }
  for (const key of ["stack", "loading", "engine"])
    if (byId(key))
      byId(key).onchange = () => {
        p[key] = byId(key).value;
        // The original solver was built around a 60% column in every posture.
        if (key === "engine") p.column = p.engine === "classic" ? 0.6 : POSTURES[p.site][p.posture].column;
        renderNav();
        renderInputs();
        requestRefresh();
      };
  for (const key of Object.keys(INPUTS)) {
    const number = byId("n_" + key), slider = byId("s_" + key);
    if (!number) continue;
    if (p.design && ["od", "support", "clip", "width"].includes(key)) {
      number.disabled = slider.disabled = true;
      continue;
    }
    const set = (value) => {
      const [, min, max] = INPUTS[key];
      p[key] = clamp(["count", "stitches"].includes(key) ? Math.round(value) : value, min, max);
      number.value = slider.value = p[key];
      requestRefresh();
    };
    slider.oninput = () => set(+slider.value);
    number.onchange = () => set(number.value === "" ? p[key] : Number(number.value));
    number.onkeydown = (e) => e.key === "Enter" && number.blur();
  }
}

/** Refresh control values after a preset or suggestion changes them. */
export function resetToPreset() {
  const p = state.params;
  for (const key of changedInputs(p)) p[key] = { ...DEFAULTS, ...sitePreset(p.site, p.posture, p.health) }[key];
}
