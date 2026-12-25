import { PART_ROLES } from "../data/materials.js";
import { PI, clamp } from "../engine/math.js";
import { byId } from "./dom.js";
import {
  axesFor,
  cachedBounds,
  meshCache,
  partMesh,
  revolve,
  wallProfile,
} from "./mesh.js";
import { loadMeshes } from "./library.js";
import { state } from "./state.js";

export const ROLE_COLORS = {
  inner: [241, 151, 54],
  outer: [86, 106, 146],
  liner: [199, 104, 141],
  spring: [138, 96, 191],
  lymph: [56, 175, 148],
  vein: [88, 158, 216],
};

export const roleSwatch = (e) =>
  '<i style="background:rgb(' + ROLE_COLORS[e].join(",") + ')"></i>';

export function resetCamera() {
  state.camera = {
    yaw: 0.29,
    pitch: 0.18,
    zoom: 1,
  };
}

export const VIEW_MODES = {
  cut: "Cutaway",
  full: "Assembled",
  xray: "X-ray",
  apart: "Exploded",
  part: "Selected part",
};

export function sceneMarkup(e = false) {
  return (
    '<div class="sceneTools"><div class="segment small">' +
    Object.entries(VIEW_MODES)
      .filter(([t]) => !e || ["full", "cut", "xray"].includes(t))
      .map(([e, t]) => '<button data-view="' + e + '">' + t + "</button>")
      .join("") +
    '</div><div class="actions"><button data-action="out" aria-label="Zoom out">−</button><button data-action="in" aria-label="Zoom in">+</button><button data-action="end">End view</button><button data-action="home">Reset view</button></div></div><canvas class="assemblyCanvas" width="1400" height="672" aria-label="Rotatable assembly on a schematic vessel"></canvas><div class="sceneLegend"></div><div class="sceneHint"></div>'
  );
}

