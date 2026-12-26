/** Loads the 3D drawing code once. Rejects if the browser has no WebGL 2. */
export const STAGE = { background: "#0d3a3f", dark: "#071f23", calm: matchMedia("(prefers-reduced-motion: reduce)").matches };

let loading = null;
export function load3d() {
  return (loading ??= new Promise((resolve, reject) => {
    if (!document.createElement("canvas").getContext("webgl2")) return reject(Error("No WebGL 2"));
    const script = document.createElement("script");
    script.src = "scene.min.js?v=" + SCENE_VERSION;
    script.onload = () => resolve(window.LymviaScene);
    script.onerror = () => reject(Error("3D code did not load"));
    document.head.append(script);
  }));
}
