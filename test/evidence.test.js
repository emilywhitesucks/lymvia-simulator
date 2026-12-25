import assert from "node:assert/strict";
import test from "node:test";
import { INPUTS } from "../src/data/fields.js";
import { SOURCES, SPREAD } from "../src/data/evidence.js";
import { normalQuantile, sensitivity, uncertainty } from "../src/engine/experiments.js";
import { dayPlan, SCHEDULES, simulateDay } from "../src/engine/tissue.js";
import { person, TARGETS, validate } from "../src/engine/validation.js";

/** Rows the model is known to miss. A new miss, or a fixed one, should be noticed. */
const KNOWN_MISSES = ["cuffLyingNir", "chain", "warm", "exercise"];

test("the model keeps matching the measurements it matched before", async () => {
  const rows = await validate();
  assert.equal(rows.length, TARGETS.length);
  assert.deepEqual(rows.filter((r) => r.verdict === "miss" || r.verdict === "none").map((r) => r.id), KNOWN_MISSES);
  for (const r of rows) assert.ok(SOURCES[r.source], r.id);
});

test("day schedules cover 24 hours", () => {
  for (const { hours } of Object.values(SCHEDULES)) {
    assert.equal(Object.values(hours).reduce((a, b) => a + b), 24);
    assert.ok(Math.abs(dayPlan(hours).reduce((a, b) => a + b.hours, 0) - 24) < 1e-9);
  }
});

test("compression and less standing both reduce swelling, damage raises it", () => {
  const day = (h, o) => simulateDay(person("Leg", "Lying", h), { hours: SCHEDULES.onfeet.hours, ...o }).evening;
  assert.ok(day("healthy", { garment: 15 }) < day("healthy", {}));
  assert.ok(day("sclerosis", {}) > day("healthy", {}));
  assert.ok(day("healthy", { hours: SCHEDULES.rest.hours }) < day("healthy", {}));
});

test("sensitivity and spread studies are repeatable", async () => {
  const p = person("Leg", "Lying", "healthy");
  const s = await sensitivity(p, ["strength", "pin", "veinMu"], { limits: INPUTS });
  assert.equal(s.rows.at(-1).key, "veinMu");
  assert.equal(s.rows.at(-1).span, 0);
  const spread = Object.fromEntries(Object.entries(SPREAD).map(([k, [v]]) => [k, v]));
  const a = await uncertainty(p, spread, { samples: 12, limits: INPUTS });
  const b = await uncertainty(p, spread, { samples: 12, limits: INPUTS });
  assert.deepEqual(a, b);
  assert.ok(a.low <= a.median && a.median <= a.high);
  assert.ok(Math.abs(normalQuantile(0.975) - 1.95996) < 1e-4);
});
