import { PART_ROLES, newPart } from "../data/materials.js";
import { validateDesign } from "../engine/design.js";
import { uid } from "./dom.js";
import {
  MAX_TRIANGLES,
  measurePart,
  meshBounds,
  meshCache,
  readCad,
} from "./mesh.js";
import { resetCamera } from "./scene.js";
import { state } from "./state.js";

export function withStore(e, t, n) {
  return new Promise((a, i) => {
    const s = indexedDB.open("lymvia-geometry", 2);
    s.onupgradeneeded = () => {
      for (const e of ["parts", "solutions"]) {
        if (!s.result.objectStoreNames.contains(e)) {
          s.result.createObjectStore(e);
        }
      }
    };
    s.onerror = () => i(s.error);
    s.onblocked = () => i(Error("Close older simulator tabs and retry."));
    s.onsuccess = () => {
      const o = s.result;
      let r;
      let l;
      let c;
      o.onversionchange = () => o.close();
      try {
        r = o.transaction(e, t);
        l = n((e) => r.objectStore(e));
      } catch (e) {
        c = e;
        r?.abort();
        o.close();
        i(c);
        return;
      }
      r.oncomplete = () => {
        o.close();
        a(l?.result);
      };
      r.onabort = () => {
        o.close();
        i(c || r.error || Error("Storage unavailable"));
      };
    };
  });
}

export async function loadMeshes(e) {
  const t = [...new Set(e.parts.map((e) => e.key).filter(Boolean))];
  await Promise.all(
    t.map(async (e) => {
      if (!meshCache.has(e)) {
        const t = await (function (e) {
          return withStore(["parts"], "readonly", (t) => t("parts").get(e));
        })(e);
        if (!(t instanceof Float32Array)) {
          throw Error(
            "Mesh unavailable. Reimport the CAD file or a .lymvia backup.",
          );
        }
        meshCache.set(e, t);
      }
    }),
  );
  return t;
}

export async function loadSolutions() {
  try {
    state.solutions = (
      await withStore(["solutions"], "readonly", (e) => e("solutions").getAll())
    ).sort((e, t) => t.time - e.time);
    state.storageError = "";
  } catch {
    state.storageError =
      "Browser storage unavailable. Export your solutions to keep them.";
  }
  state.solutionsLoaded = true;
}

export function uniqueName(e, t = "") {
  const n = e.trim().slice(0, 80) || "Untitled solution";
  let a = n;
  let i = 2;
  for (
    ;
    state.solutions.some(
      (e) => e.id !== t && e.d.name.toLowerCase() === a.toLowerCase(),
    );
  ) {
    a = n.slice(0, 70) + " (" + i++ + ")";
  }
  return a;
}

export async function saveSolutionRecord(e, t) {
  validateDesign(e, false);
  const n = await loadMeshes(e);
  if (
    e.parts.reduce((e, t) => e + (meshCache.get(t.key)?.length || 0), 0) >
    9 * MAX_TRIANGLES
  ) {
    throw Error("Simplify the assembly to fewer than 900,000 triangles.");
  }
  const a = {
    id: t || uid(),
    time: Date.now(),
    d: structuredClone(e),
  };
  a.d.name = uniqueName(e.name, t);
  await withStore(["parts", "solutions"], "readwrite", (e) => {
    for (const t of n) {
      e("parts").put(meshCache.get(t), t);
    }
    return e("solutions").put(a, a.id);
  });
  state.solutions = [a, ...state.solutions.filter((e) => e.id !== a.id)];
  state.storageError = "";
  return a;
}

export function openDesign(e, t = "", n = false) {
  state.design = structuredClone(e);
  state.solutionId = t;
  state.partIndex = 0;
  state.designDirty = n;
  state.draftPending = true;
  state.viewMode = e.parts.some((e) => e.key) ? "xray" : "cut";
  resetCamera();
}

export function adoptDesign(e) {
  if (!state.designDirty) {
    openDesign(e);
    state.draftPending = false;
  }
}

export function guessRole(e) {
  const t = e.toLowerCase();
  return /coil|helix|stent|mandrel|inner(?!outer)|scaffold|support/.test(t)
    ? "inner"
    : /clip|cuff|clamp|keeper|jaw|hinge|latch|external|outer|collar/.test(t)
      ? "outer"
      : /liner|spacer|gasket/.test(t)
        ? "liner"
        : /flexure|spring|arm\b/.test(t)
          ? "spring"
          : "";
}

export const baseName = (e) => e.replace(/\.[^.]+$/, "").slice(0, 90);

export function splitBodies(e, t, a) {
  const { a: s, bodies: o } = t;
  const r = o.filter((e) => guessRole(e.name) === "inner");
  const l = o.filter((e) => !r.includes(e));
  const c =
    r.length && l.length && l.some((e) => guessRole(e.name) === "outer");
  const d = (
    c
      ? [
          ["inner", r],
          ["outer", l],
        ]
      : [
          [
            guessRole(o.map((e) => e.name).join(" ")) || guessRole(e.name) || a,
            o,
          ],
        ]
  ).map(([t, a]) => {
    let o = s;
    if (c) {
      o = new Float32Array(a.reduce((e, t) => e + t.end - t.start, 0));
      let e = 0;
      for (const t of a) {
        o.set(s.subarray(t.start, t.end), e);
        e += t.end - t.start;
      }
    }
    const r = newPart(
      t,
      c
        ? t === "inner"
          ? a[0].name || PART_ROLES.inner
          : "Clip assembly"
        : baseName(e.name),
    );
    Object.assign(r, {
      key: uid(),
      file: e.name,
      bodyNames: a
        .map((e) => e.name)
        .filter(Boolean)
        .slice(0, 80),
    });
    if (t === "outer" && /(^|[_\s.-])open(ed)?([_\s.-]|$)/i.test(e.name)) {
      r.open = true;
    }
    const { mid: l, span: d } = meshBounds(o);
    if (l.every((e, t) => Math.abs(e) <= 0.035 * d[t])) {
      r.origin = [0, 0, 0];
    }
    measurePart(r, o, true);
    return {
      c: r,
      mesh: o,
    };
  });
  if (c) {
    const { c: e, mesh: t } = d[0];
    const n = e.origin || meshBounds(t).mid;
    for (const t of d) {
      t.c.origin = n.slice();
      t.c.axis = e.axis;
      measurePart(t.c, t.mesh);
      const a = meshBounds(t.mesh).mid;
      t.c.shift = +(a[e.axis] - n[e.axis]).toFixed(5);
      t.c.origin[e.axis] = a[e.axis];
    }
  }
  return d;
}

