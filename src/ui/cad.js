import {
  MATERIALS,
  PART_ROLES,
  applyMaterial,
  freshDesign,
  materialLabel,
  newPart,
} from "../data/materials.js";
import { MODES } from "../data/scenarios.js";
import { INPUTS } from "../data/fields.js";
import { deviceContact, screenDevice } from "../engine/contact.js";
import { applyDesign, ringOverlap, validateDesign } from "../engine/design.js";
import { simulate } from "../engine/index.js";
import {
  byId,
  download,
  escapeHtml,
  fmt,
  isValid,
  openDialog,
  optionList,
  table,
} from "./dom.js";
import { refresh, showPage } from "./app.js";
import { MAX_TRIANGLES, exampleCoil, measurePart, meshCache } from "./mesh.js";
import { mountScene, roleSwatch, sceneMarkup } from "./assembly.js";
import {
  LYMVIA_MAGIC,
  importParts,
  loadMeshes,
  loadSolutions,
  openDesign,
  readLymviaFile,
  saveSolutionRecord,
  uniqueName,
  withStore,
} from "./library.js";
import { compareScenarios } from "./runs.js";
import { state } from "./state.js";

export function renderCad() {
  const e = state.design.parts[state.partIndex];
  const r = MATERIALS[e.grade];
  const l = ["inner", "outer"].includes(e.role);
  const d = (t, n, a = "number") =>
    "<label>" +
    n +
    '<input data-part="' +
    t +
    '" ' +
    (a === "number" ? 'type="number" min="0" step="any"' : 'maxlength="100"') +
    ' value="' +
    escapeHtml(e[t]) +
    '"></label>';
  byId("cad").innerHTML =
    `<article class="solutionBox">\n <div class="solutionBar">\n <label class="nameField">Solution name<input id="designName" maxlength="80" value="${escapeHtml(state.design.name)}"></label>\n <div class="actions"><button id="saveSolution" class="primary">${state.solutionId ? "Save changes" : "Save solution"}</button><button id="copySolution">Save a copy</button><button id="newSolution">New solution</button>\n <button id="libraryBtn">Saved solutions</button><button id="exportSolution">Export solution</button></div></div>\n <div id="libraryShelf"></div>\n <div class="solutionFoot"><span id="saveState"></span><span id="designMessage" role="status"></span></div>\n </article>\n <div class="cadGrid"><div class="column">\n <article><div class="heading"><h1>Device on the vessel</h1><span class="minor">${MODES[state.params.mode]}, ${state.params.site}</span></div>\n <div id="design3d">${sceneMarkup()}</div>\n <div id="fitReadout" class="fitReadout"></div>\n <details id="vesselSizes"><summary>Vessel dimensions (mm)</summary>\n <div class="group"><p class="minor">These inputs update the current scenario for all designs. Region presets reset lumen diameters. Check wall thickness against your specimen.</p>\n <div class="fields">${["dl", "dv", "tl", "tv"].map((e) => "<label>" + escapeHtml(INPUTS[e][0]) + '<input type="number" data-size="' + e + '" min="' + INPUTS[e][1] + '" max="' + INPUTS[e][2] + '" step="any" value="' + state.params[e] + '"></label>').join("")}</div>\n <button id="applySizes">Update vessel</button><span class="warn minor" id="sizeError" role="status"></span></div></details>\n <div class="assemblyActions"><div class="actions"><button id="attach" class="primary">Apply assembly</button><button id="sweep">Compare 4 materials</button><button id="seeFlow">View in Simulate</button></div>\n <p id="cadMsg" role="status"></p><div id="cadResult"></div></div></article>\n <article class="padded"><h2>How to read the fit</h2><p>Green shows the lymphatic and blue shows the vein. Tissue follows the support over the overlap, then tapers to your reference diameters. The cutaway reveals the inner device. Use Assembled for the intact surface or X-ray to see both devices together.</p>\n <p>Check the dimensions and roles before applying. The model represents each ring by one equivalent cylinder. Missing rings use the current rigid dimensions in Contact and force. Liners fill the gap and arms bend in series. The preview cannot establish contact pressure or tissue safety.</p>\n <div class="actions room"><button id="detach">Use manual device</button></div></article></div>\n <div class="column">\n <article class="partBox">\n <div class="heading"><h2>${state.design.parts.length} ${state.design.parts.length === 1 ? "part" : "parts"}</h2><button class="primary" id="filesBtn">Add CAD files</button><input hidden multiple id="partsInput" type="file" accept=".step,.stp,.igs,.iges,.stl,.obj"></div>\n <p class="partIntro">Choose one assembly or several parts for this solution. Named coil and clip bodies separate automatically. Incoming rings replace matching roles.</p>\n <div id="partList">${state.design.parts.map((e, t) => '<button class="partRow ' + (t === state.partIndex ? "picked" : "") + '" data-pick="' + t + '"><span>' + roleSwatch(e.role) + "<b>" + escapeHtml(e.name) + "</b><small>" + PART_ROLES[e.role] + ", " + (e.file ? escapeHtml(e.file) : "Manual dimensions") + "</small></span><span>" + escapeHtml(materialLabel(e)) + "</span></button>").join("")}</div>\n <div class="heading actions"><button id="morePart">Add part</button><button id="duplicate">Duplicate</button><button id="removePart" ${state.design.parts.length === 1 ? "disabled" : ""}>Remove selected</button></div></article>\n <article class="padded editor"><h2>Selected part</h2>\n <p>${e.open ? "This configuration is open. Load a closed clip for contact estimates." : Array.isArray(e.bodyNames) && e.bodyNames.length ? "Bodies: " + escapeHtml(e.bodyNames.join(", ")) : "STEP, IGES, STL or OBJ, up to 30 MB per file."}</p>\n <div class="fields">${d("name", "Part name", "text")}<label>Mechanical role<select id="role">${optionList(PART_ROLES, e.role)}</select></label></div>\n <div class="drop"><button id="browse">${e.key ? "Replace CAD file" : "Import CAD file"}</button><input hidden multiple type="file" id="partFile" accept=".step,.stp,.igs,.iges,.stl,.obj"><span>${escapeHtml(e.file) || "Up to 30 MB per file"}</span></div>\n ${e.role === "inner" ? '<div class="room"><button id="example">Try example coil</button><p>The six-turn example is converted to a tube for calculations. Set the stiffness correction in Injury &amp; stress if measured.</p></div>' : ""}\n <div role="status" id="readStatus"></div>\n <details id="placement"><summary>Position on vessel</summary>\n <div class="fields">${[
      ["shift", "Axial shift (mm)"],
      ["spin", "Rotation (°)"],
      ["dx", "Lateral X (mm)"],
      ["dy", "Lateral Y (mm)"],
    ]
      .map(
        ([t, n]) =>
          "<label>" +
          n +
          '<input type="number" step="' +
          (t === "spin" ? "5" : "0.01") +
          '" data-part="' +
          t +
          '" value="' +
          (e[t] || 0) +
          '"></label>',
      )
      .join(
        "",
      )}</div>\n <button id="alignPart">Reset position</button>\n <p>Axial shift changes ring overlap. X, Y and rotation affect only the view. Contact estimates assume centered parts.</p></details>\n ${
      e.key
        ? `<div class="fields"><label>Mesh units<select id="units" ${/\.(step|stp|igs|iges)$/i.test(e.file) ? "disabled" : ""}>${optionList(
            {
              1: "mm",
              25.4: "inch",
              0.001: "µm",
            },
            e.scale,
          )}</select></label>${l ? '<label>Vessel axis<select id="partAxis">' + optionList(["X", "Y", "Z"], e.axis) + "</select></label>" : ""}</div><p>Bounds (X × Y × Z) in mm &nbsp; ${e.span.join(" × ")}.</p>`
        : ""
    }\n <h3>Effective dimensions (mm)</h3><p>${l ? "Confirm both diameters. The bore estimate uses the nearest vertex to the center axis and can miss flat faces or eccentric holes." : "Dimensions start from sorted box spans. Enter the actual working dimensions."} Overrides affect calculations. The original mesh stays unchanged.</p>\n <div class="fields">${l ? d("od", "Outer diameter") + d("id", "Inner diameter") : d("thick", "Thickness") + (e.role === "spring" ? d("width", "Arm width") : "")}${l || e.role === "spring" ? d("length", l ? "Contact length" : "Free length") : ""}</div>\n <h3>Material</h3><p>Grades are editable assumptions. Confirm the material for each part.</p><div class="fields"><label>Reference grade<select id="grade">${optionList(
      {
        ...Object.fromEntries(
          Object.entries(MATERIALS).map(([e, t]) => [e, t.label]),
        ),
        custom: "Custom material",
      },
      e.grade,
    )}</select></label>${r ? "" : d("custom", "Material name", "text")}</div>\n <div class="fields" id="properties">${d("E", "Elastic modulus (MPa)") + d("yieldMPa", "Yield stress (MPa)") + d("rho", "Density (g/cm³)")}</div>\n <p class="${e.grade === "hdpe" ? "warn" : ""}">${r ? r.note + ' <a target="_blank" rel="noopener" href="' + r.source + '">Data sheet</a>' : "Enter your measured properties or supplier values."}</p>\n <p>Modulus controls deformation. Yield is a screening reference. Density is recorded for comparison. No preset certifies implant suitability.</p>\n <div class="actions room"><button id="applyPart" class="primary">Apply assembly</button><button id="materialCompare">Compare 4 materials</button></div>\n <p id="partStatus" role="status"></p>\n </article></div></div>`;
  const u = (
    e = "Draft changed. Apply the assembly to update Flow and Contact & force.",
  ) => {
    state.designDirty = true;
    state.draftPending = true;
    renderSaveState();
    byId("cadResult").replaceChildren();
    byId("cadMsg").textContent = byId("partStatus").textContent = e;
  };
  byId("applySizes").onclick = () => {
    const e = {};
    for (const t of byId("vesselSizes").querySelectorAll("[data-size]")) {
      const n = t.dataset.size;
      const [a, i, s] = INPUTS[n];
      if (
        !Number.isFinite(t.valueAsNumber) ||
        t.valueAsNumber < i ||
        t.valueAsNumber > s
      ) {
        byId("sizeError").textContent =
          " " + a + " must be " + i + "–" + s + " mm.";
        t.focus();
        return;
      }
      e[n] = t.valueAsNumber;
    }
    Object.assign(state.params, e);
    refresh();
    byId("vesselSizes").open = true;
    byId("sizeError").textContent = " Vessel updated.";
  };
  byId("designName").oninput = (e) => {
    state.design.name = e.target.value;
    u();
  };
  for (const t of byId("cad").querySelectorAll("[data-part]")) {
    const n = t.dataset.part;
    if (r && ["E", "yieldMPa", "rho"].includes(n)) {
      t.disabled = true;
    }
    t.oninput = () => {
      e[n] = t.type === "number" ? +t.value : t.value;
      u();
      if (n === "name") {
        byId("partList").querySelector(".picked b").textContent = e.name;
      }
      if (
        [
          "shift",
          "spin",
          "dx",
          "dy",
          "id",
          "od",
          "length",
          "width",
          "thick",
        ].includes(n)
      ) {
        state.redrawScene();
        renderFit();
      }
    };
  }
  for (const e of byId("cad").querySelectorAll("[data-pick]")) {
    e.onclick = () => {
      state.partIndex = +e.dataset.pick;
      renderCad();
    };
  }
  function p(t = false) {
    if (e.key && meshCache.has(e.key)) {
      measurePart(e, meshCache.get(e.key), t);
    }
    state.draftPending = state.designDirty = true;
    renderCad();
  }
  function f(e) {
    if (state.design.parts.length >= 24) {
      return u("Use up to 24 parts.");
    }
    state.partIndex = state.design.parts.push(e) - 1;
    state.draftPending = state.designDirty = true;
    renderCad();
  }
  function g(n) {
    try {
      if (state.busy) {
        throw Error("Wait for geometry import.");
      }
      const i = applyDesign(state.params, state.design);
      if (!isValid(simulate(i))) {
        throw Error("Unable to solve with these settings.");
      }
      if (n) {
        const n = Object.entries(MATERIALS).map(([e, t]) => {
          const n = structuredClone(state.design);
          applyMaterial(n.parts[state.partIndex], e);
          return [t.label, applyDesign(state.params, n)];
        });
        compareScenarios(
          "Material comparison: " + e.name,
          n,
          "Only the selected part changes. Each result uses the draft assembly. The HDPE reference excludes implants. Material yield and tissue injury are separate endpoints.",
        );
        return;
      }
      state.params = i;
      state.draftPending = false;
      byId("on").checked = true;
      refresh();
      byId("partStatus").textContent =
        "Applied. Open Contact & force for loads or save a run.";
    } catch (e) {
      byId("cadMsg").textContent = byId("partStatus").textContent = e.message;
      designMessage(e.message, true);
    }
  }
  byId("grade").onchange = (t) => {
    const n = t.target.value;
    if (n === "custom") {
      e.custom = materialLabel(e) + " (edited)";
      e.grade = n;
    } else {
      applyMaterial(e, n);
    }
    state.draftPending = state.designDirty = true;
    renderCad();
  };
  byId("alignPart").onclick = () => {
    Object.assign(e, {
      shift: 0,
      spin: 0,
      dx: 0,
      dy: 0,
    });
    state.draftPending = state.designDirty = true;
    renderCad();
    byId("placement").open = true;
  };
  byId("role").onchange = (t) => {
    e.role = t.target.value;
    p();
  };
  if (byId("units")) {
    byId("units").onchange = (t) => {
      e.scale = +t.target.value;
      p();
    };
  }
  if (byId("partAxis")) {
    byId("partAxis").onchange = (t) => {
      e.axis = +t.target.value;
      p();
    };
  }
  byId("morePart").onclick = () => f(newPart());
  byId("duplicate").onclick = () =>
    f({
      ...structuredClone(e),
      name: e.name + " copy",
    });
  byId("removePart").onclick = () => {
    state.design.parts.splice(state.partIndex, 1);
    state.partIndex = 0;
    state.draftPending = state.designDirty = true;
    renderCad();
  };
  byId("browse").onclick = () => byId("partFile").click();
  byId("partFile").onchange = (e) =>
    importIntoDesign([...e.target.files], state.partIndex);
  byId("filesBtn").onclick = () => byId("partsInput").click();
  byId("partsInput").onchange = (e) => importIntoDesign([...e.target.files]);
  if (byId("example")) {
    byId("example").onclick = () =>
      importIntoDesign([exampleCoil()], state.partIndex);
  }
  byId("attach").onclick = byId("applyPart").onclick = () => g(false);
  byId("sweep").onclick = byId("materialCompare").onclick = () => g(true);
  byId("detach").onclick = () => {
    delete state.params.design;
    state.draftPending = true;
    showPage("contact");
  };
  byId("seeFlow").onclick = () => {
    if (!(!state.draftPending && state.params.device && state.params.design)) {
      g(false);
    }
    if (!state.draftPending && state.params.design && state.params.device) {
      showPage("flow");
    }
  };
  state.redrawScene = mountScene(byId("design3d"), state.design);
  renderFit();
  (function () {
    if (!byId("cadMsg")) {
      return;
    }
    byId("cadMsg").textContent = state.draftPending
      ? "Draft preview. Apply to update the simulation."
      : state.params.design && state.params.device
        ? "Active assembly: " + state.params.design.name
        : "Apply to fit this assembly to the vessel.";
    if (
      state.draftPending ||
      !isValid(state.result) ||
      !state.params.design ||
      !state.params.device
    ) {
      byId("cadResult").innerHTML = "";
      return;
    }
    const e = screenDevice(state.result);
    byId("cadResult").innerHTML =
      "<h3>Applied result</h3><p>Peak contact " +
      fmt(state.result.maxContact, 5) +
      " kPa. Net flow " +
      fmt(state.result.mean, 5) +
      " µL/min</p>" +
      table(
        ["Part", "Stress proxy (MPa)", "Yield (MPa)"],
        state.params.design.parts.map((t, n) => [
          escapeHtml(t.name),
          fmt(e.stress[n], 5),
          t.yieldMPa,
        ]),
      ) +
      '<p class="warn">' +
      escapeHtml([e.summary, ...e.notes].join(". ")) +
      "</p><p>Screening estimates only. Verify deformation and contact at the bench.</p>";
  })();
  (function () {
    renderSaveState();
    renderLibrary();
    if (!state.solutionsLoaded) {
      const e = state.design;
      loadSolutions().then(() => {
        renderLibrary();
        if (!(
          state.busy ||
          state.designDirty ||
          state.solutionId ||
          state.params.design ||
          state.design !== e ||
          state.page !== "cad"
        )) {
          try {
            const e = localStorage.getItem("lymvia.lastSolution");
            const t = state.solutions.find((t) => t.id === e);
            if (t) {
              openSolution(t);
            }
          } catch {
        // Browser storage is optional. The library still works without it.
      }
        }
      });
    }
    byId("saveSolution").onclick = () => saveDesign(false);
    byId("copySolution").onclick = () => saveDesign(true);
    byId("newSolution").onclick = () =>
      confirmDraft(() => {
        const e = freshDesign();
        e.name = uniqueName("Support and cuff");
        openDesign(e);
        renderCad();
        byId("designName").select();
      });
    byId("libraryBtn").onclick = showLibrary;
    byId("exportSolution").onclick = () => exportDesign(state.design);
    byId("cad").inert = state.busy;
    if (state.solutionId && !state.designDirty) {
      try {
        localStorage.setItem("lymvia.lastSolution", state.solutionId);
      } catch {
        // Browser storage is optional. The library still works without it.
      }
    }
  })();
}

