/** Renderer, camera, lights and the draw-only-when-needed loop shared by both 3D views. */
import {
  NeutralToneMapping, Color, DirectionalLight, HemisphereLight, MathUtils, PCFShadowMap, PerspectiveCamera, PMREMGenerator,
  Scene, SRGBColorSpace, Spherical, Vector3, WebGLRenderer,
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

const ease = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

export class Stage {
  constructor(canvas, { background, calm = false, onDraw = () => {} }) {
    this.canvas = canvas;
    this.calm = calm;
    this.onDraw = onDraw;
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = NeutralToneMapping;
    this.renderer.toneMappingExposure = 0.92;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.quality = Math.min(2, window.devicePixelRatio || 1);
    this.scene = new Scene();
    this.scene.background = new Color(background); // skips tone mapping, so it matches the page exactly
    const room = new PMREMGenerator(this.renderer);
    this.scene.environment = room.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.3;
    room.dispose();
    this.key = new DirectionalLight("#fff0dc", 2.1);
    this.key.position.set(-5, 9, 8);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(1024, 1024);
    Object.assign(this.key.shadow.camera, { left: -11, right: 11, top: 7, bottom: -7, near: 1, far: 30 });
    this.key.shadow.bias = -0.0006;
    this.key.shadow.normalBias = 0.03;
    this.rim = new DirectionalLight("#9fe4e0", 1.5);
    this.rim.position.set(6, 3, -9);
    this.scene.add(this.key, this.rim, new HemisphereLight("#dcefeb", "#b98278", 0.95));

    this.camera = new PerspectiveCamera(30, 2, 0.02, 200);
    this.controls = new OrbitControls(this.camera, canvas);
    Object.assign(this.controls, { enableDamping: !calm, dampingFactor: 0.09, rotateSpeed: 0.75, minDistance: 0.4, maxDistance: 60, enableZoom: false });
    // One finger sideways turns the model. Up and down still scrolls the page on a phone.
    canvas.style.touchAction = "pan-y";
    this.controls.addEventListener("change", () => this.invalidate());
    this.controls.addEventListener("start", () => (this.move = null));
    // Fingers pinch to zoom. The mouse wheel has its own rule below.
    canvas.addEventListener("pointerdown", (e) => (this.controls.enableZoom = e.pointerType === "touch"), true);
    canvas.addEventListener("wheel", (e) => {
      // Scrolling the page must not get stuck here. Click the model first, or pinch.
      if (!e.ctrlKey && document.activeElement !== canvas) return;
      e.preventDefault();
      this.zoom(Math.exp(-e.deltaY * (e.ctrlKey ? 0.012 : 0.0016)));
    }, { passive: false });
    this.seen = true;
    new IntersectionObserver(([e]) => {
      this.seen = e.isIntersecting;
      if (this.seen) this.invalidate();
    }).observe(canvas);
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.draw = () => this.renderer.render(this.scene, this.camera);
    this.slow = 0;
    this.resize();
  }

  resize() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (!w || !h) return;
    this.renderer.setPixelRatio(this.quality);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.onResize?.(w, h);
    if (this.home && !this.touched) this.goTo(this.home, true);
    this.invalidate();
  }

  invalidate() {
    if (this.waiting || !this.seen) return;
    this.waiting = requestAnimationFrame((now) => {
      this.waiting = 0;
      this.tick(now);
    });
  }

  tick(now) {
    if (this.move) {
      const m = this.move, t = Math.min(1, (now - (m.start ??= now)) / 700), k = ease(t);
      this.controls.target.lerpVectors(m.fromTarget, m.target, k);
      const s = new Spherical(
        MathUtils.lerp(m.from.radius, m.to.radius, k), MathUtils.lerp(m.from.phi, m.to.phi, k), MathUtils.lerp(m.from.theta, m.to.theta, k));
      this.camera.position.setFromSpherical(s).add(this.controls.target);
      if (t >= 1) this.move = null;
      this.invalidate();
    }
    this.controls.update();
    this.beforeDraw?.(now);
    this.draw();
    this.onDraw();
    // Step quality down if the machine cannot keep up.
    const gap = now - (this.last ?? now);
    this.last = now;
    if (gap > 34 && gap < 250) this.slow++;
    else if (gap < 24) this.slow = Math.max(0, this.slow - 0.5);
    if (this.slow > 45 && this.quality > 1) {
      this.quality = Math.max(1, this.quality - 0.5);
      this.slow = 0;
      this.resize();
    } else if (this.slow > 45 && this.key.castShadow) {
      this.key.castShadow = false;
      this.slow = 0;
    }
  }

  /** Distance that fits a box of this size when seen from a direction. `fill` above 1 crops the ends. */
  fit(size, theta, phi, fill = 1) {
    const back = new Vector3().setFromSphericalCoords(1, phi, theta);
    const right = new Vector3(0, 1, 0).cross(back).normalize(), up = back.clone().cross(right);
    const tan = Math.tan(MathUtils.degToRad(this.camera.fov / 2)), wide = tan * this.camera.aspect;
    let far = 0;
    for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) {
      const c = new Vector3((x * size[0]) / 2, (y * size[1]) / 2, (z * size[2]) / 2);
      far = Math.max(far, Math.abs(c.dot(right)) / wide + c.dot(back), Math.abs(c.dot(up)) / tan + c.dot(back));
    }
    return (1.06 * far) / fill;
  }

  /** view: { target, theta, phi, distance } or a function returning one. */
  goTo(view, instant = false) {
    const v = typeof view === "function" ? view() : view;
    const from = new Spherical().setFromVector3(this.camera.position.clone().sub(this.controls.target));
    // Turn the short way round.
    const theta = from.theta + MathUtils.euclideanModulo(v.theta - from.theta + Math.PI, 2 * Math.PI) - Math.PI;
    const to = new Spherical(v.distance, v.phi, theta), target = new Vector3(...v.target);
    if (instant || this.calm) {
      this.move = null;
      this.controls.target.copy(target);
      this.camera.position.setFromSpherical(to).add(target);
      this.controls.update();
    } else this.move = { from, to, fromTarget: this.controls.target.clone(), target };
    this.invalidate();
  }

  turn(dTheta, dPhi) {
    this.touched = true;
    const s = new Spherical().setFromVector3(this.camera.position.clone().sub(this.controls.target));
    this.goTo({ target: this.controls.target.toArray(), theta: s.theta + dTheta, phi: MathUtils.clamp(s.phi + dPhi, 0.05, 3.09), distance: s.radius }, true);
  }

  zoom(factor) {
    this.touched = true;
    this.move = null;
    const offset = this.camera.position.clone().sub(this.controls.target);
    offset.setLength(MathUtils.clamp(offset.length() / factor, this.controls.minDistance, this.controls.maxDistance));
    this.camera.position.copy(this.controls.target).add(offset);
    this.invalidate();
  }

  /** Page position of a scene point, in CSS pixels, with its depth from the camera. */
  project(point) {
    const v = new Vector3(...point), depth = v.distanceTo(this.camera.position);
    v.project(this.camera);
    return { x: ((v.x + 1) / 2) * this.canvas.clientWidth, y: ((1 - v.y) / 2) * this.canvas.clientHeight, ahead: v.z < 1, depth };
  }
}
