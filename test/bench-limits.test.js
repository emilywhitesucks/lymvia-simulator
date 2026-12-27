/** Bench results beyond the lymph curve: vein stretch, burst, ring strength and stitches. */
import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULTS, POSTURES } from "../src/data/scenarios.js";
import { freshDesign } from "../src/data/materials.js";
import { veinDiameter, veinWidth } from "../src/engine/classic.js";
import { applyDesign } from "../src/engine/design.js";
import { injuryScreen, reachedLimits } from "../src/engine/edge.js";
import { simulate } from "../src/engine/index.js";
import { simulateChain } from "../src/engine/lymphatic.js";
import { validateSettings } from "../src/engine/validate.js";
import { person } from "../src/engine/validation.js";

const run = (p) => simulateChain(p, { seconds: 1, frames: false });
const STEPS = [-5, -2, 0, 1, 2, 4, 7, 10, 15, 20, 30, 40, 50, 60, 80];
const veinCurve = (dv, steps = STEPS) => steps.map((x) => [x, veinDiameter({ ...DEFAULTS, dv }, x)[0]]);
const row = (r, name) => injuryScreen(r).find(([n]) => n === name);
const joined = (posture = "Standing", extra = {}) => person("Leg", posture, "healthy", { mode: "end", ...extra });

test("a vein curve that copies the built-in vein gives the built-in flow", () => {
  for (const posture in POSTURES.Leg)
    for (const mode of ["side", "end", "vein"]) {
      const p = person("Leg", posture, "healthy", { mode });
      const a = run(p).mean, r = run({ ...p, veinInflation: veinCurve(p.dv) });
      assert.ok(!r.fail && r.peakResidual < 1e-6, `${posture} ${mode}`);
      assert.ok(Math.abs(r.mean - a) < 0.03 * Math.abs(a) + 0.05, `${posture} ${mode}: ${a} against ${r.mean}`);
    }
});

test("the vein curve passes through its points and stays rising beyond them", () => {
  const p = { ...DEFAULTS, veinInflation: [[2, 0.5], [10, 0.9], [20, 1]] };
  for (const [x, d] of p.veinInflation) assert.ok(Math.abs(veinDiameter(p, x)[0] - d) < 1e-9);
  let last = 0;
  for (let x = -60; x <= 200; x += 0.5) {
    const [d, slope] = veinDiameter(p, x);
    assert.ok(d > last && slope > 0, `at ${x} mmHg`);
    last = d;
  }
  assert.ok(last < veinWidth(p) && veinWidth(p) < 1.2);
});

test("the vein curve sets the vein's width, and both curves work together", () => {
  // On its own a wider vein carries about 11% more, well above the match tolerance, so the width does reach the flow.
  const vein = person("Leg", "Lying", "healthy", { mode: "vein" });
  const narrow = run(vein).mean, measured = run({ ...vein, veinInflation: veinCurve(1.6) }).mean;
  assert.ok(Math.abs(measured / run({ ...vein, dv: 1.6 }).mean - 1) < 0.03 && measured > 1.08 * narrow, `${narrow} to ${measured}`);
  const p = joined("Lying", { dv: 0.95 });
  const wide = run({ ...p, dv: 1.6 }).mean;
  assert.ok(Math.abs(run({ ...p, veinInflation: veinCurve(1.6) }).mean / wide - 1) < 0.03);
  const both = { ...p, veinInflation: veinCurve(1.6), inflation: [[0.4, 0.16], [1, 0.374], [4, 0.441], [11, 0.468], [18, 0.48], [40, 0.498]] };
  assert.ok(Math.abs(run(validateSettings(both)).mean / wide - 1) < 0.05);
});

