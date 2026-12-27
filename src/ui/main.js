/** Start-up: connects the page's fixed controls and starts the animation. */
import { DEFAULTS, HEALTH, MODES, POSTURES, SITES, healthPreset, posturePreset } from "../data/scenarios.js";
import { CURVES, ENDPOINTS } from "../data/fields.js";
import { veinWidth } from "../engine/classic.js";
import { lymphWidth } from "../engine/lymphatic.js";
import { validateSettings } from "../engine/validate.js";
import { applyPatch, refresh, renderNav, showPage } from "./app.js";
import { benchMessage, fillBench } from "./bench.js";
import { byId, download, escapeHtml, fmt, isValid, openDialog } from "./dom.js";
import { comparePumps, paint, wirePlayback } from "./flow.js";
import { adoptDesign } from "./library.js";
import { RUNS_KEY, compareScenarios, defaultRunName, downloadCsv, exportReport, exportResults, makeRecord, persistRuns, sideBySide, traceTable } from "./runs.js";
import { readLink, setupLink } from "./share.js";
import { startStage } from "./stage-panel.js";
import { state } from "./state.js";

wirePlayback();

byId("on").onchange = () => applyPatch({ device: byId("on").checked });
byId("read").onclick = () => showPage("evidence");
byId("close").onclick = () => byId("modal").close();

byId("link").onclick = async () => {
  const url = setupLink(state.params);
  history.replaceState(null, "", url);
  let copied = true;
  try {
    await navigator.clipboard.writeText(url);
  } catch {
    copied = false;
  }
  const extras = state.params.device && state.params.design ? " The CAD design is not included." : "";
  openDialog("Share this setup", `<p>${copied ? "Link copied." : "Copy the link below."} Anyone who opens it sees the same inputs. Bench data and notes are left out.${extras}</p><input readonly aria-label="Link" value="${escapeHtml(url)}" style="width:100%">`);
};

/** Compare dialog */
byId("compare").onclick = () => {
  const p = state.params;
  openDialog("Compare scenarios", `<p>Everything else in your setup stays the same.</p><div class="actions"><button id="byPosture">Four postures</button><button id="byHealth">Four vessel conditions</button><button id="byGarment">Compression levels</button><button id="byMode">Four connections</button><button id="byPump">What each pump adds</button><button id="byDevice">With and without device</button><button id="allRuns">Every preset (48)</button></div>`);
  const on = (id, title, rows, note) => (byId(id).onclick = () => compareScenarios(title, rows(), note));
  on("byPosture", "Postures", () => Object.keys(POSTURES[p.site]).map((k) => [k, { ...p, ...posturePreset(p.site, k) }]), "Each posture sets height, contact pressure and muscle squeeze.");
  on("byHealth", "Vessel conditions", () => Object.keys(HEALTH).map((k) => [HEALTH[k].label, { ...p, ...healthPreset(p.site, k) }]), "Each condition sets vessel size, strength, stiffness, valve leak, filling pressure and outflow resistance.");
  on("byGarment", "Compression levels", () => [0, 10, 20, 30, 40].map((g) => [g ? g + " mmHg" : "None", { ...p, garment: g }]), "Steady squeeze from a stocking or sleeve.");
  on("byMode", "Connections", () => Object.keys(MODES).map((k) => [MODES[k], { ...p, mode: k }]), "Each row reports flow at its own outlet or join. The vein row is blood, the others are lymph.");
  on("byDevice", "With and without device", () => [["Bare", { ...p, device: false }], ["Support and cuff", { ...p, device: true }]], "The rigid bore changes resistance. Wall compression is worked out separately.");
  byId("byPump").onclick = comparePumps;
  byId("allRuns").onclick = () => {
    byId("dialogBody").innerHTML = "<p>Solving 48 scenarios. This takes a few seconds.</p>";
    setTimeout(() => {
      if (!byId("modal").open) return;
      const rows = [];
      for (const site in POSTURES)
        for (const posture in POSTURES[site])
          for (const mode in MODES)
            rows.push([[site, posture, MODES[mode]].join(" / "), { ...p, site, mode, dv: SITES[site].dv, rate: SITES[site].rate, ...healthPreset(site, p.health), ...posturePreset(site, posture) }]);
      compareScenarios("Every preset", rows, "Uses the vessel condition you have chosen. Other settings come from the current setup.");
    }, 30);
  };
};

try {
  state.runs = JSON.parse(localStorage.getItem(RUNS_KEY) || "[]");
  if (!Array.isArray(state.runs)) state.runs = [];
} catch {
  state.storageOk = false;
}

byId("save").onclick = () => {
  const e = makeRecord(defaultRunName(), state.result);
  openDialog(
    "Export current run",
    '<p>The full report includes a results table, separate inputs, part properties if applied, a 120-second trace and reloadable settings. All CSVs include units. Blank cells indicate unavailable values.</p><div class="actions"><button id="full" class="primary">Full report ZIP</button><button id="oneRow">Results CSV</button><button id="allParameters">Inputs &amp; outcomes CSV</button><button id="asCSV">Time history CSV</button><button id="asJSON">Run settings JSON</button></div>',
  );
  byId("full").onclick = () => exportReport([e]);
  byId("allParameters").onclick = () =>
    downloadCsv("Lymvia-inputs-outcomes-" + e.id.slice(0, 8), sideBySide([e]));
  byId("oneRow").onclick = () => exportResults([e]);
  byId("asCSV").onclick = () =>
    downloadCsv(
      "Lymvia-trace-" + e.id.slice(0, 8),
      traceTable(e, state.result),
    );
  byId("asJSON").onclick = () =>
    download(
      "Lymvia-run-" + e.id.slice(0, 8) + ".json",
      JSON.stringify(e.config, null, 2),
      "application/json",
    );
};

