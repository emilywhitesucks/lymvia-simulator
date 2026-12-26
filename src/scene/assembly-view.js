/** 3D view of a device design on the vessel, used by the CAD page. */
import { Box3, DoubleSide, Group, MeshPhysicalMaterial, Plane, Vector3 } from "three";
import { PI } from "../engine/math.js";
import { DEVICE_COLORS, partToMesh } from "./parts.js";
import { Stage } from "./stage.js";

const WALL = { lymph: "#f0b9a8", vein: "#7f90d8" };
const HOME = { theta: -0.5, phi: 1.2 };

export function createAssemblyView(canvas, { background, calm, onDraw }) {
  const stage = new Stage(canvas, { background, calm, onDraw });
  stage.renderer.localClippingEnabled = true;
  const group = new Group(), front = new Plane(new Vector3(0, 0, -1), 0);
  group.rotation.y = PI / 2; // parts are built along z, the vessel lies left to right
  stage.scene.add(group);
  let size = [1, 1, 1], centre = [0, 0, 0], shownMode = "";
  const view = (theta, phi) => () => ({ target: centre, theta, phi, distance: stage.fit(size, theta, phi) });
  return {
    stage,
    show(items, mode) {
      group.traverse((o) => {
        o.geometry?.dispose();
        o.material?.dispose();
      });
      group.clear();
      for (const item of items) {
        const wall = item.role in WALL, see = mode === "xray" && item.role !== "inner";
        const material = new MeshPhysicalMaterial({
          color: WALL[item.role] ?? DEVICE_COLORS[item.role], side: DoubleSide, roughness: wall ? 0.45 : 0.32, clearcoat: wall ? 0.5 : 0.25,
          metalness: item.role === "inner" ? 0.7 : 0.1, transparent: see, opacity: see ? (wall ? 0.22 : 0.4) : 1, depthWrite: !see,
          clippingPlanes: mode === "cut" && item.role !== "inner" ? [front] : null, clipShadows: true,
        });
        const mesh = partToMesh(item, material);
        mesh.castShadow = !see;
        group.add(mesh);
      }
      group.updateMatrixWorld(true);
      const box = new Box3().setFromObject(group);
      if (box.isEmpty()) return;
      size = box.getSize(new Vector3()).toArray();
      centre = box.getCenter(new Vector3()).toArray();
      // Bring any design, tiny or large, to a size that suits the lights and the camera.
      const k = 6 / Math.max(...size);
      group.scale.setScalar(k * group.scale.x);
      size = size.map((v) => v * k);
      centre = centre.map((v) => v * k);
      this.unit = group.scale.x;
      stage.home = view(HOME.theta, HOME.phi);
      if (mode !== shownMode || !stage.touched) stage.goTo(stage.home, !shownMode);
      shownMode = mode;
      stage.invalidate();
    },
    home() {
      stage.touched = false;
      stage.goTo(stage.home);
    },
    end() {
      stage.touched = true;
      stage.goTo(view(-PI / 2 + 0.001, PI / 2));
    },
    /** Pixels per mm at the middle of the model. */
    pixelsPerMm() {
      const d = stage.camera.position.distanceTo(stage.controls.target);
      return (canvas.clientHeight * (this.unit ?? 1)) / (2 * Math.tan((stage.camera.fov * PI) / 360) * d);
    },
  };
}
