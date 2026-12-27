/**
 * Physiology engine: a chain of self-pacing lymphangions, optionally joined to a vein.
 *
 * Units: pressure mmHg, diameter and length mm, volume µL (= mm³), time s,
 * flow µL/s, resistance mmHg·s/µL, viscosity mPa·s, shear Pa.
 *
 * Every step solves one implicit (backward Euler) volume balance per compartment.
 * The unknown is the normalised diameter x = D / Dref rather than pressure,
 * because the passive wall curve is almost vertical once collagen is recruited.
 *
 * Sources for each law are listed in src/data/evidence.js and on the Methods page.
 */
import { PI, clamp } from "./math.js";
import { deviceContact } from "./contact.js";
import { poiseuille, pulse, referenceWallPressure, veinDiameter } from "./classic.js";

export const LYMPH_HEAD = 0.736; // mmHg per cm of lymph
export const BLOOD_HEAD = 0.78; // mmHg per cm of blood
const CMH2O = 0.7356; // mmHg per cmH2O

export const VALVE = {
  open: 0.35, // mmHg·s/µL. Bertram's rat value scaled by diameter cubed
  leakFloor: 0.0008, // closed / open conductance, Bertram 2018 (8e6 / 1e10)
  attenuation: 0.221, // closing-threshold factor used by Bertram 2018. `valveBias` scales it
};

const X_COUNT = 1400; // table resolution of the passive curve
const X_MAX = 1.4; // widest vessel in the table, further if a measured curve goes beyond it

/** Fraction of peak active wall pressure available at normalised diameter x. */
export function activeShape(x) {
  // Zero force below 40% of reference diameter, broad plateau from 0.85 (Gashev 2012).
  const s = clamp((x - 0.4) / 0.45, 0, 1);
  return s * s * (3 - 2 * s);
}
function activeSlope(x) {
  const s = (x - 0.4) / 0.45;
  return s <= 0 || s >= 1 ? 0 : (6 * s * (1 - s)) / 0.45;
}

const BUCKLE = 0.27; // normalised diameter at which the relaxed wall carries no load
/**
 * Extra resistance of a squashed vessel. Below its unloaded size the wall buckles instead of shrinking,
 * so the lumen is an ellipse of fixed perimeter. For equal area that multiplies resistance by (BUCKLE / x)².
 */
export function flattening(x) {
  return x >= BUCKLE ? 1 : (BUCKLE / x) ** 2;
}

/** Smooth twitch: rises, holds briefly and relaxes within `duration` seconds. */
export function twitch(age, duration) {
  if (age < 0 || age >= duration) return 0;
  return Math.sin((PI * age) / duration) ** 2;
}

/** Contraction-rate multiplier from distending pressure. Equals 1 at 6 mmHg. */
export function rateResponse(ptm, gain) {
  const drive = (v) => Math.max(0, v) / (Math.max(0, v) + 10);
  return clamp(1 + gain * (drive(ptm) - drive(6)), 0.15, 4);
}

/** Fraction of contraction strength and rate lost to sustained wall shear (Pa). */
export function shearInhibition(shear, gain) {
  const r = (shear / 0.3) ** 2;
  return (gain * r) / (1 + r);
}

/** Adverse pressure (mmHg) needed to close or open a valve at a given distension. */
export function valveThresholds(ptm, bias = 1) {
  const s = 1 - Math.exp(-Math.max(0, ptm) / 10);
  return {
    close: bias * VALVE.attenuation * CMH2O * (0.1 + 2.1 * s),
    open: bias * VALVE.attenuation * CMH2O * (0.1 + 0.5 * s),
  };
}

/**
 * Share of young-adult muscle strength left at a given age. Leg cuff readings in 465 people fell in a
 * straight line from 26.9 mmHg at 35 to 19.5 at 74 (Saito 2015). No loss is assumed before 35.
 */
export function ageFactor(age = 30) {
  return Math.max(0.3, 1 - 0.0073 * Math.max(0, age - 35));
}

