/** Learn page: predict, run, compare, plus a glossary. */
import { GLOSSARY, LESSONS, lessonParams } from "../data/lessons.js";
import { DEFAULTS, SITES } from "../data/scenarios.js";
import { cuffTest } from "../engine/experiments.js";
import { simulate } from "../engine/index.js";
import { barRows } from "./charts.js";
import { byId } from "./dom.js";
import { applyPatch, showPage } from "./app.js";
import { cite } from "./sources.js";
import { state } from "./state.js";

const MEASURES = {
  flow: { unit: "µL/min", name: "Net flow", digits: 1, run: (p) => simulate(p, { seconds: 1, frames: false }).mean },
  frequency: { unit: "per min", name: "Contractions", digits: 2, run: (p) => simulate(p, { seconds: 1, frames: false }).pump.frequency },
  cuff: { unit: "mmHg", name: "Pumping pressure", digits: 0, run: (p) => cuffTest(p).pressure },
};

export function renderLearn() {
  const lesson = LESSONS[state.lesson], guess = state.answers[lesson.id];
  byId("learn").innerHTML = `<div class="learnGrid">
<nav class="lessonList" aria-label="Lessons">${LESSONS.map((l, i) => `<button data-lesson="${i}" class="${i === state.lesson ? "active" : ""}" ${i === state.lesson ? 'aria-current="true"' : ""}>${l.title}<small>${state.answers[l.id] == null ? `${l.minutes} min` : "Done"}</small></button>`).join("")}</nav>
<article class="padded lesson"><h1>${lesson.title}</h1><p>${lesson.intro}</p>
<h2>${lesson.question}</h2>
<div class="guesses" role="group" aria-label="Your prediction">${lesson.options.map((o, i) => `<button data-guess="${i}" ${guess != null ? "disabled" : ""} class="${guess == null ? "" : i === lesson.answer ? "right" : i === guess ? "wrong" : ""}">${o}${guess == null ? "" : i === lesson.answer ? "<small>What the model shows</small>" : i === guess ? "<small>Your guess</small>" : ""}</button>`).join("")}</div>
<div id="lessonResult" aria-live="polite">${guess == null ? "<p>Pick an answer to run the experiment.</p>" : ""}</div></article></div>
<article class="padded"><h2>Words used here</h2><dl class="glossary">${GLOSSARY.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join("")}</dl></article>`;
  for (const b of byId("learn").querySelectorAll("[data-lesson]"))
    b.onclick = () => {
      state.lesson = +b.dataset.lesson;
      renderLearn();
    };
  for (const b of byId("learn").querySelectorAll("[data-guess]"))
    b.onclick = () => {
      state.answers[lesson.id] = +b.dataset.guess;
      renderLearn();
    };
  if (guess != null) showOutcome(lesson, guess);
}

const results = new Map();
function showOutcome(lesson, guess) {
  const m = MEASURES[lesson.measure];
  if (!results.has(lesson.id))
    results.set(lesson.id, lesson.runs.map(([label, setup]) => {
      const params = lessonParams(DEFAULTS, SITES, setup);
      return { label, params, value: m.run(params) };
    }));
  const rows = results.get(lesson.id);
  byId("lessonResult").innerHTML = `<h3>${guess === lesson.answer ? "You called it." : "Not quite."} ${m.name} in each case</h3>
${barRows(rows, { unit: m.unit, digits: m.digits })}
<p class="why">${lesson.why}</p><p class="cites">Based on ${cite(lesson.sources)}</p>
<div class="actions">${rows.map((r, i) => `<button data-open="${i}">Open “${r.label}”</button>`).join("")}</div>
<div class="actions"><button id="again">Try again</button>${state.lesson < LESSONS.length - 1 ? '<button id="nextLesson" class="primary">Next lesson</button>' : '<button id="toSim" class="primary">Go to the simulator</button>'}</div>`;
  for (const b of byId("lessonResult").querySelectorAll("[data-open]"))
    b.onclick = () => {
      state.params = structuredClone(rows[b.dataset.open].params);
      state.time = 0;
      showPage("flow");
    };
  byId("again").onclick = () => {
    delete state.answers[lesson.id];
    renderLearn();
  };
  if (byId("nextLesson")) byId("nextLesson").onclick = () => {
    state.lesson++;
    renderLearn();
    window.scrollTo(0, 0);
  };
  if (byId("toSim")) byId("toSim").onclick = () => applyPatch({}, "flow");
}