export function renderFit() {
  const e = state.design.parts.find((e) => e.role === "inner");
  const t = state.design.parts.find((e) => e.role === "outer");
  const n = ringOverlap(state.design.parts);
  const a =
    ((t?.id || state.params.clip) - (e?.od || state.params.od)) / 2 -
    state.design.parts.reduce(
      (e, t) => e + (t.role === "liner" ? t.thick : 0),
      0,
    );
  const i = deviceContact(state.params).wall;
  const s = (e, t = 3) => (e == null ? "—" : Number(e.toFixed(t)));
  byId("fitReadout").innerHTML =
    [
      ["Ring overlap", e && t ? s(n) + " mm" : "—"],
      ["Radial gap", s(1e3 * a, 1) + " µm"],
      ["Wall stack", s(1e3 * i, 1) + " µm"],
    ]
      .map(
        ([e, t]) =>
          "<div><small>" + e + "</small><strong>" + t + "</strong></div>",
      )
      .join("") +
    '<p class="' +
    (a <= 0 || n === 0 ? "warn" : "") +
    '">' +
    (state.design.parts.some((e) => e.open)
      ? "Open clip, for viewing only."
      : a <= 0
        ? "No radial clearance."
        : n === 0
          ? "No axial overlap."
          : e && t
            ? Math.abs(a - i) < 1e-4
              ? "Nominal wall stack fills the gap."
              : a < i
                ? "Gap is " +
                  s(1e3 * (i - a), 1) +
                  " µm smaller than the wall stack."
                : "Gap is " +
                  s(1e3 * (a - i), 1) +
                  " µm larger than the wall stack."
            : "Missing ring uses manual dimensions in the calculation.") +
    "</p>";
}

