/** Small chart kit. Static charts are SVG with a pointer readout and a table of the same numbers. */
import { byId, escapeHtml, plain } from "./dom.js";

export const COLOR = { lymph: "#007e61", vein: "#3b55bd", back: "#b3501e", ink: "#10292d", muted: "#4b6568", grid: "#dfe8e5", wash: "#cfe5dd" };

export const FONT = '"Atkinson Hyperlegible Next", system-ui, sans-serif';

/** Size a canvas to its box at device resolution and return a context in CSS pixels. */
export function fitCanvas(canvas, height) {
  const w = canvas.clientWidth || 600;
  const ratio = Math.min(2.5, window.devicePixelRatio || 1);
  if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(height * ratio)) {
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(height * ratio);
    canvas.style.height = height + "px";
  }
  const g = canvas.getContext("2d");
  g.setTransform(ratio, 0, 0, ratio, 0, 0);
  g.clearRect(0, 0, w, height);
  return { g, w, h: height };
}

export function niceTicks(lo, hi, count = 5) {
  if (!(hi > lo)) hi = lo + 1;
  const raw = (hi - lo) / count;
  const base = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * base).find((s) => s >= raw);
  const ticks = [];
  for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + step * 1e-9; v += step) ticks.push(+v.toPrecision(10));
  return ticks;
}
const tidy = (v) => (Math.abs(v) < 1e-9 ? "0" : String(+v.toPrecision(3)));

export function numbersTable(head, rows) {
  return (
    '<details class="numbers"><summary>Show numbers</summary><div class="scroll"><table><thead><tr>' +
    head.map((h) => `<th scope="col">${escapeHtml(h)}</th>`).join("") +
    "</tr></thead><tbody>" +
    rows.map((r) => "<tr>" + r.map((c) => `<td>${escapeHtml(typeof c === "number" ? tidy(c) : c)}</td>`).join("") + "</tr>").join("") +
    "</tbody></table></div></details>"
  );
}

/**
 * Line chart. series: [{ name, color, points: [[x, y]], dash }]. Points share x values.
 * strips: [{ from, to, label, tone }] drawn along the bottom. marks: [{ x, label }].
 */
