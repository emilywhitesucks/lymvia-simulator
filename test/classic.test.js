/** Version 1 results must never change, so saved runs stay comparable. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { simulate } from "../src/engine/index.js";
import { edgeStress } from "../src/engine/edge.js";
import { validateSettings } from "../src/engine/validate.js";

const cases = JSON.parse(readFileSync(new URL("./fixtures/v1-release.json", import.meta.url)));

test("version 1 files reopen on the original engine with identical results", () => {
  for (const { p, out, edgePeak } of cases) {
    const settings = validateSettings(p);
    assert.equal(settings.engine, "classic");
    const r = simulate(settings);
    for (const [key, value] of Object.entries(out)) assert.equal(r[key] ?? null, value ?? null, `${p.site} ${p.posture} ${p.mode} ${key}`);
    if (edgePeak != null) assert.equal(edgeStress(r).peak, edgePeak);
  }
});