export function designMessage(e, t = false) {
  const n = byId("designMessage");
  if (n) {
    n.textContent = e;
    n.classList.toggle("warn", t);
  }
}

export function renderSaveState() {
  byId("saveState").textContent =
    (state.designDirty
      ? "Unsaved changes"
      : state.solutionId
        ? "Saved"
        : "New draft") +
    ". Stored in this browser only. Export a backup to keep or share.";
}

export function renderLibrary() {
  if (byId("libraryShelf")) {
    byId("libraryBtn").textContent =
      "Saved solutions (" + state.solutions.length + ")";
    byId("libraryShelf").innerHTML =
      '<div class="actions"><button id="importSolutions">Import solutions</button><input type="file" multiple hidden id="solutionFiles" accept=".lymvia,.step,.stp,.igs,.iges,.stl,.obj"><span class="minor">One CAD or .lymvia file per design</span></div>' +
      (state.solutions.length
        ? '<div class="quickList">' +
          state.solutions
            .slice(0, 5)
            .map(
              (e, t) =>
                '<button data-quick="' +
                t +
                '" class="' +
                (state.solutionId === e.id ? "chosen" : "") +
                '">' +
                escapeHtml(e.d.name) +
                "</button>",
            )
            .join("") +
          "</div>"
        : "");
    byId("importSolutions").onclick = () => byId("solutionFiles").click();
    byId("solutionFiles").onchange = (e) =>
      (async function (e) {
        if (e.length) {
          await whileBusy("Reading solutions…", async () => {
            if (!state.solutionsLoaded) {
              await loadSolutions();
            }
            let t;
            let n = 0;
            const a = [];
            for (const [i, s] of e.entries()) {
              designMessage(
                "Importing " + (i + 1) + " of " + e.length + ": " + s.name,
              );
              try {
                const e = /\.lymvia$/i.test(s.name)
                  ? await readLymviaFile(s)
                  : (await importParts([s], null)).d;
                const a = await saveSolutionRecord(e, "");
                t ??= a;
                n++;
              } catch (e) {
                a.push(s.name + " — " + e.message);
              }
            }
            if (t && !state.designDirty) {
              openDesign(t.d, t.id);
            }
            renderCad();
            designMessage(
              "Saved " +
                n +
                " of " +
                e.length +
                " solutions. " +
                (a.length
                  ? a.join("; ")
                  : "Open one to review roles and material settings."),
              !!a.length,
            );
          });
        }
      })([...e.target.files]);
    for (const e of byId("libraryShelf").querySelectorAll("[data-quick]")) {
      e.onclick = () => openSolution(state.solutions[+e.dataset.quick]);
    }
    if (state.storageError) {
      designMessage(state.storageError, true);
    }
  }
}

