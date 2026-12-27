/** Anatomical regions, postures, vessel health states and default inputs. */

export const MODES = { lymph: "Lymphatic", vein: "Vein", end: "End-to-end", side: "End-to-side" };

/** Reference vessel sizes and supine packet rates. Rates follow Kelly 2020 (arm) and Groenlund 2017 (leg). The groin rate is a midpoint, not a measurement. */
export const SITES = {
  Arm: { dl: 0.55, dv: 1, rate: 0.9 },
  Groin: { dl: 0.75, dv: 1.15, rate: 0.75 },
  Leg: { dl: 0.48, dv: 0.95, rate: 0.59 },
};

/**
 * height: cm below the heart. local: extra contact pressure, mmHg. motion: muscle squeeze, mmHg.
 * veinColumn: share of the blood column left standing in the vein. The calf pump drops
 * saphenous pressure to about 21 mmHg in slow walking (Noddeland 1983), hence 0.21 for the leg.
 * column: the same share for the lymph vessel. 0.4 keeps leg flow from changing much with posture, as
 * found by direct sampling (Olszewski 2002). In leg walking it is 0.24, fitted to the 83% rise in lymph
 * flow with cycling (Olszewski 1977). That is close to the share measured in the vein beside it.
 */
const quiet = { motionRate: 9, veinColumn: 1, column: 0.4 };
const walking = { motionRate: 50, veinColumn: 1, column: 0.4 };
export const POSTURES = {
  Arm: {
    Lying: { height: 0, local: 0, motion: 2, ...quiet },
    Sitting: { height: 15, local: 1, motion: 1.5, ...quiet },
    Standing: { height: 38, local: 0.5, motion: 2, ...quiet },
    Walking: { height: 38, local: 0.5, motion: 6, ...walking },
  },
  Groin: {
    Lying: { height: 0, local: 0, motion: 2.5, ...quiet },
    Sitting: { height: 30, local: 5, motion: 1, ...quiet },
    Standing: { height: 45, local: 1, motion: 3, ...quiet },
    Walking: { height: 45, local: 1, motion: 8, ...walking },
  },
  Leg: {
    Lying: { height: 0, local: 0, motion: 3.5, ...quiet },
    Sitting: { height: 55, local: 2, motion: 1.5, ...quiet },
    Standing: { height: 96, local: 1, motion: 4, ...quiet },
    Walking: { height: 96, local: 1, motion: 12, ...walking, veinColumn: 0.21, column: 0.24 },
  },
};

export function posturePreset(site, posture) {
  return { ...POSTURES[site][posture], posture };
}

/**
 * Vessel health states named after the NECST histology classes (Mihara 2012).
 * The classes are observed. The numbers attached to them are modelling assumptions,
 * chosen so cuff readings fall toward those of patients (Unno 2010). Healthy strength is Telinius 2010.
 * `size` multiplies the regional reference diameter.
 */
export const HEALTH = {
  healthy: {
    label: "Healthy", note: "Strong muscle, tight valves, open outlet.",
    size: 1, strength: 47, stiff: 1, leak: 0, pin: 7, outletR: 0.6,
  },
  ectasis: {
    label: "Stretched", note: "Early change. Pressure has widened the vessel and valves meet poorly.",
    size: 1.25, strength: 20, stiff: 1, leak: 0.5, pin: 14, outletR: 120,
  },
  contraction: {
    label: "Thickened", note: "Muscle has remodelled. The wall is stiff and the squeeze is weak.",
    size: 0.75, strength: 18, stiff: 2.5, leak: 0.5, pin: 15, outletR: 120,
  },
  sclerosis: {
    label: "Scarred", note: "Late change. Fibrous wall, narrow lumen, almost no pumping.",
    size: 0.45, strength: 5, stiff: 5, leak: 2, pin: 15, outletR: 120,
  },
};

export function healthPreset(site, health) {
  const { size, strength, stiff, leak, pin, outletR } = HEALTH[health];
  return { health, dl: +(SITES[site].dl * size).toFixed(3), strength, stiff, leak, pin, outletR };
}

export function sitePreset(site, posture, health) {
  return { site, dv: SITES[site].dv, rate: SITES[site].rate, ...healthPreset(site, health), ...posturePreset(site, posture) };
}

export const DEFAULTS = {
  engine: "physiology",
  mode: "lymph",
  ...sitePreset("Leg", "Lying", "healthy"),
  pout: 5, venousDrop: 1.2, lymphOut: 7.5, tissue: 1,
  supplyColumn: 0.14, garment: 0, age: 30, valveBias: 1,
  count: 6, twitch: 6, conduct: 0.58, rateGain: 3.3, shearGain: 0.5, warmth: 1,
  transfer: 0, projected: 1, amp: 4, breath: 1, terminal: 100,
  stretch: 1.17, lymphMu: 1.4, veinMu: 3.5, length: 9, opening: 82, throatLength: 1.2,
  feed: 5, runoff: 0.65, v50: 3, vwidth: 3,
  device: false, od: 0.42, support: 0.03, clip: 0.48, width: 0.85, coverage: 60,
  tl: 0.035, tv: 0.06, stack: "auto", loading: "gap", force: 3, modulus: 35, peakFactor: 1.8,
  pull: 0, cycles: 1000, stitches: 6, fixture: "lymph",
  tensile: [], compression: [], inflation: [], veinInflation: [],
  transverse: null, fluidLimit: null, tear: null, uts: null, area: null, crush: null,
  pullout: null, fatigue: null, burst: null, ring: null, stitch: null, testNote: "",
};

/** Inputs added after version 2 first came out. Any saved file may lack them. */
export const LATER_INPUTS = ["age", "valveBias", "stitches", "veinInflation", "burst", "ring", "stitch"];

/** Inputs added in version 2. Files without them were made with the classic engine. */
export const V2_INPUTS = [
  "engine", "health", "strength", "supplyColumn", "garment", "count", "twitch", "conduct",
  "rateGain", "shearGain", "warmth", "outletR", "veinColumn", "age", "valveBias",
];

/** Values given to version 2 inputs when a version 1 file is opened. The classic engine ignores them. */
export const V1_FALLBACK = {
  engine: "classic", health: "healthy", garment: 0, outletR: 0.6, veinColumn: 1, warmth: 1, age: 30, valveBias: 1,
};