export function mountScene(e, t, a = false) {
  const i = e.querySelector("canvas");
  let s;
  let o = a
    ? {
        yaw: 0.29,
        pitch: 0.18,
        zoom: 1,
      }
    : state.camera;
  let r = a ? (t.parts.some((e) => e.key) ? "xray" : "cut") : state.viewMode;
  let l = null;
  let c = 0;
  function d(e = false) {
    if (i.isConnected) {
      (function (e, t, n, a, i = false) {
        const s = i ? 700 : 1400;
        const o = Math.round(0.48 * s);
        if (e.width !== s) {
          e.width = s;
          e.height = o;
        }
        const r = e.getContext("2d");
        const l = r.createImageData(s, o);
        const c = new Uint32Array(l.data.buffer);
        const d = new Float32Array(s * o);
        d.fill(-1 / 0);
        const m = Math.cos(a.yaw);
        const u = Math.sin(a.yaw);
        const p = Math.cos(a.pitch);
        const h = Math.sin(a.pitch);
        let f = 1 / 0;
        let g = -1 / 0;
        let v = 1 / 0;
        let y = -1 / 0;
        const b = t.map((e) => {
          const [t, a, i] = axesFor(e.axis ?? 2);
          const s = e.m ?? 1;
          const o = e.center || [0, 0, 0];
          const r = Math.cos(e.spin || 0);
          const l = Math.sin(e.spin || 0);
          const c = e.mesh;
          const d = new Float32Array(c.length);
          const b = n === "cut" && e.role !== "inner";
          for (let n = 0; n < c.length; n += 3) {
            const b = (c[n + t] - o[t]) * s;
            const w = (c[n + a] - o[a]) * s;
            const x = b * r - w * l + (e.x || 0);
            const k = b * l + w * r + (e.y || 0);
            const M = (c[n + i] - o[i]) * s + (e.z || 0);
            const C = M * m + x * u;
            const S = x * m - M * u;
            const A = S * h - k * p;
            d[n] = C;
            d[n + 1] = A;
            d[n + 2] = k * h + S * p;
            f = Math.min(f, C);
            g = Math.max(g, C);
            v = Math.min(A, v);
            y = Math.max(y, A);
          }
          return {
            b: d,
            col: ROLE_COLORS[e.role],
            cut: b,
            wall: e.wall,
            role: e.role,
          };
        });
        const w =
          Math.min(
            (0.92 * s) / Math.max(g - f, 1e-6),
            (0.83 * o) / Math.max(y - v, 1e-6),
          ) * a.zoom;
        const x = s / 2 - ((f + g) * w) / 2;
        const k = o / 2 - ((v + y) * w) / 2;
        const M = n === "xray";
        if (M) {
          r.clearRect(0, 0, s, o);
          b.sort((e, t) => (e.role === "inner") - (t.role === "inner"));
        }
        for (const { b: e, col: t, cut: n, wall: a, role: i } of b) {
          if (M) {
            c.fill(0);
            d.fill(-1 / 0);
          }
          for (let i = 0; i < e.length; i += 9) {
            const r = e[i];
            const l = e[i + 1];
            const f = e[i + 2];
            const g = e[i + 3] - r;
            const v = e[i + 4] - l;
            const y = e[i + 5] - f;
            const b = e[i + 6] - r;
            const M = e[i + 7] - l;
            const C = e[i + 8] - f;
            const S = v * C - y * M;
            const A = y * b - g * C;
            const P = g * M - v * b;
            if (Math.abs(P) < 1e-15) {
              continue;
            }
            const L = Math.sqrt(S * S + A * A + P * P);
            const T = ((-0.28 * S - 0.62 * A + 0.73 * P) * Math.sign(P)) / L;
            const E = 0.57 + 0.55 * Math.max(0, T) + 0.11 * Math.abs(P / L);
            const D = (a ? 13 : 49) * Math.pow(Math.max(0, T), 18);
            const j =
              4278190080 |
              (Math.min(255, t[2] * E + D) << 16) |
              (Math.min(255, t[1] * E + D) << 8) |
              Math.min(255, t[0] * E + D);
            const R = r * w + x;
            const H = l * w + k;
            const N = Math.max(0, Math.ceil(R + Math.min(0, g, b) * w));
            const F = Math.min(s - 1, Math.floor(R + Math.max(0, g, b) * w));
            const O = Math.max(0, Math.ceil(H + Math.min(0, v, M) * w));
            const V = Math.min(o - 1, Math.floor(H + Math.max(0, v, M) * w));
            const I = 1 / (w * P);
            const $ = M * I;
            const B = -v * I;
            for (let e = O; e <= V; e++) {
              let t = (N - R) * $ - (e - H) * b * I;
              let a = (N - R) * B + (e - H) * g * I;
              for (let i = N, o = e * s + i; i <= F; i++, o++, t += $, a += B) {
                if (t < -1e-5 || a < -1e-5 || t + a > 1.00001) {
                  continue;
                }
                const s = f + t * y + a * C;
                if (!(s <= d[o])) {
                  if (
                    n &&
                    ((i - x) / w) * u + (s * p + ((e - k) / w) * h) * m > 0
                  ) {
                    continue;
                  }
                  d[o] = s;
                  c[o] = j;
                }
              }
            }
          }
          if (M) {
            const e = document.createElement("canvas");
            e.width = s;
            e.height = o;
            e.getContext("2d").putImageData(l, 0, 0);
            r.globalAlpha = a ? 0.5 : i === "inner" ? 0.98 : 0.72;
            r.drawImage(e, 0, 0);
            r.globalAlpha = 1;
          }
        }
        if (!M) {
          r.putImageData(l, 0, 0);
        }
        r.save();
        r.scale(s / 700, s / 700);
        const C = (90 * s) / 700 / w;
        const S = 10 ** Math.floor(Math.log10(C));
        const A = ([5, 2, 1].find((e) => e * S <= C) || 1) * S;
        const P = (A * w * 700) / s;
        r.fillStyle = "#274854";
        r.font = "600 13px system-ui";
        r.fillText(+A.toPrecision(2) + " mm", 18, 307);
        r.fillRect(18, 315, P, 2);
        for (const e of [18, 18 + P]) {
          r.fillRect(e, 312, 2, 8);
        }
        r.restore();
      })(i, s, r, o, e);
    }
  }
  function m() {
    if (!i.isConnected) {
      return;
    }
    s = (function (e, t, n, a, i = false) {
      const s = n === "part";
      const o = n === "apart";
      const r = s || o;
      const l = e.parts.find((e) => e.role === "inner");
      const c = e.parts.find((e) => e.role === "outer");
      const d = (l?.od || t.od) / 2;
      const m = t.dl / 2;
      const p = t.dv / 2;
      const h = t.tl;
      const f = t.tv;
      const g = t.mode === "vein" ? p : m;
      const v = t.mode === "end";
      const y = t.mode === "side";
      const b = Math.max(l?.length || 0, c?.length || 0, 0.15);
      const w = c?.shift || 0;
      const x = (c?.length || b) / 2;
      const k = Math.max(b, 2 * g, c?.od || 0, 0.35);
      const M = (c?.id || t.clip) / 2;
      const C = Math.min((l?.shift || 0) - (l?.length || 0) / 2, w - x);
      const S = Math.max((l?.shift || 0) + (l?.length || 0) / 2, w + x);
      const A = [];
      function P(e, t, n = false, a = 0) {
        A.push({
          role: e,
          mesh: revolve(t, n, a),
          wall: true,
        });
      }
      if (!r && !i) {
        const e = C - 1.02 * k;
        const n = S + 1.02 * k;
        const a = S + 0.21 * k;
        if (v) {
          const t = d + h;
          P(
            "lymph",
            wallProfile(
              [
                [e, m],
                [C - 0.74 * k, m],
                [C, d],
                [S, d],
              ],
              h,
            ),
          );
          P(
            "vein",
            wallProfile(
              [
                [C, t],
                [S, t],
                [S + 0.78 * k, p],
                [n, p],
              ],
              f,
            ),
          );
        } else if (y) {
          const t = a + p + f;
          const n = Math.min(0.91 * p, d);
          const i = Math.max(0.74 * k, 1.42 * p, d + h + 0.07);
          P(
            "vein",
            wallProfile(
              Array.from(
                {
                  length: 49,
                },
                (e, t) => [(2 * i * t) / 48 - i, p],
              ),
              f,
            ),
            t,
            n,
          );
          P(
            "lymph",
            wallProfile(
              [
                [e, m],
                [C - 0.74 * k, m],
                [C, d],
                [S, d],
                [a + f, n],
              ],
              h,
            ),
          );
        } else {
          P(
            t.mode,
            wallProfile(
              [
                [e, g],
                [C - 0.74 * k, g],
                [C, d],
                [S, d],
                [S + 0.74 * k, g],
                [n, g],
              ],
              t.mode === "vein" ? f : h,
            ),
          );
        }
      }
      const L = s ? [e.parts[a]] : e.parts;
      let T = 0;
      for (const e of L) {
        let t = meshCache.get(e.key);
        const n = !!t;
        const a = e.role === "inner" || e.role === "outer";
        if (!n) {
          t =
            e.role === "liner"
              ? partMesh({
                  ...e,
                  role: "outer",
                  od: 2 * M,
                  id: Math.max(0.001, 2 * M - 2 * e.thick),
                  length: 2 * x,
                })
              : partMesh(e);
        }
        const i = cachedBounds(t);
        const r = n ? e.axis : 2;
        const l = i.span[r] * (n ? e.scale : 1);
        const c = o ? T + l / 2 : s ? 0 : e.shift || 0;
        T += l + 0.32 * k;
        A.push({
          mesh: t,
          role: e.role,
          center: (n && !s && e.origin) || i.mid,
          axis: r,
          m: n ? e.scale : 1,
          z: c,
          x: s ? 0 : e.dx || 0,
          y: s
            ? 0
            : (e.dy || 0) + (e.role !== "spring" || n ? 0 : M + e.thick / 2),
          spin: ((e.spin || 0) * PI) / 180,
          missing: e.key && !n,
          key: e.key,
          ring: a,
        });
      }
      return A;
    })(t, state.params, r, a ? 0 : state.partIndex);
    for (const t of e.querySelectorAll("[data-view]")) {
      t.classList.toggle("active", t.dataset.view === r);
      t.setAttribute("aria-pressed", t.dataset.view === r);
    }
    const o = {
      ...PART_ROLES,
      lymph: "Lymphatic",
      vein: "Vein",
    };
    e.querySelector(".sceneLegend").innerHTML = [
      ...new Set(s.map((e) => e.role)),
    ]
      .map((e) => "<span>" + roleSwatch(e) + o[e] + "</span>")
      .join("");
    const l = s.filter((e) => e.key && !e.missing).length;
    e.querySelector(".sceneHint").textContent =
      (s.some((e) => e.missing)
        ? "Mesh unavailable. Equivalent shape shown. "
        : "") +
      (r === "cut"
        ? "Front half of tissue and cuff hidden. "
        : r === "xray"
          ? "Transparent overlay. Depth and occlusion are simplified. "
          : r === "full"
            ? "Switch to Cutaway to see inside. "
            : r === "apart"
              ? "Parts separated for inspection. "
              : "Selected part only. ") +
      (l ? l + " imported mesh" + (l > 1 ? "es" : "") + " · " : "") +
      "Drag to rotate.";
    d();
  }
  for (const t of e.querySelectorAll("[data-view]")) {
    t.onclick = () => {
      r = t.dataset.view;
      if (!a) {
        state.viewMode = r;
      }
      o.zoom = 1;
      m();
    };
  }
  for (const t of e.querySelectorAll("[data-action]")) {
    t.onclick = () => {
      const e = t.dataset.action;
      if (e === "end") {
        Object.assign(o, {
          yaw: PI / 2,
          pitch: 0,
          zoom: 1,
        });
      } else {
        if (e === "home") {
          Object.assign(o, {
            yaw: 0.29,
            pitch: 0.18,
            zoom: 1,
          });
        } else {
          o.zoom = clamp(o.zoom * (e === "in" ? 1.25 : 0.8), 0.45, 6);
        }
      }
      d();
    };
  }
  i.onpointerdown = (e) => {
    l = [e.clientX, e.clientY, o.yaw, o.pitch];
    i.setPointerCapture(e.pointerId);
  };
  i.onpointermove = (e) => {
    if (l) {
      o.yaw = l[2] + 0.009 * (e.clientX - l[0]);
      o.pitch = l[3] + 0.009 * (e.clientY - l[1]);
      if (!c) {
        c = requestAnimationFrame(() => {
          c = 0;
          d(!!l);
        });
      }
    }
  };
  i.onlostpointercapture = i.onpointerup = () => {
    if (l) {
      l = null;
      d();
    }
  };
  m();
  if (s.some((e) => e.missing)) {
    loadMeshes(t)
      .then(m)
      .catch(() => {});
  }
  return m;
}

export function renderAppliedView() {
  const e = byId("appliedView");
  const t = state.params.device && state.params.design;
  e.hidden = !t;
  byId("flowLabel").hidden = !!t;
  byId("vessels").hidden = !!t && state.show3d;
  if (t) {
    e.innerHTML =
      '<div class="sceneTools"><strong></strong><div class="segment small"><button id="viewCAD">3D assembly</button><button id="viewMotion">Flow animation</button></div></div><div id="flow3d"></div>';
    e.querySelector("strong").textContent = state.params.design.name;
    byId("viewCAD").onclick = () => {
      state.show3d = true;
      renderAppliedView();
    };
    byId("viewMotion").onclick = () => {
      state.show3d = false;
      renderAppliedView();
    };
    byId("viewMotion").classList.toggle("active", !state.show3d);
    byId("viewCAD").classList.toggle("active", state.show3d);
    if (state.show3d) {
      byId("flow3d").innerHTML = sceneMarkup(true);
      mountScene(byId("flow3d"), state.params.design, true);
      byId("flow3d").insertAdjacentHTML(
        "beforeend",
        '<p class="note">Static placement on idealized walls. The chart below follows simulated flow over time.</p>',
      );
    }
  } else {
    e.replaceChildren();
  }
}
