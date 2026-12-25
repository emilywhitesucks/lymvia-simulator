export const MATERIALS = {
  pom: {
    label: "Acetal · Hostaform MT 8U01",
    E: 2850,
    yieldMPa: 64,
    rho: 1.41,
    source:
      "https://s3.amazonaws.com/static.entecpolymers.com/v3/uploads/pdfs/MED-016-MedicalandPharmaPolymers-Bro-EN.pdf#page=5",
    note: "Celanese medical portfolio. Implant suitability unverified.",
  },
  hdpe: {
    label: "HDPE · Bormed HE9621-PH-1",
    E: 1200,
    yieldMPa: 26,
    rho: 0.963,
    source:
      "https://www.borealisgroup.com/storage/Datasheets/HE9621-PH-1-PDS-REG_WORLD-EN-V4-PDS-WORLD-61901-PDS_BORMED%20HE9621-PH-1_4_03092024.pdf#page=1",
    note: "Research comparison only. Borealis excludes this grade from implant use.",
  },
  steel: {
    label: "316LVM · annealed tube",
    E: 2e5,
    yieldMPa: 190,
    rho: 8,
    source:
      "https://www.dmvtubes.com/fileadmin/DMV/Doc/DMV_DS/DMV_316LVM_SEPT2024.pdf#page=1",
    note: "DMV thin-wall tube, annealed. Verify condition and finished part certificate.",
  },
  ti: {
    label: "Ti-6Al-4V ELI · F136 reference",
    E: 114500,
    yieldMPa: 759,
    rho: 4.42,
    source:
      "https://www.upmet.com/sites/default/files/products/datasheet/ti-6al-4v-eli-datasheet.pdf#page=2",
    note: "UPM annealed stock. Modulus midpoint of 107–122 GPa at 20 °C. Verify product form.",
  },
};

export const PART_ROLES = {
  inner: "Inner support",
  outer: "External cuff",
  liner: "Liner / spacer",
  spring: "Flexible arm",
};

export function applyMaterial(e, n) {
  const { E: a, yieldMPa: i, rho: s } = MATERIALS[n];
  Object.assign(e, {
    grade: n,
    E: a,
    yieldMPa: i,
    rho: s,
    custom: "",
  });
}

export function newPart(e = "liner", t = PART_ROLES[e]) {
  const i = {
    role: e,
    name: t,
    file: "",
    key: "",
    axis: 2,
    scale: 1,
    span: [],
    od: e === "outer" ? 0.78 : 0.52,
    id: e === "outer" ? 0.58 : 0.44,
    length: 0.85,
    thick: e === "spring" ? 0.06 : 0.005,
    width: 0.2,
  };
  applyMaterial(i, e === "inner" ? "ti" : "pom");
  return i;
}

export function freshDesign() {
  return {
    name: "Support and cuff",
    parts: [newPart("inner"), newPart("outer")],
  };
}

export function materialLabel(e) {
  return MATERIALS[e.grade]?.label || e.custom || "Custom";
}
