/** A lesson may only teach what the model actually shows. */
import assert from "node:assert/strict";
import test from "node:test";
import { SOURCES } from "../src/data/evidence.js";
import { LESSONS, lessonParams } from "../src/data/lessons.js";
import { DEFAULTS, SITES } from "../src/data/scenarios.js";
import { cuffTest } from "../src/engine/experiments.js";
import { explain } from "../src/engine/explain.js";
import { simulateChain } from "../src/engine/lymphatic.js";

const measure = {
  flow: (p) => simulateChain(p, { seconds: 1, frames: false }).mean,
  frequency: (p) => simulateChain(p, { seconds: 1, frames: false }).pump.frequency,
  cuff: (p) => cuffTest(p).pressure,
};
const holds = {
  gravity: ([lie, sit, stand]) => lie > sit && lie > stand && Math.min(sit, stand) > 0,
  rhythm: ([lie, stand]) => stand / lie > 1.7 && stand / lie < 3,
  walking: ([lie, stand, walk]) => lie > 0 && stand < 0 && walk > 0,
  damage: ([healthy, , , scarred]) => scarred / healthy > 0.1 && scarred / healthy < 0.35,
  stocking: ([bare, worn]) => worn > bare * 1.2,
  armleg: ([arm, leg]) => arm > 1 && leg < 0,
  warmth: ([cool, warm]) => warm > cool * 2 && warm < cool * 3,
};
for (const lesson of LESSONS)
  test(`lesson: ${lesson.title}`, () => {
    const values = lesson.runs.map(([, setup]) => measure[lesson.measure](lessonParams(DEFAULTS, SITES, setup)));
    assert.ok(holds[lesson.id](values), values.map((v) => v.toFixed(2)).join(", "));
    for (const s of lesson.sources) assert.ok(SOURCES[s], s);
    assert.ok(lesson.options[lesson.answer]);
  });

test("the plain summary agrees with the numbers", () => {
  for (const [, setup] of LESSONS.flatMap((l) => l.runs)) {
    const r = simulateChain(lessonParams(DEFAULTS, SITES, setup), { seconds: 1, frames: false });
    const { tone, headline, points } = explain(r);
    if (tone === "good") assert.ok(r.mean > 0);
    if (tone === "back") assert.ok(r.mean < 0);
    assert.ok(headline && points.length >= 2 && !/NaN|undefined/.test(points.join()));
  }
});
