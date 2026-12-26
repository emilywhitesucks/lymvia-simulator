# Lymvia Flow Lab

A browser simulator of lymph vessels, small veins and the surgical joins between them (lymphovenous anastomosis, LVA).

**Research and teaching only. It is not for diagnosis or treatment.**

## What you can do

| Page | Use it to |
| --- | --- |
| Simulate | Choose a region, posture, vessel condition and connection. Turn a live 3D vessel to any angle, open its wall, go inside it, or switch to a dye camera view. |
| Learn | Predict what will happen, run the experiment, and see why. Seven short lessons and a glossary. |
| Daily life | Build a day of lying, sitting, standing and walking. See limb swelling and what a join moves. |
| Explore | Sweep an input, rank what matters most, estimate person-to-person spread, draw a pump curve, run a cuff test. |
| Device | Fit a coupler, import CAD and see it in 3D on the vessel, screen contact pressure and edge stress. |
| Records | Save and compare runs, export CSV or ZIP, enter bench measurements. |
| Evidence | Run the model against published measurements, and read the methods and sources. |

## How the model works

Each vessel is a chain of 2 to 12 pumping segments with valves, solved together with the vein by an implicit volume balance. Segments set their own rhythm from wall stretch, pass contractions to their neighbours, and weaken under fast flow. A slower tissue model follows limb swelling over a week.

Constants come from published measurements where they exist. Where they do not, the app labels them as assumptions. Two examples: muscle strength comes from the human thoracic duct, and the strengths given to diseased vessels are assumed.

## What the 3D vessel shows

Wall width, muscle squeeze, valve state, pressure and the drift of cells are read from the solver at every moment. `test/anatomy.test.js` checks that the drawn widths equal the solved ones. Three things are changed or added so it can be read by eye:

- Widths are drawn about 13 times larger than lengths. The page states the figure for the current setup.
- Blood cells are slowed to a fifth of their speed.
- The fat, stitches and number of cells are illustration only.

Drag to turn it, or use the arrow keys. Click it and scroll to zoom, or pinch on a phone. Browsers without WebGL 2 get a flat drawing instead.

## How well it matches

Run `npm run validate` for the current table, or open Evidence in the app. Rows carry one of three labels:

- **Untouched checks**, never used to set or change the model: 6 of 9 fall inside the measured range. This is the fairest test.
- **Matched after improvement**: 8 of 8. Earlier versions missed or nearly missed five of these. The added physics and lab procedures come from other papers, but we watched the results while working.
- **Fitted on purpose**: these show the model was set correctly and are not counted.

Untouched checks that do not match:

- Resting flow in one leg vessel is 7.3 µL/min. Direct sampling found about 4.2.
- Pumping pressure in healthy 57-year-olds reads 40 mmHg. One lab measured 55 ± 9 and found almost no fall with age.
- Standing should raise the cuff reading by about 9 mmHg. The model shows no rise in 10 mmHg steps.

Changing one main input by 10 to 40% moves at most one of the matched rows out of range.

The daily swelling model probably makes compression look too effective. It was checked on healthy legs only.

Many of the measured ranges are broad, so matching one is a low bar.

## Work on the code

```
npm install
npm run check      # lint, tests, build
npm run validate   # model against measurement
npm run build      # writes docs/, which GitHub Pages serves
```

```
src/data/      presets, inputs, sources, lessons
src/engine/    physics, no page code
src/scene/     3D vessel and CAD viewer (three.js)
src/ui/        pages, charts, controls
test/          physics, evidence, lesson, 3D geometry and version 1 regression tests
docs/          built site
```

Do not edit `docs/app.min.js`, `docs/scene.min.js`, `docs/style.css` or `docs/index.html` by hand. The build overwrites them.

## Version 1 files

Settings and runs saved before version 2 reopen on the original solver and give the same numbers. A regression test checks 44 scenarios against the last version 1 release. Choose **Physiology (version 2)** under All inputs to rerun one on the new model.

`src/` was recovered from the published version 1 bundle, because this repository held only the built files. Some older modules, mainly CAD editing, mesh tools and saved runs, still have short machine-made variable names.