/** Warm tissue leaks more fluid: +40% filtration (Hyman 1968) at the warmth that beats 2.35 times as fast. */
const heatedSupply = (p) => 1 + (0.4 * ((p.warmth ?? 1) - 1)) / 1.35;

/** Baseline pressures at the limb, including the hydrostatic column. */
export function boundaryPressures(p) {
  const column = LYMPH_HEAD * p.height;
  // Filling pressure above tissue pressure is taken to grow in step with filtration. Assumption.
  const extra = Math.max(0, p.pin - p.tissue) * (heatedSupply(p) - 1);
  return {
    // A garment squeezes the tissue that fills the lymphatics, so it raises supply too.
    lymph: p.pin + extra + column * p.supplyColumn + p.garment,
    downstream: p.lymphOut + column * p.column,
    vein: p.pout + BLOOD_HEAD * p.height * p.veinColumn,
  };
}

/** Normalised width at which the built-in curve carries a given pressure. */
function referenceWidth(pressure) {
  let lo = 0.01, hi = 3;
  for (let k = 0; k < 60; k++) {
    const mid = (lo + hi) / 2;
    if (referenceWallPressure(mid) < pressure) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/**
 * A bench inflation curve as pressure against inside width, joined by straight lines. Beyond either end it
 * carries on along the built-in curve, scaled in width to pass through the last measured point.
 * Returns that function and the width at 18.4 mmHg, where the built-in curve reaches full width (x = 1).
 */
function measuredWall(rows) {
  const [first, last] = [rows[0], rows.at(-1)];
  const below = referenceWidth(first[0]) / first[1], above = referenceWidth(last[0]) / last[1];
  const line = ([a, b], [c, d], x) => b + ((x - a) * (d - b)) / (c - a);
  const flip = ([a, b]) => [b, a];
  const full = referenceWallPressure(1);
  const after = (k, x) => Math.max(1, rows.findIndex((row) => row[k] >= x));
  const at = after(0, full);
  return {
    pressure(width) {
      if (width <= first[1]) return referenceWallPressure(width * below);
      if (width >= last[1]) return referenceWallPressure(width * above);
      const i = after(1, width);
      return line(flip(rows[i - 1]), flip(rows[i]), width);
    },
    full: full <= first[0] ? 1 / below : full >= last[0] ? 1 / above : line(rows[at - 1], rows[at], full),
  };
}

/**
 * Inside width (mm) of the well-filled vessel at a stretch of 1.17. A bench inflation curve sets it, so a
 * measured vessel of any size works whatever reference ID is typed in.
 */
export function lymphWidth(p) {
  return p.inflation.length ? measuredWall(p.inflation).full : p.dl;
}

/** Passive wall pressure tabulated against x. Uses bench inflation data if present. */
function passiveTable(p, xMax) {
  const P = new Float64Array(X_COUNT + 2);
  const wall = p.inflation.length ? measuredWall(p.inflation) : null;
  for (let i = 1; i < P.length; i++) {
    const x = (i * xMax) / X_COUNT;
    P[i] = p.stiff * (wall ? wall.pressure(x * wall.full) : referenceWallPressure(x));
  }
  P[0] = P[1] - 1e4;
  return P;
}

/** Resolve each muscle squeeze with at least 24 steps. */
export function defaultStep(p) {
  return p.motion > 0 && p.motionRate > 25 ? 0.05 : 0.1;
}

export function simulateChain(p, options = {}) {
  const {
    dt = defaultStep(p),
    seconds = 120,
    settle = 900,
    average = 1200,
    cuff = null,
    onStep = null, // called after every solved step with (seconds, flows through each valve in µL/s)
    frames: keep = true,
  } = options;
  const contact = deviceContact(p);
  if (p.device && (contact.invalid || contact.bore <= 0)) return { invalid: true, contact };

  const hasLymph = p.mode !== "vein";
  const hasVein = p.mode !== "lymph";
  const joined = hasLymph && hasVein;
  const n = hasLymph ? Math.round(p.count) : 0;
  const cells = n + (hasVein ? 1 : 0);
  const v = n; // index of the vein compartment
  const base = boundaryPressures(p);
  const tissue = p.tissue + p.local + p.garment;

  const segment = (p.length * p.stretch) / 1.17;
  const veinLength = (15 * p.stretch) / 1.17;
  const width = lymphWidth(p);
  const dref = width * Math.sqrt(1.17 / p.stretch);
  const xMax = p.inflation.length ? Math.max(X_MAX, (1.2 * p.inflation.at(-1)[1]) / width) : X_MAX;
  const area = (PI * segment * dref * dref) / 4; // µL at x = 1
  const veinArea = (PI * veinLength) / 4;
  const passive = passiveTable(p, xMax);
  const gridStep = xMax / X_COUNT;

  // --- state
  const u = new Float64Array(cells); // x for lymphangions, pressure for the vein
  const press = new Float64Array(cells);
  const slope = new Float64Array(cells); // dP/du
  const vol = new Float64Array(cells);
  const volSlope = new Float64Array(cells); // dV/du
  const oldVol = new Float64Array(cells);
  const ext = new Float64Array(cells);
  const act = new Float64Array(n);
  const diam = new Float64Array(cells);
  const valve = new Float64Array(n + 1).fill(1); // open fraction, valve i is upstream of cell i
  const shut = new Uint8Array(n + 1);
  const g = new Float64Array(n + 1);
  const q = new Float64Array(n + 1);
  const start = new Float64Array(n).fill(-1e9);
  const due = new Float64Array(n).fill(Infinity);
  const phase = Float64Array.from({ length: n }, (_, i) => 0.55 - 0.02 * i);
  const meanPtm = new Float64Array(n).fill(6);
  const shear = new Float64Array(n);
  const strength = new Float64Array(n);
  const res = new Float64Array(cells);
  const dia = new Float64Array(cells);
  const low = new Float64Array(cells);
  const up = new Float64Array(cells);
  const step = new Float64Array(cells);
  const trial = new Float64Array(cells);

  function lymphState(i, x) {
    const c = clamp(x, 0.02, xMax - 1e-6);
    const f = c / gridStep;
    const k = Math.floor(f);
    const dp = passive[k + 1] - passive[k];
    press[i] = ext[i] + passive[k] + (f - k) * dp + act[i] * activeShape(c);
    slope[i] = dp / gridStep + act[i] * activeSlope(c);
    vol[i] = area * c * c;
    volSlope[i] = 2 * area * c;
    diam[i] = dref * c;
  }
  function veinState(pv) {
    const [d, dd] = veinDiameter(p, pv - ext[v]);
    press[v] = pv;
    slope[v] = 1;
    vol[v] = veinArea * d * d;
    volSlope[v] = 2 * veinArea * d * dd;
    diam[v] = d;
  }

  // --- initial condition: passive equilibrium with the boundaries
  ext.fill(tissue);
  for (let i = 0; i < n; i++) {
    let k = 1;
    while (k < X_COUNT - 1 && passive[k] < base.lymph - tissue) k++;
    u[i] = k * gridStep;
    lymphState(i, u[i]);
  }
  if (hasVein) {
    u[v] = base.vein;
    veinState(u[v]);
  }

  const total = Math.round((settle + average) / dt);
  const first = Math.round(settle / dt);
  const showFrom = total - Math.round(seconds / dt);
  const delay = segment / (10 * p.conduct); // s between neighbouring lymphangions
  const muscle = p.strength * ageFactor(p.age);
  const twitchTime = p.twitch;
  const refractory = twitchTime * 1.15;
  const reverse = joined ? p.terminal / 100 : 0;
  const leak = Math.max(VALVE.leakFloor, p.leak / 100);
  const blur = 1 - Math.exp(-dt / 10);
  const shearBlur = 1 - Math.exp(-dt / 60);
  const frames = [];
  const track = new Float64Array(5);
  const chainTrack = new Float64Array(n + 1);
  const chainRange = Array.from({ length: n }, () => [Infinity, -Infinity]);

  const stats = {
    net: 0,
    forward: 0,
    back: 0,
    peak: 0,
    lo: Infinity,
    hi: -Infinity,
    minD: Infinity,
    maxThrust: 0,
    maxShear: 0,
    maxHoop: -Infinity,
    lowTM: Infinity,
    peakTM: -Infinity,
    maxOutside: 0,
    maxContact: null,
    mass: 0,
    peakResidual: 0,
    outside: 0,
    beats: 0,
    adverse: 0,
    work: 0,
    reflux: 0,
    shearSum: 0,
    topP: -Infinity,
    lymphHoop: -Infinity,
    veinTM: -Infinity,
    veinHoop: -Infinity,
    veinOutside: 0,
  };
  const domain = p.inflation.length ? [p.inflation[0][0], p.inflation.at(-1)[0]] : [0, 18.388975];
  const veinRange = hasVein && p.veinInflation?.length ? [p.veinInflation[0][0], p.veinInflation.at(-1)[0]] : null;
  let failed = false;

  for (let s = 0; s < total; s++) {
    const t = (s - showFrom + 1) * dt; // t > 0 inside the displayed window
    const now = s * dt;
    const recording = s >= first;

    // --- pacemakers (Bertram 2018): own stretch-driven clock plus conduction from neighbours
    for (let i = 0; i < n; i++) {
      const inhibit = shearInhibition(shear[i], p.shearGain);
      const rate = p.rate * p.warmth * rateResponse(meanPtm[i], p.rateGain) * (1 - inhibit);
      phase[i] += (dt * rate) / 60;
      strength[i] = muscle * (1 - inhibit);
      const ready = now - start[i] >= refractory;
      if (ready && (phase[i] >= 1 || due[i] <= now)) {
        start[i] = now;
        phase[i] = 0;
        due[i] = Infinity;
        if (recording && i === n - 1) stats.beats++;
        for (const j of [i - 1, i + 1])
          if (j >= 0 && j < n && now + delay - start[j] >= refractory) due[j] = Math.min(due[j], now + delay);
      } else if (due[i] <= now) due[i] = Infinity; // signal extinguished in the refractory period
      act[i] = strength[i] * twitch(now - start[i], twitchTime);
    }

    // --- external drivers
    const squeezeAt = (lag) => p.motion * pulse(now - (lag * 60) / p.motionRate, p.motionRate, 0.4);
    for (let i = 0; i < n; i++) {
      ext[i] = tissue + squeezeAt((0.06 * i) / Math.max(1, n - 1));
      if (cuff && i >= cuff.from) ext[i] += cuff.pressure(now);
    }
    const lastSqueeze = squeezeAt(0.06);
    if (hasVein) ext[v] = tissue + 0.65 * lastSqueeze;
    const breath = p.breath * Math.sin((2 * PI * now) / 5);
    const outflow = base.vein - breath;
    const distal = base.vein + p.venousDrop;
    const lymphExit = base.downstream - breath;

    // --- resistances from the previous step
    const halfVein = hasVein ? poiseuille(p.veinMu, veinLength / 2, diam[v]) : 0;
    const opening = joined
      ? (Math.min(diam[n - 1], diam[v]) * p.opening) / 100
      : hasLymph
        ? diam[n - 1]
        : diam[v];
    const bore = p.device ? contact.bore : opening;
    const throat = poiseuille(hasLymph ? p.lymphMu : p.veinMu, p.throatLength, bore);
    let prevHalf = 0;
    for (let i = 0; i <= n && hasLymph; i++) {
      const half = i < n ? poiseuille(p.lymphMu, segment / 2, diam[i]) * flattening(diam[i] / dref) : 0;
      let r = prevHalf + half;
      if (i === 0) r += p.feed + VALVE.open;
      else if (i < n) r += VALVE.open;
      else r += throat + (joined ? halfVein : p.outletR);
      g[i] = 1 / r;
      prevHalf = half;
    }
    const gDistal = hasVein && p.mode !== "end" ? 1 / (halfVein + 0.8) : 0;
    const gRun = hasVein ? 1 / (halfVein + p.runoff + (hasLymph ? 0 : throat)) : 0;

    // --- valve gating with hysteresis and distension-dependent bias (Davis 2011)
    const gateValves = () => {
      let changed = false;
      for (let i = 0; i <= n && hasLymph; i++) {
        const upP = i === 0 ? base.lymph : press[i - 1];
        const downP = i < n ? press[i] : joined ? press[v] : lymphExit;
        const dp = upP - downP;
        if (i === n && joined) {
          // No leaflet at a direct anastomosis: only the entered reverse conductance.
          const next = dp >= 0 ? 1 : reverse;
          if (next !== valve[i]) changed = true;
          valve[i] = next;
          continue;
        }
        const upTM = upP - (i === 0 ? tissue : ext[i - 1]);
        const downTM = downP - (i < n ? ext[i] : tissue);
        const gate = valveThresholds(shut[i] ? upTM : downTM, p.valveBias);
        if (shut[i] && dp > -gate.open) shut[i] = 0;
        else if (!shut[i] && dp < -gate.close) shut[i] = 1;
        else continue;
        valve[i] = shut[i] ? leak : 1;
        changed = true;
      }
      return changed;
    };
    gateValves();

    // --- implicit volume balance
    oldVol.set(vol);
    const balance = (state) => {
      for (let i = 0; i < n; i++) lymphState(i, state[i]);
      if (hasVein) veinState(state[v]);
      let worst = 0;
      for (let i = 0; i <= n && hasLymph; i++) {
        const upP = i === 0 ? base.lymph : press[i - 1];
        const downP = i < n ? press[i] : joined ? press[v] : lymphExit;
        q[i] = g[i] * valve[i] * (upP - downP);
      }
      for (let i = 0; i < n; i++) {
        res[i] = vol[i] - oldVol[i] - dt * (q[i] - q[i + 1]);
        worst = Math.max(worst, Math.abs(res[i]));
      }
      if (hasVein) {
        const inflow = gDistal * (distal - press[v]) + (joined ? q[n] : 0);
        res[v] = vol[v] - oldVol[v] - dt * (inflow - gRun * (press[v] - outflow));
        worst = Math.max(worst, Math.abs(res[v]));
      }
      return worst;
    };
    const newton = () => {
      let error = balance(u);
      for (let k = 0; k < 40 && error > 1e-9; k++) {
        for (let i = 0; i < cells; i++) {
          const gIn = i < n ? g[i] * valve[i] : (joined ? g[n] * valve[n] : 0) + gDistal;
          const gOut = i < n ? g[i + 1] * valve[i + 1] : gRun;
          dia[i] = volSlope[i] + dt * (gIn + gOut) * slope[i];
          low[i] = i > 0 ? -dt * g[i] * valve[i] * slope[i - 1] : 0;
          up[i] = i + 1 < cells ? -dt * g[i + 1] * valve[i + 1] * slope[i + 1] : 0;
          step[i] = -res[i];
        }
        for (let i = 1; i < cells; i++) {
          const m = low[i] / dia[i - 1];
          dia[i] -= m * up[i - 1];
          step[i] -= m * step[i - 1];
        }
        for (let i = cells - 1; i >= 0; i--)
          step[i] = (step[i] - (i + 1 < cells ? up[i] * step[i + 1] : 0)) / dia[i];
        let scale = 1,
          next;
        do {
          for (let i = 0; i < cells; i++)
            trial[i] = i < n ? clamp(u[i] + scale * step[i], 0.02, xMax - 1e-6) : u[i] + scale * step[i];
          next = balance(trial);
          scale *= 0.5;
        } while (next >= error && scale > 1e-7);
        u.set(trial);
        if (next >= error) {
          error = next;
          break;
        }
        error = next;
      }
      return error;
    };
    /**
     * One pass over the compartments, solving each alone by bisection with its neighbours held. Volume and
     * pressure both rise with u, so each balance has a single root and repeated passes always converge.
     */
    const sweep = () => {
      for (let i = 0; i < cells; i++) {
        let lo = i < n ? 0.02 : -2000, hi = i < n ? xMax - 1e-6 : 2000;
        for (let k = 0; k < 50; k++) {
          u[i] = (lo + hi) / 2;
          balance(u);
          if (res[i] < 0) lo = u[i];
          else hi = u[i];
        }
      }
    };
    // Newton can stall where a measured curve has a corner. Sweeps then carry the state past it.
    const solve = () => {
      let error = newton();
      for (let k = 0; k < 50 && !(error <= 1e-9); k++) {
        sweep();
        error = newton();
      }
      return error;
    };
    // Leaflets move in milliseconds, so re-solve within the step when one changes state.
    let error = solve();
    for (let k = 0; k < 4 && gateValves(); k++) error = solve();
    if (!(error < 1e-4)) {
      failed = true;
      break;
    }

    // --- slow sensing: stretch and shear histories
    for (let i = 0; i < n; i++) {
      meanPtm[i] += (press[i] - ext[i] - meanPtm[i]) * blur;
      const tau = ((32 * p.lymphMu * 1e-3 * Math.abs(0.5 * (q[i] + q[i + 1]))) / (PI * diam[i] ** 3)) * 1;
      shear[i] += (tau - shear[i]) * shearBlur;
    }
    if (onStep?.(now, q) === false) break;
    if (!recording) continue;

    // --- outputs
    const proximal = hasVein ? gRun * (press[v] - outflow) : 0;
    const distalFlow = hasVein ? gDistal * (distal - press[v]) : 0;
    const flow = hasLymph ? q[n] : proximal;
    const upstream = hasLymph ? press[n - 1] : press[v];
    const sink = joined ? press[v] : hasLymph ? lymphExit : outflow;
    const drop = upstream - sink;
    const mu = hasLymph ? p.lymphMu : p.veinMu;
    const wallShear = (32 * mu * 1e-3 * Math.abs(flow)) / (PI * bore ** 3);
    const thrust = (0.133322 * Math.abs(drop) * PI * bore * bore) / 4;
    const outer = hasLymph ? tissue + lastSqueeze : ext[v];
    const force = 0.133322 * outer * p.projected;
    const peakContact =
      p.device && contact.normal != null
        ? ((contact.normal + (force * p.transfer) / 100) / contact.area) * p.peakFactor
        : null;
    const tm = upstream - outer;
    const hoop = (0.133322 * tm * (hasLymph ? diam[n - 1] / p.tl : diam[v] / p.tv)) / 2;
    stats.mass += res.reduce((a, r) => a + Math.abs(r), 0);
    stats.peakResidual = Math.max(stats.peakResidual, error);
    stats.net += flow * dt;
    if (flow > 0) stats.forward += flow * dt;
    else stats.back -= flow * dt;
    if (drop < 0) stats.adverse += dt;
    stats.peak = Math.max(stats.peak, Math.abs(flow));
    stats.lo = Math.min(stats.lo, drop);
    stats.hi = Math.max(stats.hi, drop);
    stats.minD = Math.min(stats.minD, bore);
    stats.maxThrust = Math.max(stats.maxThrust, thrust);
    stats.maxShear = Math.max(stats.maxShear, wallShear);
    stats.maxHoop = Math.max(stats.maxHoop, hoop);
    stats.lowTM = Math.min(stats.lowTM, tm);
    stats.peakTM = Math.max(stats.peakTM, tm);
    stats.maxOutside = Math.max(stats.maxOutside, force);
    if (peakContact != null) stats.maxContact = Math.max(stats.maxContact ?? 0, peakContact);
    let beyond = false;
    for (let i = 0; i < n; i++) {
      const passiveP = (press[i] - ext[i] - act[i] * activeShape(u[i])) / p.stiff;
      if (passiveP < domain[0] || passiveP > domain[1]) beyond = true;
      chainRange[i][0] = Math.min(chainRange[i][0], diam[i]);
      chainRange[i][1] = Math.max(chainRange[i][1], diam[i]);
      const across = press[i] - ext[i];
      stats.topP = Math.max(stats.topP, across);
      stats.lymphHoop = Math.max(stats.lymphHoop, (0.133322 * across * diam[i]) / p.tl / 2);
      stats.shearSum += (shear[i] / n) * dt;
      if (i > 0 && q[i] < 0) stats.reflux -= (q[i] * dt) / Math.max(1, n - 1);
    }
    if (beyond) stats.outside++;
    if (hasVein) {
      const across = press[v] - ext[v];
      stats.veinTM = Math.max(stats.veinTM, across);
      stats.veinHoop = Math.max(stats.veinHoop, (0.133322 * across * diam[v]) / p.tv / 2);
      if (veinRange && (across < veinRange[0] || across > veinRange[1])) stats.veinOutside++;
    }

    if (keep && s >= showFrom) {
      const mid = hasLymph ? q[Math.floor(n / 2)] : 0;
      const flux = hasLymph ? [q[0], mid, q[n], distalFlow, proximal] : [0, 0, 0, distalFlow, proximal];
      for (let i = 0; i < 5; i++) track[i] += flux[i] * dt;
      for (let i = 0; i <= n && hasLymph; i++) chainTrack[i] += q[i] * dt;
      frames.push({
        t,
        q: flow,
        rate: 60 * flow,
        dp: drop,
        tm,
        bore,
        thrust,
        shear: wallShear,
        hoop,
        upstream,
        sink,
        ext: hasLymph ? lastSqueeze : 0.65 * lastSqueeze,
        external: outer,
        outsideForce: force,
        interfacePeak: peakContact,
        intrinsic: hasLymph ? act[n - 1] : 0,
        resp: breath,
        diam: [hasLymph ? diam[0] : p.dl, hasLymph ? diam[n - 1] : p.dl, hasVein ? diam[v] : p.dv],
        pressure: [
          hasLymph ? press[0] : base.lymph,
          hasLymph ? press[n - 1] : base.lymph,
          hasVein ? press[v] : base.vein,
        ],
        flux,
        track: Array.from(track),
        chain: hasLymph
          ? {
              diam: Array.from(diam.subarray(0, n)),
              pressure: Array.from(press.subarray(0, n)),
              valve: Array.from(valve),
              active: Array.from(act),
              flow: Array.from(q),
              track: Array.from(chainTrack),
            }
          : null,
      });
    }
  }
  if (failed) return { fail: true };

  const minutes = average / 60;
  const ef = chainRange.map(([a, b]) => 1 - (a / b) ** 2);
  return {
    p,
    frames,
    dt,
    seconds,
    contact,
    b: base,
    averageSeconds: average,
    mean: stats.net / minutes,
    forward: stats.forward / minutes,
    back: stats.back / minutes,
    peak: stats.peak,
    lo: stats.lo,
    hi: stats.hi,
    minD: stats.minD,
    maxThrust: stats.maxThrust,
    maxShear: stats.maxShear,
    maxHoop: stats.maxHoop,
    lowTM: stats.lowTM,
    peakTM: stats.peakTM,
    maxOutside: stats.maxOutside,
    maxContact: stats.maxContact,
    mass: stats.mass,
    peakResidual: stats.peakResidual,
    extrapolate: hasLymph ? (stats.outside * dt) / average : 0,
    veinExtrapolate: (stats.veinOutside * dt) / average,
    // Highest pressure across each wall (mmHg) and the ring stress it causes (kPa), anywhere in the vessel.
    walls: {
      lymph: hasLymph ? { pressure: stats.topP, hoop: stats.lymphHoop } : null,
      vein: hasVein ? { pressure: stats.veinTM, hoop: stats.veinHoop } : null,
    },
    // physiology summaries, absent from the classic engine
    pump: hasLymph
      ? {
          frequency: stats.beats / minutes,
          ejection: ef.reduce((a, x) => a + x, 0) / n,
          ejectionByCell: ef,
          topPressure: stats.topP,
          meanShear: stats.shearSum / average,
          reflux: stats.reflux / minutes,
        }
      : null,
    adverseFraction: stats.adverse / average,
  };
}
