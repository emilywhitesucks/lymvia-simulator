/** A shared link must never carry someone's measurements. */
import assert from "node:assert/strict";
import test from "node:test";
import { CURVES, ENDPOINTS } from "../src/data/fields.js";
import { DEFAULTS } from "../src/data/scenarios.js";
import { readLink, setupLink } from "../src/ui/share.js";

test("links leave out every bench result and still restore the setup", () => {
  globalThis.location = { href: "https://example.org/", hash: "" };
  const p = { ...structuredClone(DEFAULTS), height: 77, testNote: "private", fixture: "vein" };
  for (const k in ENDPOINTS) p[k] = 12345;
  for (const k of CURVES) p[k] = [[1, 0.5], [2, 0.6]];
  const url = decodeURIComponent(setupLink(p));
  for (const k of [...CURVES, ...Object.keys(ENDPOINTS), "testNote", "fixture"]) assert.ok(!url.includes(`"${k}"`), k);
  location.hash = setupLink(p).slice(location.href.length);
  const back = readLink();
  assert.equal(back.height, 77);
  assert.equal(back.tear, null);
});