export async function importParts(e, t = null, a = null) {
  if (!e.length || e.length > 24) {
    throw Error("Choose 1–24 CAD files.");
  }
  if (e.length > 1) {
    a = null;
  }
  const i = t
    ? structuredClone(t)
    : {
        name: baseName(e[0].name),
        parts: [],
      };
  const s = new Set();
  const o = new Map();
  const r = [];
  let l = 0;
  for (const t of e) {
    const e =
      a != null
        ? i.parts[a]?.role
        : ["inner", "outer", "liner"].find(
            (e) => !s.has(e) && !i.parts.some((t) => t.key && t.role === e),
          ) || "liner";
    const c = splitBodies(t, await readCad(t), e || "inner");
    for (const { c: t, mesh: d } of c) {
      const m = a != null && c.length === 1 && t.role === e;
      const u = ["inner", "outer"].includes(t.role);
      if (u && s.has(t.role)) {
        throw Error(
          "Two files look like " +
            PART_ROLES[t.role].toLowerCase() +
            "s. Use Import solutions for alternatives or replace a single selected part.",
        );
      }
      s.add(t.role);
      let p = m
        ? a
        : i.parts.findIndex((e) => e.role === t.role && (!e.key || u));
      if (p >= 0) {
        const e = i.parts[p];
        for (const n of ["E", "rho", "yieldMPa", "grade", "custom"]) {
          t[n] = e[n];
        }
        i.parts[p] = t;
      } else {
        p = i.parts.push(t) - 1;
      }
      if (i.parts.length > 24) {
        throw Error("Use at most 24 components per solution.");
      }
      r.push(p);
      o.set(t.key, d);
      l += d.length / 9;
      if (l > MAX_TRIANGLES) {
        throw Error("Simplify the assembly to fewer than 900,000 triangles.");
      }
    }
  }
  if (!(
    !t ||
    t.parts.some((e) => e.key) ||
    state.solutionId ||
    i.name !== "Support and cuff"
  )) {
    i.name = baseName(e[0].name);
  }
  if (
    i.parts.reduce(
      (e, t) => e + ((o.get(t.key) || meshCache.get(t.key))?.length || 0),
      0,
    ) >
    9 * MAX_TRIANGLES
  ) {
    throw Error("Simplify the assembly to fewer than 900,000 triangles.");
  }
  for (const [e, t] of o) {
    meshCache.set(e, t);
  }
  return {
    d: i,
    index: r[0],
    pending: o,
  };
}

export const LYMVIA_MAGIC = 827152716;

export async function readLymviaFile(e) {
  if (e.size < 8 || e.size > 37748736) {
    throw Error("Choose a valid .lymvia solution up to 36 MB.");
  }
  const t = await e.arrayBuffer();
  const n = new DataView(t);
  const a = n.getUint32(4, true);
  const i = () => {
    throw Error("Unrecognized or incomplete .lymvia file.");
  };
  if (
    n.getUint32(0, true) !== LYMVIA_MAGIC ||
    a > 1048576 ||
    a + 8 > t.byteLength
  ) {
    i();
  }
  const {
    d: s,
    keys: o,
    lengths: r,
  } = JSON.parse(new TextDecoder().decode(new Uint8Array(t, 8, a)));
  validateDesign(s, false);
  if (
    !Array.isArray(o) ||
    !Array.isArray(r) ||
    o.length > 24 ||
    o.length !== r.length ||
    new Set(o).size !== o.length
  ) {
    i();
  }
  let c = 8 + a;
  let d = 0;
  const m = new Map();
  const u = new Map();
  for (const [e, n] of r.entries()) {
    d += n;
    if (
      !Number.isSafeInteger(n) ||
      n <= 0 ||
      n % 9 ||
      n > 27e5 ||
      d > 9 * MAX_TRIANGLES ||
      c + 4 * n > t.byteLength ||
      !s.parts.some((t) => t.key && t.key === o[e])
    ) {
      i();
    }
    const a = new Float32Array(t.slice(c, c + 4 * n));
    c += 4 * n;
    if (!a.every((e) => Number.isFinite(e) && Math.abs(e) <= 1e8)) {
      i();
    }
    const r = uid();
    u.set(o[e], r);
    m.set(r, a);
  }
  if (
    c !== t.byteLength ||
    s.parts.reduce((e, t) => e + (m.get(u.get(t.key))?.length || 0), 0) >
      9 * MAX_TRIANGLES
  ) {
    i();
  }
  for (const e of s.parts) {
    if (e.key) {
      if (!u.has(e.key)) {
        i();
      }
      e.key = u.get(e.key);
    }
  }
  for (const [e, t] of m) {
    meshCache.set(e, t);
  }
  return s;
}
