/** Methods, assumptions and source library. */
import { BIBLIOGRAPHY, SUPPLEMENTARY } from "../data/bibliography.js";
import { SOURCES } from "../data/evidence.js";
import { HEALTH, POSTURES, SITES } from "../data/scenarios.js";
import { COMPLIANCE, DAMP, STILL, TISSUE } from "../engine/tissue.js";
import { simulate } from "../engine/index.js";
import { byId, fmt, fmtZero, isValid, table } from "./dom.js";
import { cite } from "./sources.js";
import { state } from "./state.js";

/** Numbered link into the original reading list. */
const t = (n) => {
  const url = n <= BIBLIOGRAPHY.length ? BIBLIOGRAPHY[n - 1].at(-1) : SUPPLEMENTARY[n - BIBLIOGRAPHY.length - 1].at(-1);
  return `<a target="_blank" rel="noopener" href="${url}">[${n}]</a>`;
};

const LIBRARY = [
  ...[...BIBLIOGRAPHY, ...SUPPLEMENTARY].map((e, i) => ({ title: `${i + 1}. ${e[0]}`, detail: e.slice(1, -1).join(". "), url: e.at(-1) })),
  ...Object.values(SOURCES).map((s) => ({ title: s.title, detail: `${s.who}. ${s.topic}. ${s.use}`, url: s.url })),
];
function listSources() {
  const want = byId("search").value.trim().toLowerCase();
  const found = LIBRARY.filter((e) => `${e.title} ${e.detail}`.toLowerCase().includes(want));
  byId("refs").replaceChildren(
    ...found.map((e) => {
      const row = document.createElement("div"), a = document.createElement("a"), note = document.createElement("small");
      Object.assign(a, { href: e.url, target: "_blank", rel: "noopener", textContent: e.title });
      note.textContent = e.detail;
      row.append(a, note);
      return row;
    }),
  );
  if (!found.length) byId("refs").textContent = "No matches. Try a species, body site or measurement.";
}