export async function whileBusy(e, t) {
  if (!state.busy) {
    state.busy = true;
    byId("cad").inert = true;
    designMessage(e);
    try {
      await t();
    } catch (e) {
      designMessage(
        e.name === "QuotaExceededError"
          ? "Storage full. Export a backup before clearing site data."
          : e.message || "Could not save the solution. Export a backup.",
        true,
      );
    } finally {
      state.busy = false;
      byId("cad").inert = false;
      for (const e of ["partsInput", "partFile", "solutionFiles"]) {
        if (byId(e)) {
          byId(e).value = "";
        }
      }
    }
  }
}

export async function importIntoDesign(e, t = null) {
  if (e.length) {
    await whileBusy("Reading CAD files…", async () => {
      const n = state.design;
      const {
        d: a,
        index: i,
        pending: s,
      } = await importParts(e, state.design, t);
      if (n !== state.design) {
        return;
      }
      openDesign(a, state.solutionId, true);
      state.partIndex = i;
      let o =
        "Check inferred roles, axes, dimensions and material presets. Save solution to keep this design.";
      try {
        await withStore(["parts"], "readwrite", (e) => {
          for (const [t, n] of s) {
            e("parts").put(n, t);
          }
        });
      } catch {
        o = "Storage unavailable. Export this design to keep the mesh.";
      }
      renderCad();
      designMessage(o, true);
    });
  }
}

