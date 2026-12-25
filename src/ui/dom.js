export function fmt(e, t = 2) {
  return e != null && Number.isFinite(e)
    ? e !== 0 && Math.abs(e) < 10 ** -t
      ? e.toExponential(1)
      : e.toFixed(t)
    : "—";
}

export const byId = (e) => document.getElementById(e);

export function segmented(e, t, n, a) {
  byId(e).replaceChildren();
  for (const [i, s] of Object.entries(t)) {
    const t = document.createElement("button");
    t.textContent = s;
    t.classList.toggle("active", i === n);
    t.setAttribute("aria-pressed", String(i === n));
    t.onclick = () => a(i);
    byId(e).append(t);
  }
}

export function fmtZero(e, t = 2) {
  return Math.abs(e) < 1e-5 ? "≈0" : fmt(e, t);
}

export function metric(e, t, n, a = "") {
  return (
    '<div class="metric"><span>' +
    e +
    '</span><b class="' +
    a +
    '">' +
    t +
    "</b><small>" +
    n +
    "</small></div>"
  );
}

export function table(e, t) {
  const n = (e, t) =>
    "<tr>" +
    e
      .map(
        (e, n) =>
          "<" +
          t +
          (n && typeof e == "number" ? ' class="num"' : "") +
          ">" +
          e +
          "</" +
          t +
          ">",
      )
      .join("") +
    "</tr>";
  return (
    '<div class="scroll"><table><thead>' +
    n(e, "th") +
    "</thead><tbody>" +
    t.map((e) => n(e, "td")).join("") +
    "</tbody></table></div>"
  );
}

export function setWarning(e) {
  byId("warning").hidden = !e;
  byId("warning").textContent = e;
}

export function isValid(e) {
  return e && !e.fail && !e.invalid;
}

export function openDialog(e, t) {
  byId("dialogTitle").textContent = e;
  byId("dialogBody").innerHTML = t;
  if (!byId("modal").open) {
    byId("modal").showModal();
  }
}

export function download(e, t, n) {
  const a = URL.createObjectURL(
    new Blob([t], {
      type: n,
    }),
  );
  const i = document.createElement("a");
  i.href = a;
  i.download = e;
  i.click();
  setTimeout(() => URL.revokeObjectURL(a), 2e3);
}

export const uid = () =>
  crypto.randomUUID?.() ||
  Date.now().toString(36) + Math.random().toString(36).slice(2);

export function escapeHtml(e) {
  return String(e ?? "").replace(
    /[&<>"']/g,
    (e) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[e],
  );
}

export const optionList = (e, t) =>
  Object.entries(e)
    .map(
      ([e, n]) =>
        '<option value="' +
        escapeHtml(e) +
        '" ' +
        (String(t) === e ? "selected" : "") +
        ">" +
        escapeHtml(n) +
        "</option>",
    )
    .join("");

export const cell = (e) =>
  typeof e == "number"
    ? e === 0
      ? "0"
      : String(+e.toPrecision(4))
    : escapeHtml(e || "—");

/** Fixed decimals for people. Never shows an exponent or a minus zero. */
export function plain(value, digits = 1) {
  if (value == null || !Number.isFinite(value)) return "—";
  const text = value.toFixed(digits);
  return /^-0\.?0*$/.test(text) ? text.slice(1) : text.replace("-", "−");
}
