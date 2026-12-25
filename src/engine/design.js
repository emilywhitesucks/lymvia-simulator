import { MATERIALS, PART_ROLES } from "../data/materials.js";
import { INPUTS } from "../data/fields.js";
import { deviceContact } from "./contact.js";

export function ringOverlap(e) {
  const t = e.filter((e) => e.role === "inner" || e.role === "outer");
  if (!t.length) {
    return null;
  }
  const n = Math.min(...t.map((e) => (e.shift || 0) + e.length / 2));
  const a = Math.max(...t.map((e) => (e.shift || 0) - e.length / 2));
  return +Math.max(0, n - a).toFixed(9);
}

export function validateDesign(e, a = true) {
  if (
    !e ||
    typeof e.name != "string" ||
    !Array.isArray(e.parts) ||
    !e.parts.length ||
    e.parts.length > 24
  ) {
    throw Error("Use 1–24 parts.");
  }
  for (const i of e.parts) {
    if (!(
      Object.hasOwn(PART_ROLES, i.role) &&
      (Object.hasOwn(MATERIALS, i.grade) || i.grade === "custom") &&
      ["name", "file", "key", "custom"].every((e) => typeof i[e] == "string") &&
      [0, 1, 2].includes(i.axis) &&
      [1, 25.4, 0.001].includes(i.scale) &&
      Array.isArray(i.span) &&
      [0, 3].includes(i.span.length) &&
      i.span.every((e) => Number.isFinite(e) && e >= 0)
    )) {
      throw Error("Invalid component details.");
    }
    for (const e of ["shift", "spin", "dx", "dy"]) {
      if (i[e] != null && (!Number.isFinite(i[e]) || Math.abs(i[e]) > 1e4)) {
        throw Error("Check part placement.");
      }
    }
    if (!(
      i.origin == null ||
      (Array.isArray(i.origin) &&
        i.origin.length === 3 &&
        i.origin.every((e) => Number.isFinite(e) && Math.abs(e) <= 1e8))
    )) {
      throw Error("Invalid alignment.");
    }
    if (
      i.bodyNames != null &&
      (!Array.isArray(i.bodyNames) ||
        i.bodyNames.length > 80 ||
        i.bodyNames.some((e) => typeof e != "string" || e.length > 160))
    ) {
      throw Error("Invalid CAD body names.");
    }
    if (i.open != null && typeof i.open != "boolean") {
      throw Error("Check clip configuration.");
    }
    if (a && i.open) {
      throw Error(
        "Open clip is for viewing. Import the closed configuration to calculate contact.",
      );
    }
    for (const e of [
      "length",
      "width",
      "thick",
      "E",
      "yieldMPa",
      "rho",
      "od",
      "id",
    ]) {
      if (!Number.isFinite(i[e]) || i[e] <= 0 || i[e] > 1e6) {
        throw Error(
          i.name + " needs positive dimensions and material properties.",
        );
      }
    }
    if (
      i.grade !== "custom" &&
      ["E", "rho", "yieldMPa"].some((e) => i[e] !== MATERIALS[i.grade][e])
    ) {
      throw Error("Select Custom to change reference values.");
    }
    if (["inner", "outer"].includes(i.role) && a && i.od <= i.id) {
      throw Error(
        i.name + " needs an outer diameter larger than its inner diameter.",
      );
    }
  }
  if (a) {
    for (const t of ["inner", "outer"]) {
      if (e.parts.filter((e) => e.role === t).length > 1) {
        throw Error(
          "Use one equivalent " +
            PART_ROLES[t].toLowerCase() +
            ". Set other parts to liner or flexible arm.",
        );
      }
    }
  }
}

export function applyDesign(e, t) {
  validateDesign(t);
  const n = t.parts.find((e) => e.role === "inner");
  const a = t.parts.find((e) => e.role === "outer");
  const i = [n, a].filter(Boolean);
  const s = {
    ...e,
    design: structuredClone(t),
    device: true,
  };
  if (n) {
    s.od = n.od;
    s.support = +((n.od - n.id) / 2).toFixed(9);
  }
  if (a) {
    s.clip = a.id;
  }
  if (i.length && ((s.width = ringOverlap(i)), !s.width)) {
    throw Error("No axial overlap. Move the support and cuff closer together.");
  }
  for (const e of ["od", "support", "clip", "width"]) {
    const [t, n, a] = INPUTS[e];
    if (s[e] < n || s[e] > a) {
      throw Error(
        t + " must be " + n + "–" + a + " mm. Check units and the vessel axis.",
      );
    }
  }
  if (deviceContact(s).invalid) {
    throw Error(
      "No usable clearance. Check support, cuff, liners and deflection.",
    );
  }
  return s;
}