byId("capture").onclick = function () {
  if (isValid(state.result)) {
    openDialog(
      "Save current run",
      '<p>Save the active inputs, applied design and results in this browser. Draft edits stay separate.</p><div class="group"><label>Run name<input id="runLabel" maxlength="130" value="' +
        escapeHtml(defaultRunName()) +
        '"></label></div><button id="confirmSave" class="primary">Save to Runs</button>',
    );
    byId("confirmSave").onclick = () => {
      const e = makeRecord(
        byId("runLabel").value.trim() || defaultRunName(),
        state.result,
      );
      state.selectedRuns.add(e.id);
      state.runs.push(e);
      persistRuns();
      byId("modal").close();
      showPage("runs");
    };
  }
};

/** Bench data page */
  for (const [e, t] of Object.entries(ENDPOINTS)) {
  const n = document.createElement("label");
  n.textContent = t;
  const a = document.createElement("input");
  a.type = "number";
  a.min = 0;
  a.step = "any";
  a.id = e;
  a.placeholder = "Unmeasured";
  n.append(a);
  byId(
    ["tear", "uts", "area", "ring", "stitch"].includes(e) ? "tensileFields" : e === "burst" ? "burstFields" : "compFields",
  ).append(n);
}

byId("axis").onchange = () =>
  (byId("gauge").disabled = byId("axis").value !== "mm");

byId("apply").onclick = () => {
  try {
    const e = {
      ...state.params,
      testNote: byId("testNote").value,
      fixture: byId("fixture").value,
    };
    for (const t in ENDPOINTS) {
      e[t] = byId(t).value === "" ? null : +byId(t).value;
    }
    for (const t of CURVES) {
      const n = byId(t).value.trim();
      e[t] = n
        ? n.split(/\r?\n/).map((e) =>
            e
              .trim()
              .split(/[,\t]/)
              .map((e) => (e.trim() ? Number(e) : NaN)),
          )
        : [];
    }
    if (byId("axis").value === "mm" && e.tensile.length) {
      const t = +byId("gauge").value;
      if (!(t > 0)) {
        throw Error("Enter a positive gauge length in mm.");
      }
      for (const n of e.tensile) {
        n[0] = (100 * n[0]) / t;
      }
    }
    state.params = validateSettings(e);
    refresh();
    fillBench();
    benchMessage(
      "Applied. " +
        (state.result.contact?.testFailure != null
          ? "Axial failure load " +
            fmt(state.result.contact.testFailure) +
            " mN. "
          : "Axial failure load is still unmeasured. ") +
        (state.params.inflation.length
          ? "The inflation curve makes the vessel " + lymphWidth(state.params).toFixed(2) + " mm wide when full. "
          : "") +
        (state.params.veinInflation.length
          ? "The vein curve makes the vein " + veinWidth(state.params).toFixed(2) + " mm wide when full. "
          : "") +
        "See Contact & force for comparisons. Export settings to keep this run.",
    );
  } catch (e) {
    benchMessage(e.message, true);
  }
};

byId("clear").onclick = () => {
  openDialog(
    "Clear bench data?",
    "<p>This removes the current specimen inputs and restores the theoretical wall model. Export your settings first to keep the measurements.</p><button id='confirmClear'>Clear these entries</button>",
  );
  byId("confirmClear").onclick = () => {
    for (const e of [
      ...CURVES,
      ...Object.keys(ENDPOINTS),
      "fixture",
      "testNote",
    ]) {
      state.params[e] = structuredClone(DEFAULTS[e]);
    }
    byId("modal").close();
    fillBench();
    refresh();
    benchMessage("Theoretical model active.");
  };
};

byId("load").onclick = () => byId("file").click();

byId("file").onchange = async (e) => {
  try {
    const t = e.target.files[0];
    if (!t) {
      return;
    }
    if (t.size > 3e6) {
      throw Error("Choose a Lymvia JSON file smaller than 3 MB.");
    }
    const n = validateSettings(JSON.parse(await t.text()));
    state.params = n;
    if (state.params.design) {
      adoptDesign(state.params.design);
    }
    state.time = 0;
    fillBench();
    renderNav();
    refresh();
    benchMessage(
      "Loaded run for " +
        state.params.site +
        ", " +
        state.params.posture +
        ", " +
        MODES[state.params.mode] +
        ".",
    );
  } catch (e) {
    benchMessage(e.message, true);
  }
  e.target.value = "";
};

/** Reset keeps bench measurements, which are slow to re-enter. */
byId("reset").onclick = () => {
  const kept = Object.fromEntries([...CURVES, ...Object.keys(ENDPOINTS), "fixture", "testNote"].map((k) => [k, state.params[k]]));
  state.params = { ...structuredClone(DEFAULTS), ...kept };
  state.time = 0;
  state.pinned = null;
  history.replaceState(null, "", location.pathname + location.search);
  showPage("flow");
};

const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
if (calm) byId("play").click();
let resizing = 0;
addEventListener("resize", () => {
  clearTimeout(resizing);
  resizing = setTimeout(() => (state.page === "flow" ? paint() : ["day", "explore"].includes(state.page) && refresh()), 150);
});

const shared = readLink();
if (shared) state.params = shared;
fillBench();
showPage("flow");
startStage();

requestAnimationFrame(function tick(now) {
  if (!state.lastFrame) state.lastFrame = now;
  if (state.playing && state.page === "flow" && isValid(state.result)) {
    state.time = (state.time + Math.min(0.15, (now - state.lastFrame) / 1e3) * Number(byId("speed").value)) % 120;
    const charts = now - state.lastPaint > 90;
    paint(charts);
    if (charts) state.lastPaint = now;
  }
  state.lastFrame = now;
  requestAnimationFrame(tick);
});