export async function saveDesign(e) {
  return whileBusy("Saving geometry…", async () => {
    if (!state.design.name.trim()) {
      throw Error("Enter a solution name.");
    }
    if (!state.solutionsLoaded) {
      await loadSolutions();
    }
    const t = await saveSolutionRecord(state.design, e ? "" : state.solutionId);
    if (state.design.name !== t.d.name) {
      state.draftPending = true;
    }
    state.design.name = t.d.name;
    state.solutionId = t.id;
    state.designDirty = false;
    renderCad();
    designMessage(
      "Saved " +
        state.design.name +
        " with its parts, positions and materials.",
    );
  });
}

export async function exportDesign(e) {
  try {
    const t = await (async function (e) {
      validateDesign(e, false);
      const t = await loadMeshes(e);
      const n = t.map((e) => meshCache.get(e));
      const a = new TextEncoder().encode(
        JSON.stringify({
          d: e,
          keys: t,
          lengths: n.map((e) => e.length),
        }),
      );
      const i = new DataView(new ArrayBuffer(8));
      i.setUint32(0, LYMVIA_MAGIC, true);
      i.setUint32(4, a.length, true);
      if (
        a.length > 1048576 ||
        n.reduce((e, t) => e + t.length, 0) > 9 * MAX_TRIANGLES
      ) {
        throw Error("Simplify this design before exporting.");
      }
      return new Blob([i.buffer, a, ...n], {
        type: "application/octet-stream",
      });
    })(e);
    download(
      (e.name.replace(/[^a-z0-9_-]+/gi, "-").slice(0, 80) || "Solution") +
        ".lymvia",
      t,
      t.type,
    );
    designMessage(
      "Exported a portable design. Keep the original CAD files for editing.",
    );
  } catch (e) {
    designMessage(e.message, true);
  }
}

