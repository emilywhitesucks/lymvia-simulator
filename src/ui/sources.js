import { SOURCES } from "../data/evidence.js";
export const cite = (keys) =>
  keys.map((k) => `<a href="${SOURCES[k].url}" target="_blank" rel="noopener">${SOURCES[k].who}</a>`).join(", ");
