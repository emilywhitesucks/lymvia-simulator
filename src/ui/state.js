// Mutable state shared by the interface modules. The engine never reads this.
import { DEFAULTS } from "../data/scenarios.js";
import { freshDesign } from "../data/materials.js";

export const state = {
  params: structuredClone(DEFAULTS),
  page: "flow",
  expert: false, // show every input
  look: "cut", // vessel drawing style: "cut", "whole" or "dye"
  colour: "muscle", // wall colour: "muscle" or "pressure"
  fat: true,
  labels: true,
  viewpoint: "overview",
  pinned: null, // result kept for comparison
  mapBox: null, // plot area of the contraction map, for clicks
  lesson: 0,
  answers: {}, // lesson id -> chosen option
  tool: "sweep",
  sweepKey: "height",
  day: null,
  dayTimer: 0,
  trace: "Flow",
  playing: true,
  time: 0,
  result: null,
  lastFrame: 0,
  lastPaint: 0,
  viewMode: "cut",
  redrawScene: () => {},
  solutions: [],
  solutionId: "",
  designDirty: false,
  storageError: "",
  solutionsLoaded: false,
  design: freshDesign(),
  partIndex: 0,
  busy: false,
  draftPending: false,
  runs: [],
  selectedRuns: new Set(),
  storageOk: true,
  outcome: "Net flow (µL/min)",
  differencesOnly: true,
};