const physiology = () => `<article class="padded"><h1>How the simulator works</h1>
<p>A lymph vessel is a chain of short pumping segments called lymphangions, with a valve between each pair. The simulator tracks the pressure, width and volume of every segment, plus the vein if one is joined, in steps of a tenth of a second. Each run settles for 15 minutes of simulated time, then averages the next 20. The animation shows the last two.</p>
<p>${byId("methods").dataset.classic ? "This run uses the original version 1 pump, described at the end of this section." : "This run uses the version 2 physiology model described here."}</p>
<h3>Flow and volume</h3>
<div class="formula">dV/dt = flow in − flow out &nbsp; &nbsp; V = πD²L / 4<br>Q = (Pup − Pdown) / R &nbsp; &nbsp; R = 128 μ L / (π D⁴) + valve</div>
<p>This assumes round vessels, smooth flow and a simple fluid. An open valve adds 0.35 mmHg·s/µL, scaled from rat vessels by size.</p>
<h3>Wall</h3>
<div class="formula">x = D / Dref &nbsp; &nbsp; Ppassive = 23.80 [exp(21.16(x − 1)) − 0.001x⁻³ + 0.05] cmH₂O<br>Pinside − Poutside = Ppassive(x) + Pactive · f(x)</div>
<p>The passive curve was measured on human pelvic lymph vessels (${cite(["athanasiou"])}). Applying it to smaller limb vessels is an assumption. Muscle strength is 47 mmHg, the active pressure of human thoracic duct (${cite(["telinius"])}). The muscle is strongest above 85% of reference width (${cite(["gashev12"])}). Having it give nothing below 40% is an assumption. An inflation curve you enter in Bench data replaces the passive curve and sets the reference width, read at 18.4 mmHg. Straight lines join your points. Beyond the first and last, the built-in curve carries on, scaled in width to meet them.</p>
<h3>Rhythm</h3>
<p>Each segment has its own clock. Stretch speeds it up, and a contraction triggers its neighbours after a short delay (${cite(["bertram18"])}). The wave travels at 0.58 cm/s, within the 0.4 to 0.8 measured in rats (${cite(["zawieja"])}). The stretch response was set so that standing roughly doubles the rate (${cite(["holm"])}). Resting rates come from near-infrared imaging in arms and legs (${cite(["kelly", "groenlund"])}), and the groin uses a value in between. Sustained fast flow weakens and slows contractions (${cite(["gashev02", "kornuta", "bertram19"])}). The model caps this at half by default. Rat vessels showed stronger effects, so raise Flow relaxation to test that.</p>
<p>Muscle strength falls by 0.7% a year after 35, following cuff readings in 465 people (${cite(["saito"])}). One smaller study found almost no fall (${cite(["mohanakumar20"])}). Applying a fall in pressure directly to muscle strength is an assumption.</p>
<h3>Warm skin</h3>
<p>Warming speeds the rhythm (${cite(["groenlund"])}) and raises filtration by up to 40% (${cite(["hyman"])}). The model raises filling pressure above tissue pressure by the same share, which is an assumption.</p>
<h3>Squashed vessels</h3>
<p>Below its resting size a vessel buckles flat. Its perimeter stays the same, so resistance rises by (0.27 / x)² on top of the narrowing. This follows from geometry and has not been measured in lymph vessels.</p>
<h3>Cuff test</h3>
<p>Labs run this test differently. One stops when the first packet of lymph crosses an emptied vessel (${cite(["telinius14", "holm"])}). Others wait for dye to fill the vessel under the cuff (${cite(["unno10", "modi"])}). The model copies each lab's starting pressure, steps, waiting time and participant age. That explains most of the gap between published readings. The amount of lymph that counts as a packet or a filled vessel is our reading of their methods.</p>
<h3>Valves</h3>
<p>A valve needs a small backward push to shut, and that push grows as the vessel is stretched (${cite(["davis"])}). The model uses 22% of the measured push, a correction taken from ${cite(["bertram18"])}. Once shut it stays shut until the pressure nearly evens out. A shut valve still leaks slightly. In a join there is no valve, so <b>Reverse conductance</b> sets how freely blood can return.</p>
<h3>The original version 1 pump</h3>
<p>Files saved before version 2 reopen on the original solver so their numbers do not change. It has two segments, a fixed squeeze of about 4 mmHg and a fixed rhythm. Standing raised its filling pressure by 60% of the full lymph column, about four times what foot measurements while sitting suggest (${cite(["franzeck"])}). Its flows for upright postures should not be compared with version 2.</p></article>
<article class="padded"><h2>Posture and outside pressure</h2>
<div class="formula">Vein: 0.78 mmHg per cm × share of column &nbsp; &nbsp; Lymph outlet: 0.736 per cm × share of column<br>Lymph filling: 0.736 × 0.14 per cm + compression</div>
<p>Heights reproduce leg vein pressures measured by telemetry: 48 mmHg sitting and 80 standing, falling to about 21 in slow walking (${cite(["noddeland"])}). Filling pressure rises far less than the vein does (${cite(["franzeck"])}). The outlet share has not been measured directly. It is 0.40, set so that leg flow changes little with posture, as direct sampling found (${cite(["olszewski02"])}). In leg walking it is 0.24, fitted to the rise in flow with cycling (${cite(["olszewski77"])}).</p>
${table(["Region", "Posture", "Below heart (cm)", "Contact (mmHg)", "Muscle squeeze (mmHg)", "Squeezes /min", "Vein column share", "Lymph column share"], Object.entries(POSTURES).flatMap(([site, set]) => Object.entries(set).map(([name, v]) => [site, name, v.height, v.local, v.motion, v.motionRate, v.veinColumn, v.column])))}
<p>Contact pressures and muscle squeezes are assumptions. No study measured all three regions in the same people. ${t(51)} ${t(55)} ${t(91)} ${t(92)} ${t(93)} ${t(94)}</p></article>
<article class="padded"><h2>Vessel conditions</h2>
<p>The names and order come from biopsies of vessels in lymphedema (${cite(["mihara"])}). The numbers are assumptions, chosen so cuff readings fall toward those of patients (${cite(["unno10"])}). Filling pressure is doubled in line with primary lymphedema (${cite(["zaugg"])}).</p>
${table(["Condition", "Width ×", "Muscle strength (mmHg)", "Stiffness ×", "Valve leak (%)", "Filling pressure (mmHg)", "Outflow resistance"], Object.values(HEALTH).map((h) => [h.label, h.size, h.strength, h.stiff, h.leak, h.pin, h.outletR]))}
${table(["Region", "Reference lymph width (mm)", "Vein width (mm)", "Resting rate (/min)"], Object.entries(SITES).map(([k, s]) => [k, s.dl, s.dv, s.rate]))}
<p>Vein width follows Dmax [0.5 + atan((Ptm − P50)/w)/π], based on hand-vein data. ${t(10)} A vein curve you enter in Bench data replaces this within its measured range and sets Dmax.</p></article>
<article class="padded"><h2>Daily swelling</h2>
<div class="formula">dV/dt = ${DAMP} · Kf · (Pvein − garment − Pbalance − V / ${COMPLIANCE}) − joins</div>
<p>V is extra fluid in mL per 100 mL of limb. Kf is ${TISSUE.Leg.kf} µL per 100 mL per minute per mmHg in the calf and ${TISSUE.Arm.kf} in the forearm. Lymph drainage balances filtration up to a vein pressure of ${TISSUE.Leg.piso} and ${TISSUE.Arm.piso} mmHg (${cite(["rossitto"])}, healthy group averaging 68 years). The factor ${DAMP} was fitted to eight hours of sitting (${cite(["kurosawa"])}). People move, so ${100 * STILL}% of upright time counts as fully still, fitted to a normal working day (${cite(["krijnen"])}). The balance pressure falls with pump strength, down to an assumed 5 mmHg with no pumping. Most tissue fluid leaves through lymphatics (${cite(["levick10"])}).</p></article>`;

