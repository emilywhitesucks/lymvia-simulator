/** Bench inflation curves: any sensible measurement must solve, and one that copies the built-in wall must act like it. */
import assert from "node:assert/strict";
import test from "node:test";
import { MODES, POSTURES } from "../src/data/scenarios.js";
import { referenceWallPressure } from "../src/engine/classic.js";
import { cuffTest } from "../src/engine/experiments.js";
import { lymphWidth, simulateChain } from "../src/engine/lymphatic.js";
import { person } from "../src/engine/validation.js";

const run = (p) => simulateChain(p, { seconds: 1, frames: false });

/** Sample the built-in wall law as a lab would, for a vessel of the given width. */
function measured(width, pressures) {
  return pressures.map((target) => {
    let lo = 0.02, hi = 1.6;
    for (let k = 0; k < 60; k++) {
      const mid = (lo + hi) / 2;
      if (referenceWallPressure(mid) < target) lo = mid;
      else hi = mid;
    }
    return [target, +(width * lo).toFixed(4)];
  });
}
const GRIDS = {
  "human study range": [0.4, 1, 2, 4, 7, 11, 15, 18],
  "testing plan steps": [-5, -2, 0, 1, 2, 4, 7, 10, 15, 20, 30, 40, 50, 60, 80],
  "a few points": [1, 5, 20],
};

test("a measured curve solves in every posture and connection", () => {
  for (const [name, grid] of Object.entries(GRIDS))
    for (const posture in POSTURES.Leg)
      for (const mode in MODES) {
        const p = person("Leg", posture, "healthy", { mode });
        const r = run({ ...p, inflation: measured(p.dl, grid) });
        assert.ok(!r.fail, `${name} ${posture} ${mode}`);
        assert.ok(r.peakResidual < 1e-6, `${name} ${posture} ${mode} residual ${r.peakResidual}`);
      }
});

test("a curve that copies the built-in wall gives the built-in flow", () => {
  for (const name of ["human study range", "testing plan steps"])
    for (const posture in POSTURES.Leg) {
      const p = person("Leg", posture);
      const a = run(p).mean, b = run({ ...p, inflation: measured(p.dl, GRIDS[name]) }).mean;
      assert.ok(Math.abs(b / a - 1) < 0.03, `${name} ${posture}: ${a} against ${b}`);
    }
});

test("the curve sets the vessel's width, whatever reference ID is typed in", () => {
  for (const width of [0.3, 0.7, 1]) {
    const p = person("Leg", "Standing");
    const curve = { ...p, inflation: measured(width, GRIDS["testing plan steps"]) };
    assert.ok(Math.abs(lymphWidth(curve) / width - 1) < 0.01, `${width} read as ${lymphWidth(curve)}`);
    const a = run({ ...p, dl: width }).mean, b = run(curve).mean;
    assert.ok(Math.abs(b / a - 1) < 0.03, `${width} mm: ${a} against ${b}`);
  }
});

test("the curve carries on sensibly outside the measured range", () => {
  // A cuff squashes the vessel far below any pressure in this curve.
  const p = person("Leg", "Lying");
  // The cuff comes down 5 mmHg at a time, so one step is the finest difference it can show.
  const builtIn = cuffTest(p).pressure;
  for (const name of ["human study range", "testing plan steps"]) {
    const { pressure } = cuffTest({ ...p, inflation: measured(p.dl, GRIDS[name]) });
    assert.ok(pressure != null && Math.abs(pressure - builtIn) <= 5, `${name}: ${pressure} against ${builtIn}`);
  }
});

test("uneven, soft and stiff curves still solve standing", () => {
  const curves = [
    [[-5, 0.05], [0, 0.31], [5, 0.62], [10, 0.63], [20, 0.71], [40, 0.712]],
    [[2, 0.3], [18, 0.5], [40, 0.9]],
    [[0, 0.79], [10, 0.8], [40, 0.81]],
    [[2, 0.45], [18, 0.48]],
  ];
  for (const inflation of curves)
    for (const stiff of [0.4, 1, 2.5]) {
      const r = run({ ...person("Leg", "Standing"), inflation, stiff });
      assert.ok(!r.fail && Number.isFinite(r.mean), JSON.stringify(inflation) + stiff);
    }
});
