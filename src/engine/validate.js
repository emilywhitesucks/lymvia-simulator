import { DEFAULTS, HEALTH, LATER_INPUTS, MODES, POSTURES, V1_FALLBACK, V2_INPUTS } from "../data/scenarios.js";
import { CURVES, CURVE_NAMES, EDGE_INPUTS, ENDPOINTS, INPUTS } from "../data/fields.js";
import { validateDesign } from "./design.js";

export function validateCurve(key, t) {
  const e = CURVE_NAMES[key];
  const pressures = key === "inflation" || key === "veinInflation";
  if (!Array.isArray(t) || t.length === 1 || t.length > 5e3) {
    throw Error(e + " needs 2–5,000 numeric rows or a blank field.");
  }
  t.forEach((n, a) => {
    if (!Array.isArray(n) || n.length !== 2 || !n.every(Number.isFinite)) {
      throw Error("Check both columns in " + e + " row " + (a + 1) + ".");
    }
    const [i, s] = n;
    if (a && t[a - 1][0] >= i) {
      throw Error("Use increasing x values in " + e + " row " + (a + 1) + ".");
    }
    if (
      s < 0 ||
      (!pressures && i < 0) ||
      (key === "compression" && i > 100)
    ) {
      throw Error("Check units and signs in " + e + " row " + (a + 1) + ".");
    }
    if (
      pressures &&
      (s <= 0 || s > 20 || Math.abs(i) > 500 || (a && t[a - 1][1] >= s))
    ) {
      throw Error(
        "An inflation curve needs increasing positive lumen diameters up to 20 mm, and pressures within ±500 mmHg.",
      );
    }
  });
}

export function validateSettings(e) {
  if (!e || typeof e != "object") {
    throw Error("Choose a Lymvia settings file.");
  }
  // Version 1 files have none of the version 2 inputs, so they reopen on the original solver.
  if (!Object.hasOwn(e, "engine")) {
    e = { ...Object.fromEntries(V2_INPUTS.map((k) => [k, DEFAULTS[k]])), ...V1_FALLBACK, ...e };
  }
  e = { ...Object.fromEntries(LATER_INPUTS.map((k) => [k, structuredClone(DEFAULTS[k])])), ...e };
  const t = structuredClone(DEFAULTS);
  for (const n of Object.keys(DEFAULTS)) {
    if (!Object.hasOwn(e, n) && ["fluidLimit", "transverse"].includes(n)) {
      continue;
    }
    if (!Object.hasOwn(e, n)) {
      throw Error("Missing input " + n);
    }
    const a = e[n];
    if (Object.hasOwn(INPUTS, n)) {
      const [, e, t] = INPUTS[n];
      if (!Number.isFinite(a) || a < e || a > t) {
        throw Error("Out-of-range value for " + n);
      }
    } else if (Object.hasOwn(ENDPOINTS, n)) {
      if (
        a !== null &&
        (!Number.isFinite(a) ||
          a <= 0 ||
          (n === "fatigue" && !Number.isInteger(a)))
      ) {
        throw Error(ENDPOINTS[n] + (n === "fatigue" ? " must be a whole number above zero." : " must be above zero."));
      }
    } else if (CURVES.includes(n)) {
      validateCurve(n, a);
    } else if (typeof a != typeof DEFAULTS[n]) {
      throw Error("Invalid input " + n);
    }
    t[n] = a;
  }
  for (const [e, n] of Object.entries({
    site: Object.keys(POSTURES),
    posture: Object.keys(POSTURES.Arm),
    mode: Object.keys(MODES),
    engine: ["physiology", "classic"],
    health: Object.keys(HEALTH),
    loading: ["force", "gap"],
    stack: ["auto", "both", "lymph", "vein"],
    fixture: ["both", "lymph", "vein"],
  })) {
    if (!n.includes(t[e])) {
      throw Error("Invalid " + e);
    }
  }
  if (t.fixture !== "lymph" && t.inflation.length) {
    throw Error("The lymph inflation curve needs Specimen type set to Lymphatic. Put vein points in the vein inflation box.");
  }
  if (e.design) {
    validateDesign(e.design);
    t.design = structuredClone(e.design);
  }
  if (e.edge) {
    t.edge = {};
    for (const [n, [a, i, s]] of Object.entries(EDGE_INPUTS)) {
      if (!Object.hasOwn(e.edge, n)) {
        continue;
      }
      const o = e.edge[n];
      if (!Number.isFinite(o) || o < i || o > s) {
        throw Error("Check " + a);
      }
      t.edge[n] = o;
    }
  }
  if (t.compression.some((e, t, n) => t && e[1] < n[t - 1][1])) {
    throw Error("Use a non-decreasing compression loading curve.");
  }
  return t;
}