const device = () => `<article class="padded"><h2>Device, tear force and bench calibration</h2>
  <p>With the device on, a rigid support sets the bore to OD minus twice the support thickness. The unsupported segment may still narrow. Automatic contact uses two walls for an end-to-end overlap, the lymphatic wall for an end-to-side branch, and the selected vessel wall in isolated tests. Select a different stack for your actual design.</p>
  <div class="formula">Gap = (cuff ID − support OD)/2 &nbsp; &nbsp; εc = max(0, 1 − gap / tissue thickness)<br>Ac = π × support OD × contact length × coverage fraction<br>pmean = normal force / Ac &nbsp; or &nbsp; pmean = Eeffective εc<br>ppeak = K (pmean + transfer fraction × Fexternal / Ac)</div>
  <p>One mN/mm² equals one kPa. The supplied 35 kPa modulus and 1.8 peak multiplier are illustrative sensitivity inputs. Replace the linear law using a measured compression curve for the selected stack. Force mode accepts the integrated normal force, which differs from handle force and net vector force. The cylindrical footprint excludes local contact at barbs. See the assembly assumptions below.</p>
  <div class="formula">Tensile failure load (mN) = 1000 × UTS (MPa) × original tissue area (mm²)<br>For an intact tubular gauge section, A = π(OD² − ID²)/4<br>Pressure thrust = |ΔP| × bore area &nbsp; &nbsp; σθ ≈ Ptm D/(2t) &nbsp; &nbsp; τ ≈ 32μ|Q|/(πD³)</div>
  <p>Applied pull and measured force at a specified stretch are alternative axial load cases. A tensile failure estimate assumes a uniform uniaxial specimen. A local tear at a barb needs a separate pull-through test with the actual device. Ring strength is compared with the highest hoop stress anywhere in the matching vessel, using the unloaded wall thickness. With a device fitted, the stretch from an oversized support is added, using the wall modulus on the Injury and stress page. Load per stitch is the larger of the applied pull and the measured tension at this stretch, shared evenly between the stitches. It leaves out pressure and uneven loading, so real stitches can carry more. Hoop stress is an adjacent thin-wall screening estimate, especially limited during collapse. Shear is a straight-tube proxy. Pressure thrust excludes momentum and reaction forces. Normal force cannot be compared directly to axial rupture. Injury may occur before visible tearing. ${t(1)} ${t(3)} ${t(36)} ${t(95)}</p>
  <p>Enter measured first injury pressure, pullout force and cycles to a defined wear endpoint at matched conditions. The cycle counter reports the fraction of a matched test life, without predicting fatigue at other loads. Track tissue source, gauge length, orientation, hydration, strain rate, dwell time, sliding amplitude and histology in the protocol field. Pig data remain pig-specific. For structural damage predictions, a device-specific contact model would need geometry, friction, anisotropic failure data and independent validation.</p></article>
<article class="padded"><h2>CAD and material assumptions</h2>
<h3>CAD assemblies and saved solutions</h3><p>Use Add CAD files to combine parts in one solution. Import solutions saves each selected assembly as a separate design. Check the inferred roles, units, axes, bore and contact length. For a closed cuff the automatic length uses vertices near the bore, excluding protruding latch and pin geometry when possible. Named jaws and pins stay together as one equivalent cuff. Each STEP body keeps its coordinates within that group. Open clips are for visualization only.</p>
  <p>The 3D view places parts on an idealized vessel. The cutaway hides the front of the cuff and tissue. Intersecting surfaces do not measure tissue injury. The fit model assumes coaxial rings and uses their axial overlap for contact length. Rotation and lateral adjustments only affect the preview. Gap, pressure and flow use the effective dimensions and material settings. They do not resolve local contact around turns, pins or hinges. Geometry files do not assign a material grade.</p>
  <p>Save solution keeps parts, placements, meshes and materials on this device. Open a solution and use Apply assembly to recompute on the current vessel. Save run separately to capture the scenario, measurements and outputs. Export a .lymvia file to transfer a design or back it up before clearing browser storage.</p>
<h3>How the fit is calculated</h3>
 <p>In CAD &amp; materials, select an existing part to replace it, or add one. Set its role before importing. Geometry uses centered mesh extents along the vessel axis, maximum transverse span for outer diameter and twice the minimum vertex radius for the bore. Check the axis, units, hole and contact dimensions manually. The resulting assembly uses equivalent elements. It does not mesh tissue against the original surfaces. The shared axial length of the rings sets the footprint. An omitted ring stays rigid at the current manual size. Extra layers take up clearance. Extra bending arms act in series.</p>
 <div class="formula">C_ring = r²/(1000 E t) · C_liner = t/(1000 E) · C_arm = 4 A L³/(1000 E b t³)<br>Wall thickness × strain + p × ΣC = wall thickness − available gap<br>Loaded bore = support ID − 2 C_inner p</div>
 <p>Compliance C is in mm/kPa, dimensions in mm and E in MPa. Rings use mean radius. A is the footprint. Each arm is a rectangular cantilever under a tip load. Gap control solves this relation for positive interference with a linear law or monotone compression data. Specified-load control fixes the force and reports nominal squeeze separately. External transfer affects peak contact only. When pressure is unavailable, the undeformed bore remains in the flow model. Increasing stiffness may produce very small changes when wall compliance dominates.</p>
 <p>The material screen uses peak pressure times r/t for ring stress, direct stress for a liner and 6FL/(bt²) for an arm. These proxies ignore plasticity, local buckling, wear, creep, strut geometry and temperature effects. Grade values are reference data. Sterilization, time in tissue, implant suitability and biological response require separate evidence.</p>
 <h3>Insertion stress at the support ends</h3>
 <div class="formula">B w'''' + K w = k(z) max(0, δ − w)<br>B = Ewall t³/[12(1 − ν²)] · K = Ewall t/R² · δ = OD/2 − R<br>σb = −Ewall t w''/[2(1 − ν²)] · Δσθ = Ewall w/R</div>
 <p>This axisymmetric static approximation treats the adjacent upstream vessel as an elastic cylindrical shell with ν = 0.45, initially at its free diameter. The ends of the computational domain are fixed nine characteristic lengths beyond the support. Radial springs engage only in compression. The support stiffness k is the reciprocal ring compliance times the effective fraction, optionally tapered linearly to zero. Rigid contact uses a numerical cap of 10⁸ K. A finite difference calculation resolves the radial displacement w. Check grid sensitivity before interpretation. Motion loss is 100 k/(K+k) for an ideal local spring pair in contact. It is a sensitivity estimate independent of the arterial studies.</p>
 <p>Edge stress is a separate screening load case. It excludes imposed limb curvature, axial tension, surrounding clip deformation, contact friction and flow feedback. Peaks represent the magnitude of added wall bending. They do not predict damage. Negative peak offset means inside the support. Very short transitions and high stiffness can make peaks grid sensitive. For a coil, effective stiffness and transition length require bench calibration.</p>
 <p>Adjacent shear uses the outlet flow and adjacent upstream diameter. Applied sliding force is an independent test input. Compare only matching specimen types and endpoints. Settings and saved runs are stored locally. Imported meshes remain in browser storage and can be cleared via site data settings. A settings file restores equivalent dimensions. Export a solution from CAD &amp; materials to include the original mesh on another device.</p>
 <p>Local CAD conversion uses <a href="https://github.com/kovacsv/occt-import-js">occt-import-js 0.0.23</a> and Open Cascade. <a href="vendor/license.occt-import-js.txt">Importer license</a>, <a href="vendor/license.occt.txt">Kernel license</a>, <a href="vendor/fflate-license.txt">fflate license</a>.</p>
 <p>The 3D views use <a href="https://threejs.org">three.js</a> (<a href="vendor/three-license.txt">license</a>). Text is set in Atkinson Hyperlegible Next by the Braille Institute (<a href="vendor/font-license.txt">license</a>).</p></article>`;