test("burst pressure is compared with the vessel that was tested", () => {
  const at = (fixture, burst) => simulate(joined("Standing", { fixture, burst }));
  const lymph = row(at("lymph", 500), "Burst pressure"), vein = row(at("vein", 500), "Burst pressure"), pair = row(at("both", 500), "Burst pressure");
  assert.ok(vein[2] > 75 && vein[2] < 95, `standing vein ${vein[2]}`);
  assert.ok(lymph[2] > 30 && lymph[4] && vein[4] && pair[4]);
  assert.ok(pair[2] >= vein[2]);
  assert.deepEqual(reachedLimits(at("vein", 500)), []);
  assert.deepEqual(reachedLimits(at("vein", 60)), ["Burst pressure"]);
  // A vein result says nothing about a run with no vein in it.
  const alone = simulate({ ...person("Leg", "Standing"), fixture: "vein", burst: 1 });
  assert.equal(row(alone, "Burst pressure")[4], false);
  assert.deepEqual(reachedLimits(alone), []);
});

test("ring stress follows pressure × width ÷ (2 × wall) and adds an oversized support", () => {
  const p = person("Leg", "Standing", "healthy", { ring: 1 });
  const r = simulate(p), [, unit, load, limit] = row(r, "Ring stress");
  assert.equal(unit, "kPa");
  assert.equal(limit, 1000);
  const top = 0.133322 * r.walls.lymph.pressure * p.dl / (2 * p.tl);
  assert.ok(load > 0.8 * top && load < 1.2 * top, `${load} against ${top}`);
  assert.ok(Math.abs(row(simulate({ ...p, tl: 2 * p.tl }), "Ring stress")[2] / load - 0.5) < 0.01);
  assert.deepEqual(reachedLimits(simulate({ ...p, ring: load / 2000 })), ["Ring stress"]);
  const fitted = applyDesign(person("Leg", "Lying", "healthy", { mode: "end", ring: 1 }), freshDesign());
  const snug = simulate({ ...fitted, device: true, edge: { freeID: 0.4 } }), tight = simulate({ ...fitted, device: true, edge: { freeID: 0.3 } });
  assert.ok(row(tight, "Ring stress")[2] > row(snug, "Ring stress")[2] + 10);
});

test("stitches share the pull, unless a device or no join carries it", () => {
  const p = joined("Lying", { pull: 60, stitch: 12, stitches: 6 });
  assert.equal(row(simulate(p), "Stitch load")[2], 10);
  assert.deepEqual(reachedLimits(simulate(p)), []);
  assert.deepEqual(reachedLimits(simulate({ ...p, stitches: 4 })), ["Stitch load"]);
  // The measured tension at this stretch counts when it is larger than the applied pull.
  assert.ok(Math.abs(row(simulate({ ...p, tensile: [[0, 0], [17, 90], [40, 200]] }), "Stitch load")[2] - 15) < 1e-6);
  assert.equal(row(simulate({ ...p, pull: 0 }), "Stitch load")[2], null);
  assert.equal(row(simulate({ ...p, mode: "lymph" }), "Stitch load")[2], null);
  assert.equal(row(simulate({ ...applyDesign(p, freshDesign()), device: true }), "Stitch load")[2], null);
});

test("the original engine compares only the vessel it reports", () => {
  const r = simulate({ ...joined("Lying"), engine: "classic", burst: 1, ring: 0.001 });
  assert.deepEqual(reachedLimits(r), ["Burst pressure", "Ring stress"]);
  assert.equal(row(simulate({ ...joined("Lying"), engine: "classic", fixture: "vein", burst: 1 }), "Burst pressure")[4], false);
});

test("older files still open, and bad new entries are refused", () => {
  const p = joined("Lying", { burst: 610, ring: 2.5, stitch: 40, stitches: 8, fixture: "vein", veinInflation: veinCurve(1) });
  assert.deepEqual(validateSettings(JSON.parse(JSON.stringify(p))), p);
  const old = JSON.parse(JSON.stringify(joined("Lying")));
  for (const k of ["burst", "ring", "stitch", "stitches", "veinInflation"]) delete old[k];
  assert.deepEqual(validateSettings(old), joined("Lying"));
  assert.throws(() => validateSettings({ ...p, burst: -1 }), /Burst pressure/);
  assert.throws(() => validateSettings({ ...p, veinInflation: [[0, 0.5], [10, 0.4]] }), /increasing/);
  assert.throws(() => validateSettings({ ...p, veinInflation: [[0, 0.5]] }), /vein inflation/);
});
