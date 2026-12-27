/** Put a setup in the page address so it can be sent to someone. Bench data and CAD stay out. */
import { CURVES, ENDPOINTS } from "../data/fields.js";
import { DEFAULTS } from "../data/scenarios.js";
import { validateSettings } from "../engine/validate.js";

const PRIVATE = [...CURVES, ...Object.keys(ENDPOINTS), "fixture", "testNote"];
export function setupLink(p) {
  const diff = {};
  for (const k of Object.keys(DEFAULTS)) if (!PRIVATE.includes(k) && p[k] !== DEFAULTS[k]) diff[k] = p[k];
  return location.href.split("#")[0] + "#setup=" + encodeURIComponent(JSON.stringify(diff));
}
export function readLink() {
  const m = location.hash.match(/^#setup=(.+)$/);
  if (!m) return null;
  try {
    const diff = JSON.parse(decodeURIComponent(m[1]));
    return validateSettings({ ...structuredClone(DEFAULTS), ...Object.fromEntries(Object.entries(diff).filter(([k]) => k in DEFAULTS && !PRIVATE.includes(k))) });
  } catch {
    return null;
  }
}
