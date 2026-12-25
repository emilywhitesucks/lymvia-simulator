import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULTS, HEALTH, MODES, POSTURES, sitePreset } from "../src/data/scenarios.js";
import { HELP, INPUTS } from "../src/data/fields.js";
import { freshDesign } from "../src/data/materials.js";
import { applyDesign } from "../src/engine/design.js";
import { activeShape, rateResponse, shearInhibition, simulateChain, valveThresholds } from "../src/engine/lymphatic.js";
import { validateSettings } from "../src/engine/validate.js";
import { person } from "../src/engine/validation.js";

const run = (p, o) => simulateChain(p, { seconds: 1, frames: false, ...o });

test("every preset solves and conserves volume", () => {
  for (const site in POSTURES)
    for (const posture in POSTURES[site])
      for (const mode in MODES)
        for (const health in HEALTH) {
          const r = run(person(site, posture, health, { mode }));
          const name = [site, posture, mode, health].join(" ");
          assert.ok(!r.fail && !r.invalid, name);
          assert.ok(Number.isFinite(r.mean), name);
          assert.ok(r.peakResidual < 1e-4, `${name} residual ${r.peakResidual}`);
          assert.ok(Math.abs(r.forward - r.back - r.mean) < 1e-9, name);
        }
});

test("fluid entering an isolated chain equals fluid leaving plus storage", () => {
  const r = simulateChain(person("Leg", "Lying"));
  const last = r.frames.at(-1).chain.track, first = r.frames[0].chain.track;
  const stored = (f) => f.chain.diam.reduce((a, d) => a + (Math.PI * 9 * d * d) / 4, 0);
  const change = stored(r.frames.at(-1)) - stored(r.frames[0]);
  assert.ok(Math.abs(last[0] - first[0] - (last.at(-1) - first.at(-1)) - change) < 1e-3);
});

test("nothing moves without pressure differences or pumping", () => {
  const flat = person("Leg", "Lying", "healthy", { strength: 0, motion: 0, breath: 0, pin: 7, lymphOut: 7 });
  assert.ok(Math.abs(run(flat).mean) < 0.02);
});

test("halving the time step changes healthy flow by under 5%", () => {
  for (const mode of ["lymph", "side"]) {
    const p = person("Leg", "Lying", "healthy", { mode });
    const a = run(p).mean, b = run(p, { dt: 0.05 }).mean;
    assert.ok(Math.abs(a / b - 1) < 0.05, `${mode} ${a} ${b}`);
  }
});

test("physiology points the right way", () => {
  const f = (h, extra, posture = "Lying") => run(person("Leg", posture, h, extra));
  assert.ok(f("healthy", { strength: 20 }, "Sitting").mean < f("healthy", {}, "Sitting").mean, "weaker muscle pumps less");
  assert.ok(f("healthy", { warmth: 2 }).mean > f("healthy", {}).mean, "warming raises flow");
  assert.ok(f("healthy", {}, "Standing").pump.frequency > f("healthy", {}).pump.frequency, "standing speeds the rhythm");
  assert.ok(f("healthy", { lymphOut: 40 }).mean < f("healthy", {}).mean, "outlet load slows flow");
  assert.ok(f("sclerosis", { mode: "side" }, "Standing").mean < 0, "a scarred leg join runs backward standing");
});

test("component laws behave at their limits", () => {
  assert.equal(activeShape(0.4), 0);
  assert.equal(activeShape(0.9), 1);
  assert.equal(rateResponse(6, 3), 1);
  assert.ok(rateResponse(20, 3) > 1);
  assert.equal(shearInhibition(0, 0.5), 0);
  assert.ok(Math.abs(shearInhibition(1e3, 0.5) - 0.5) < 1e-3);
  const low = valveThresholds(0), high = valveThresholds(40);
  assert.ok(high.close > low.close * 6 && high.close > high.open);
});

test("a fitted device sets the bore and reports contact", () => {
  const p = applyDesign(person("Leg", "Lying", "healthy", { mode: "end" }), freshDesign());
  const r = run({ ...p, device: true });
  assert.ok(r.contact.bore > 0 && Math.abs(r.minD - r.contact.bore) < 1e-9);
  assert.ok(Number.isFinite(r.maxContact));
});

test("settings survive a save and reload, and bad ones are refused", () => {
  const p = person("Arm", "Walking", "ectasis", { mode: "end" });
  assert.deepEqual(validateSettings(JSON.parse(JSON.stringify(p))), p);
  assert.throws(() => validateSettings({ ...p, strength: 1e4 }));
  assert.throws(() => validateSettings({ ...p, health: "unknown" }));
  assert.throws(() => validateSettings({ ...p, posture: "Flying" }));
});

test("defaults and presets sit inside the input ranges, and each input has help", () => {
  for (const site in POSTURES)
    for (const posture in POSTURES[site])
      for (const health in HEALTH) validateSettings({ ...structuredClone(DEFAULTS), ...sitePreset(site, posture, health) });
  for (const key of Object.keys(INPUTS))
    if (!["projected", "transfer", "tl", "tv", "od", "support", "clip", "width", "coverage", "force", "modulus", "peakFactor", "pull", "cycles"].includes(key))
      assert.ok(HELP[key], `no help text for ${key}`);
});