export function confirmDraft(e) {
  if (state.designDirty) {
    openDialog(
      "Keep your draft?",
      "<p>Changes to " +
        escapeHtml(state.design.name) +
        ' have not been saved. You can save them before switching.</p><div class="actions"><button id="keepDraft" class="primary">Save and continue</button><button id="discardDraft">Discard changes</button><button id="cancelSwitch">Cancel</button></div>',
    );
    byId("cancelSwitch").onclick = () => byId("modal").close();
    byId("discardDraft").onclick = () => {
      byId("modal").close();
      e();
    };
    byId("keepDraft").onclick = async () => {
      byId("modal").close();
      await saveDesign(false);
      if (!state.designDirty) {
        e();
      }
    };
  } else {
    e();
  }
}

export function openSolution(e) {
  if (e) {
    byId("modal").close();
    confirmDraft(() =>
      whileBusy("Opening meshes…", async () => {
        await loadMeshes(e.d);
        openDesign(e.d, e.id);
        renderCad();
        designMessage(
          "Opened " +
            state.design.name +
            ". Apply to use it on the current vessel.",
        );
      }),
    );
  }
}

export function showLibrary() {
  const e = state.solutions.slice();
  openDialog(
    "Saved solutions",
    "<p>Open a design to edit it. Compare two or more on the same vessel, posture and bench inputs. Comparisons use the saved versions.</p>" +
      (e.length
        ? '<div class="savedRows">' +
          e
            .map(
              (e, t) =>
                '<div class="savedRow"><label><input type="checkbox" data-choice="' +
                t +
                '" ' +
                (t < 2 ? "checked" : "") +
                "><span><strong>" +
                escapeHtml(e.d.name) +
                "</strong><small>" +
                e.d.parts.length +
                " parts, " +
                escapeHtml(new Date(e.time).toLocaleString()) +
                "</small><small>" +
                escapeHtml(
                  e.d.parts
                    .map((e) => e.name + ", " + materialLabel(e))
                    .join(" / "),
                ) +
                '</small></span></label><div class="actions"><button data-open-solution="' +
                t +
                '">Open</button><button data-backup="' +
                t +
                '">Export</button><button data-erase="' +
                t +
                '">Delete</button></div></div>',
            )
            .join("") +
          "</div>"
        : '<p class="empty">Save your current solution or import one assembly file per design.</p>') +
      '<div class="actions"><button class="primary" id="compareDesigns" ' +
      (e.length < 2 ? "disabled" : "") +
      '>Compare selected</button><button id="uploadDesigns">Import solutions</button></div><p class="warn" role="status" id="compareError"></p>',
  );
  const t = byId("dialogBody");
  for (const n of t.querySelectorAll("[data-open-solution]")) {
    n.onclick = () => openSolution(e[+n.dataset.openSolution]);
  }
  for (const n of t.querySelectorAll("[data-backup]")) {
    n.onclick = () => {
      byId("modal").close();
      exportDesign(e[+n.dataset.backup].d);
    };
  }
  for (const n of t.querySelectorAll("[data-erase]")) {
    n.onclick = () => {
      const t = e[+n.dataset.erase];
      openDialog(
        "Delete saved solution?",
        "<p>Remove " +
          escapeHtml(t.d.name) +
          ' from this browser? Existing runs and their meshes will be kept.</p><div class="actions"><button id="deleteDesign">Delete solution</button><button id="cancelDelete">Cancel</button></div>',
      );
      byId("cancelDelete").onclick = showLibrary;
      byId("deleteDesign").onclick = async () => {
        byId("modal").close();
        await whileBusy("Removing solution…", async () => {
          await withStore(["solutions"], "readwrite", (e) =>
            e("solutions").delete(t.id),
          );
          state.solutions = state.solutions.filter((e) => e.id !== t.id);
          if (state.solutionId === t.id) {
            state.solutionId = "";
            state.designDirty = true;
          }
          renderCad();
          showLibrary();
        });
      };
    };
  }
  byId("uploadDesigns").onclick = () => {
    byId("modal").close();
    byId("solutionFiles").click();
  };
  byId("compareDesigns").onclick = () => {
    try {
      const n = [...t.querySelectorAll("[data-choice]:checked")].map(
        (t) => e[+t.dataset.choice],
      );
      if (n.length < 2 || n.length > 12) {
        throw Error("Select 2–12 designs.");
      }
      compareScenarios(
        "Solution comparison",
        n.map(({ d: e }) => {
          try {
            return [e.name, applyDesign(state.params, e)];
          } catch (t) {
            throw Error(e.name + ": " + t.message, { cause: t });
          }
        }),
        "Same " +
          state.params.site.toLowerCase() +
          " scenario, " +
          MODES[state.params.mode] +
          ", " +
          state.params.posture +
          ". Only the saved assemblies vary. When the gap is fixed, a wider band can increase area and normal force without changing mean pressure.",
        true,
      );
    } catch (e) {
      byId("compareError").textContent = e.message;
    }
  };
}