const numerics = () => `<article class="padded"><h2>Numerical checks for this run</h2>
<p>Backward Euler steps of ${state.result.dt} s, solved together for all segments by damped Newton iteration. If that stalls, each segment is solved in turn until it recovers. Valves can open or shut within a step. Largest volume error in any segment: ${state.result.peakResidual.toExponential(1)} µL. The wall was beyond the measured pressure range for ${fmt(100 * state.result.extrapolate, 0)}% of the time.</p>
<div class="actions"><button id="refine">Repeat with half the time step</button><span id="consistency" role="status"></span></div></article>
<article class="padded"><h2>Source library</h2><p>${LIBRARY.length} entries. The first ${BIBLIOGRAPHY.length} are the project's original reading list. Not every paper sets a number in the model. Under Model check, sources marked Background set nothing.</p><input id="search" type="search" placeholder="Search by title, site, species or measurement" aria-label="Search sources"><div id="refs"></div></article>`;

export function renderMethods() {
  const host = byId("methods");
  if (state.params.engine === "classic") host.dataset.classic = "yes";
  else delete host.dataset.classic;
  host.innerHTML = physiology() + device() + numerics();
  byId("refine").onclick = () => {
    const r = state.result, finer = simulate(state.params, { dt: r.dt / 2 });
    byId("consistency").textContent = isValid(finer)
      ? `Net flow ${fmtZero(r.mean, 2)} becomes ${fmtZero(finer.mean, 2)} µL/min.`
      : "The finer run did not solve.";
  };
  byId("search").oninput = listSources;
  listSources();
}
