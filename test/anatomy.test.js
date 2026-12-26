/** The 3D vessel must show the solver's numbers, not a decoration. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULTS, HEALTH, healthPreset } from "../src/data/scenarios.js";
import { simulate } from "../src/engine/index.js";
import { along, bulge, layout, lymphRadii, readFrame, segmentCount, travel, veinRadii } from "../src/scene/anatomy.js";

const run = (change) => simulate({ ...DEFAULTS, ...change });

test("the widest point of each drawn segment equals the solved diameter", () => {
  for (const mode of ["lymph", "side", "end"]) {
    const r = run({ mode }), n = segmentCount(r), plan = layout(r.p, n);
    for (const f of [r.frames[0], r.frames[333], r.frames[900]]) {
      const now = readFrame(r, f), radii = lymphRadii(plan, now.diam, f.bore);
      for (let i = 0; i < n; i++) {
        const inside = radii.filter((_, j) => plan.lymph.u[j] >= i && plan.lymph.u[j] < i + 1);
        const width = (2 * Math.max(...inside)) / plan.scale;
        assert.ok(Math.abs(width - now.diam[i]) < 0.02 * now.diam[i], `${mode} segment ${i + 1}: drawn ${width}, solved ${now.diam[i]}`);
      }
    }
  }
});

test("every mode, vessel condition and engine gives finite, sensible geometry", () => {
  for (const mode of ["lymph", "side", "end", "vein"])
    for (const health of Object.keys(HEALTH))
      for (const engine of ["physiology", "classic"])
        for (const device of [false, true]) {
          const r = run({ mode, engine, ...healthPreset("Leg", health), device: false }), n = segmentCount(r);
          const plan = layout({ ...r.p, device }, n, device ? 1.2 : 0), f = r.frames[500], now = readFrame(r, f), name = [mode, health, engine, device].join(" ");
          assert.equal(now.valve.length, n + 1, name);
          assert.ok([...plan.centre, ...plan.size].every(Number.isFinite), `${name}: the camera needs a centre and a size`);
          if (plan.lymph) {
            const radii = lymphRadii(plan, now.diam, f.bore);
            assert.ok(radii.every((v) => v > 0 && v < 2.6), name);
            assert.ok(plan.lymph.frames.every((q) => q.at.every(Number.isFinite) && Math.abs(Math.hypot(...q.tangent) - 1) < 1e-9 && Math.abs(Math.hypot(...q.side) - 1) < 1e-6), name);
          } else assert.equal(mode, "vein");
          if (plan.vein) assert.ok(veinRadii(plan, { ...r.p, device }, f.diam[2], f.bore).every((v) => v > 0 && v < 3), name);
        }
});

test("the lymph vessel ends exactly where the vein begins", () => {
  const r = run({ mode: "end" }), plan = layout(r.p, 6), f = r.frames[0];
  const last = plan.lymph.frames.at(-1).at, first = plan.vein.frames[0].at;
  assert.ok(Math.hypot(last[0] - first[0], last[1] - first[1]) < 1e-9);
  assert.ok(Math.abs(lymphRadii(plan, readFrame(r, f).diam, f.bore).at(-1) - veinRadii(plan, r.p, f.diam[2], f.bore)[0]) < 1e-9);
  const side = layout(run({ mode: "side" }).p, 6), end = side.lymph.frames.at(-1).at;
  assert.ok(Math.abs(end[1] - side.join.y) < 0.15 && Math.abs(end[0] - side.join.x) < 1e-9);
});

test("a device holds the vessel at its own width along its whole length", () => {
  for (const mode of ["lymph", "side", "end"]) {
    const p = { ...DEFAULTS, mode, device: true }, plan = layout(p, 6, 1.2), radii = lymphRadii(plan, Array(6).fill(0.3), 0.42);
    const at = Math.min(radii.length - 1, Math.round(plan.holdAt / plan.lymph.step));
    assert.ok(Math.abs(radii[at] - 0.21 * plan.scale) < 1e-6, mode);
    assert.ok(plan.holdAt - plan.hold > (plan.lymph.u.findIndex((u) => u >= 6) - 1) * plan.lymph.step - 0.1, `${mode}: device overlaps the last valve`);
  }
});

test("drawn cells travel at the speed the flow implies", () => {
  // 1 µL through a 1 mm wide tube moves 1 / (π/4) mm.
  assert.ok(Math.abs(travel(1, 1, 1) - 4 / Math.PI) < 1e-12);
  const r = run({}), a = r.frames[0].chain.track, b = r.frames.at(-1).chain.track;
  const seen = (b[3] - a[3]) / ((r.frames.at(-1).t - r.frames[0].t) / 60);
  const flow = r.frames.reduce((s, f) => s + f.chain.flow[3] * 60, 0) / r.frames.length;
  assert.ok(Math.abs(seen - flow) < 0.1 * Math.abs(flow) + 0.3, `${seen} against ${flow}`);
});

test("positions along a line and the bulge are smooth", () => {
  const plan = layout(DEFAULTS, 6), q = along(plan.lymph, 10.5), a = plan.lymph.frames[10].at, b = plan.lymph.frames[11].at;
  assert.ok(Math.abs(q.at[0] - (a[0] + b[0]) / 2) < 1e-12);
  assert.ok(bulge(0) < 1e-6 && bulge(1) < 1e-6 && Math.max(...Array.from({ length: 99 }, (_, i) => bulge(i / 99))) > 0.99);
});