export function lineChart(host, { series, x, y, strips = [], marks = [], height = 260, label }) {
  if (typeof host === "string") host = byId(host);
  const W = Math.max(300, host.clientWidth || 640), H = height;
  const left = 50, right = 14, top = 14, bottom = 42 + (strips.length ? 22 : 0);
  const all = series.flatMap((s) => s.points);
  const xs = [x.min ?? Math.min(...all.map((p) => p[0])), x.max ?? Math.max(...all.map((p) => p[0]))];
  const ys = [y.min ?? Math.min(0, ...all.map((p) => p[1])), y.max ?? Math.max(0.001, ...all.map((p) => p[1]))];
  const ticksY = niceTicks(ys[0], ys[1], 4);
  ys[1] = Math.max(ys[1], ticksY.at(-1));
  const X = (v) => left + ((W - left - right) * (v - xs[0])) / (xs[1] - xs[0]);
  const Y = (v) => top + ((H - top - bottom) * (ys[1] - v)) / (ys[1] - ys[0]);
  const base = H - bottom;
  const parts = [];
  for (const t of ticksY)
    parts.push(`<line x1="${left}" x2="${W - right}" y1="${Y(t)}" y2="${Y(t)}" class="${t === 0 ? "axis" : "grid"}"/><text x="${left - 8}" y="${Y(t) + 4}" text-anchor="end">${tidy(t)}</text>`);
  for (const t of x.ticks ?? niceTicks(xs[0], xs[1], W < 460 ? 4 : 7))
    parts.push(`<text x="${X(t)}" y="${base + 17}" text-anchor="${X(t) > W - right - 16 ? "end" : "middle"}">${escapeHtml(x.format ? x.format(t) : tidy(t))}</text>`);
  parts.push(`<text x="${(left + W - right) / 2}" y="${base + 35}" text-anchor="middle" class="name">${escapeHtml(x.label)}</text>`);
  for (const s of strips) {
    const a = X(s.from), w = X(s.to) - a;
    parts.push(`<rect x="${a + 1}" y="${H - 17}" width="${Math.max(0, w - 2)}" height="15" rx="2" class="strip ${s.tone}"/>`);
    if (w > s.label.length * 7) parts.push(`<text x="${a + w / 2}" y="${H - 6}" text-anchor="middle" class="stripText">${escapeHtml(s.label)}</text>`);
  }
  for (const m of marks)
    parts.push(`<line x1="${X(m.x)}" x2="${X(m.x)}" y1="${top}" y2="${base}" class="mark"/><text x="${X(m.x) + (X(m.x) > W * 0.7 ? -6 : 6)}" y="${top + 9}" text-anchor="${X(m.x) > W * 0.7 ? "end" : "start"}" class="name">${escapeHtml(m.label)}</text>`);
  for (const s of series)
    parts.push(`<polyline fill="none" stroke="${s.color}" stroke-width="2" stroke-linejoin="round" ${s.dash ? 'stroke-dasharray="6 5"' : ""} points="${s.points.map((p) => X(p[0]).toFixed(1) + "," + Y(p[1]).toFixed(1)).join(" ")}"/>`);
  host.innerHTML =
    (series.length > 1
      ? `<div class="legend">${series.map((s) => `<span><i class="${s.dash ? "dashed" : ""}" style="color:${s.color}"></i>${escapeHtml(s.name)}</span>`).join("")}</div>`
      : "") +
    `<p class="axisName">${escapeHtml(y.label)}</p><div class="chartBox"><svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" tabindex="0" aria-label="${escapeHtml(label)}">${parts.join("")}<line class="cross" y1="${top}" y2="${base}" visibility="hidden"/></svg><div class="tip" hidden></div></div>` +
    numbersTable([x.label, ...series.map((s) => s.name)], thin(series[0].points, 40).map(([v]) => [x.format ? x.format(v) : v, ...series.map((s) => nearest(s.points, v)[1])]));

  const svg = host.querySelector("svg"), tip = host.querySelector(".tip"), cross = host.querySelector(".cross");
  const show = (v) => {
    const at = nearest(series[0].points, v)[0];
    cross.setAttribute("x1", X(at));
    cross.setAttribute("x2", X(at));
    cross.setAttribute("visibility", "visible");
    tip.hidden = false;
    tip.replaceChildren(
      line(x.format ? x.format(at) : tidy(at) + (x.unit ? " " + x.unit : "")),
      ...series.map((s) => line(s.name, plain(nearest(s.points, at)[1]) + " " + (y.unit ?? ""), s.color)),
    );
    const px = (X(at) / W) * svg.clientWidth;
    tip.style.left = (px > svg.clientWidth / 2 ? px - tip.offsetWidth - 12 : px + 12) + "px";
  };
  const hide = () => {
    tip.hidden = true;
    cross.setAttribute("visibility", "hidden");
  };
  let focus = xs[0];
  svg.onpointermove = (e) => {
    const b = svg.getBoundingClientRect();
    show((focus = xs[0] + (((e.clientX - b.left) * W) / b.width - left) / (W - left - right) * (xs[1] - xs[0])));
  };
  svg.onpointerleave = svg.onblur = hide;
  svg.onfocus = () => show(focus);
  svg.onkeydown = (e) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    focus = Math.min(xs[1], Math.max(xs[0], focus + ((e.key === "ArrowRight" ? 1 : -1) * (xs[1] - xs[0])) / 24));
    show(focus);
  };
}
function line(name, value, color) {
  const row = document.createElement("div");
  if (color) {
    const key = document.createElement("i");
    key.style.color = color;
    row.append(key);
  }
  if (value) {
    const b = document.createElement("b");
    b.textContent = value;
    row.append(b, " ");
  }
  row.append(name);
  return row;
}
const nearest = (points, v) => points.reduce((a, b) => (Math.abs(b[0] - v) < Math.abs(a[0] - v) ? b : a));
const thin = (points, max) => points.filter((_, i) => i % Math.ceil(points.length / max) === 0);

/** Horizontal bars around a shared zero line. rows: [{ label, value, note, strong }] */
export function barRows(rows, { unit, digits = 1, positive = COLOR.lymph } = {}) {
  const lo = Math.min(0, ...rows.map((r) => r.value)), hi = Math.max(0, ...rows.map((r) => r.value));
  const span = hi - lo || 1;
  const zero = (100 * -lo) / span;
  return `<div class="barRows">${rows
    .map((r) => {
      const w = (100 * Math.abs(r.value)) / span;
      return `<div class="barRowItem${r.strong ? " strong" : ""}"><span>${escapeHtml(r.label)}${r.note ? `<small>${escapeHtml(r.note)}</small>` : ""}</span><div class="barTrack"><i style="left:${r.value < 0 ? zero - w : zero}%;width:${Math.max(w, 0.4)}%;background:${r.value < 0 ? COLOR.back : positive}" class="${r.value < 0 ? "neg" : ""}"></i><u style="left:${zero}%"></u></div><b>${plain(r.value, digits)} ${escapeHtml(unit)}</b></div>`;
    })
    .join("")}</div>`;
}
