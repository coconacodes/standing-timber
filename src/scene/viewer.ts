import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { layOut } from "../model/beams";
import type { Building } from "../model/wood";
import { buildStage, DURATION, STOREY, type Stage } from "./building";
import { buildCity, type City } from "./city";

const FOV = 35, DRIFT = 0.045; // degrees, radians a second
const SKY = "#DFE6E4", KEPT = 5; // buildings kept ready, so going back to one is instant

const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
// Where the camera stands at the moment t: it turns towards the front, then rises and pulls back.
const pose = (t: number) => ({
  angle: 0.72 - 0.25 * ease(t / 1.4) + DRIFT * t,
  rise: 0.16 + 0.3 * ease((t - 2.6) / 3), // radians above the horizon
  back: 0.8 + 0.2 * ease((t - 2.6) / 3.6), // share of the full distance
});

export type Clear = { top: number; right: number; bottom: number }; // pixels kept free of the drawing
export type Viewer = {
  open(b: Building, t: number): void; // build it and show the moment t
  // The same for any building: its size in feet (bare: without the street), and a function that builds its stage.
  openStage(id: string, size: { width: number; depth: number; height: number; bare?: boolean }, make: () => Stage, t: number): void;
  play(): void; // from 0 to the trees
  show(t: number): void; // stop, and show the moment t
  openCity(buildings: Building[]): void;
  inset(clear: Clear): void;
  picture(width: number, height: number, label: [string, string]): Promise<Blob | null>;
  readonly now: { t: number; visibleTrees: number };
};
export type Events = {
  time(t: number): void;
  pick(b: Building): void;
  hover(b: Building | null, x: number, y: number): void;
};

// Returns null when the browser has no WebGL.
export function createViewer(host: HTMLElement, on: Events): Viewer | null {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true });
  } catch {
    return null;
  }
  const canvas = renderer.domElement;
  canvas.setAttribute("aria-hidden", "true");
  canvas.tabIndex = -1;
  host.prepend(canvas);
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  renderer.localClippingEnabled = true;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = false; // the light is still, so shadows change only with the beams
  renderer.shadowMap.needsUpdate = true;

  const camera = new THREE.PerspectiveCamera(FOV, 1, 1, 1000);
  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false;

  const street = new THREE.Scene();
  street.background = new THREE.Color(SKY);
  const fog = (street.fog = new THREE.Fog(SKY, 1, 2));
  const sun = new THREE.DirectionalLight("#FFF3DF", 2.4);
  sun.position.set(70, 130, 90);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.normalBias = 0.4;
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(1, 64).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: "#C9D0CB", roughness: 1 }));
  ground.receiveShadow = true;
  const unit = new THREE.BoxGeometry(1, 1, 1);
  const slab = (color: string) => {
    const m = new THREE.Mesh(unit, new THREE.MeshStandardMaterial({ color, roughness: 1 }));
    m.receiveShadow = true;
    return m;
  };
  const pavement = slab("#D9DDD7"), road = slab("#A4ADA8");
  street.add(new THREE.HemisphereLight("#F4F8F6", "#8A9088", 1.6), sun, sun.target, ground, pavement, road, figure());

  let stage: Stage | null = null, city: City | null = null;
  let scene: THREE.Scene = street, radius = 60, solid = 40;
  let clear: Clear = { top: 0, right: 0, bottom: 0 };
  let t = 0, playing = false, held = false, heldUntil = 0, last = 0, frame = 0;
  const aim = new THREE.Vector3(0, 28, 0);
  const kept = new Map<string, Stage>(); // oldest first

  const draw = () => renderer.render(scene, camera);
  // One draw on the next frame, however many things asked for it.
  const request = () => { frame ||= requestAnimationFrame(tick); };

  function tick(now: number) {
    frame = 0;
    if (playing) {
      const step = Math.min(0.5, Math.max(0, (now - last) / 1000));
      last = now;
      moveTo(Math.min(DURATION, t + step));
      if (t >= DURATION) playing = false;
      moment();
    }
    draw();
    if (playing) request();
  }
  // Moves time, and the camera with it. The camera moves by the difference, so a drag is never undone.
  // A drag holds it still, and for two seconds after.
  const ball = new THREE.Spherical();
  function moveTo(next: number) {
    const a = pose(t), b = pose(next);
    t = next;
    if (held || performance.now() < heldUntil) return;
    ball.setFromVector3(camera.position.sub(aim));
    ball.theta += b.angle - a.angle;
    ball.phi = Math.min(controls.maxPolarAngle, Math.max(0.1, ball.phi - (b.rise - a.rise)));
    ball.radius *= b.back / a.back;
    camera.position.setFromSpherical(ball).add(aim);
    camera.lookAt(aim);
  }
  function moment() {
    stage?.show(t);
    renderer.shadowMap.needsUpdate = true;
    on.time(t);
  }

  function fit(reset: boolean) {
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h);
    const { top, right, bottom } = city ? { top: 0, right: 0, bottom: 0 } : clear;
    camera.aspect = w / h;
    camera.setViewOffset(w, h, right / 2, (bottom - top) / 2, w, h);
    const half = Math.sin(THREE.MathUtils.degToRad(FOV / 2));
    const distance = (city ? city.radius / half : (radius / half) * 0.82) * h / Math.min(h - top - bottom, w - right);
    aim.set(0, city ? 0 : 28, 0);
    controls.target.copy(aim);
    if (city) {
      if (reset) camera.position.set(0, 1.5, 1);
      camera.position.setLength(distance);
    } else {
      const { angle, rise, back } = pose(t);
      if (reset) ball.set(1, Math.PI / 2 - rise, angle); else ball.setFromVector3(camera.position.sub(aim));
      ball.radius = distance * back;
      camera.position.setFromSpherical(ball).add(aim);
    }
    camera.near = distance / 50;
    camera.far = distance * 8;
    camera.updateProjectionMatrix();
    fog.near = distance * 1.5;
    fog.far = distance * 4;
    ground.scale.setScalar(distance * 6);
    controls.minDistance = city ? distance * 0.2 : Math.min(distance * 0.8, solid); // never inside the building
    controls.maxDistance = distance * 1.6;
    controls.maxPolarAngle = Math.PI / 2 - 0.03; // never below the ground
    controls.update();
    request();
  }

  controls.addEventListener("start", () => { held = true; });
  controls.addEventListener("end", () => { held = false; heldUntil = performance.now() + 2000; });
  controls.addEventListener("change", request);
  canvas.addEventListener("webglcontextrestored", () => { renderer.shadowMap.needsUpdate = true; request(); });
  new ResizeObserver(() => fit(false)).observe(host);

  // In the city view, a press that does not move picks the nearest stand.
  let pressed: [number, number] | null = null;
  const nearest = (e: PointerEvent) => city?.nearest(e.offsetX, e.offsetY, camera, host.clientWidth, host.clientHeight) ?? null;
  canvas.addEventListener("pointerdown", (e) => { pressed = [e.clientX, e.clientY]; });
  canvas.addEventListener("pointerup", (e) => {
    const still = pressed && Math.hypot(e.clientX - pressed[0], e.clientY - pressed[1]) < 6;
    const b = still ? nearest(e) : null;
    if (b) on.pick(b);
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!city || e.buttons) return;
    const b = nearest(e);
    canvas.style.cursor = b ? "pointer" : "grab";
    on.hover(b, e.offsetX, e.offsetY);
  });
  canvas.addEventListener("pointerleave", () => on.hover(null, 0, 0));

  function leaveCity() {
    city?.dispose();
    city = null;
    scene = street;
    canvas.style.cursor = "grab";
    on.hover(null, 0, 0);
  }

  // The street in front of the lot, with the front wall at z = front and the figure clear of the trees.
  function lay(side: number, front: number) {
    pavement.scale.set(radius * 14, 0.5, 13);
    pavement.position.set(0, -0.1, front + 6.5);
    road.scale.set(radius * 14, 0.2, 34);
    road.position.set(0, -0.05, front + 30);
    street.getObjectByName("figure")!.position.set(side + 8, 0.15, front + 7);
  }
  lay(12, 25); // an empty lot until the city answers
  fit(true);

  return {
    open(b, at) {
      const f = layOut(b.area, b.front, b.floors);
      this.openStage(`${b.id} ${b.area}`, { width: f.width, depth: f.depth, height: f.floors * STOREY }, () => buildStage(b), at);
    },
    openStage(id, size, make, at) {
      leaveCity();
      if (stage) street.remove(stage.group);
      stage = kept.get(id) ?? make();
      kept.delete(id);
      kept.set(id, stage);
      for (const [old, unused] of kept) {
        if (kept.size <= KEPT) break;
        unused.dispose();
        kept.delete(old);
      }
      radius = stage.radius;
      street.add(stage.group);

      const front = size.depth / 2 + 0.7;
      solid = Math.hypot(size.width, size.depth, size.height) / 2 + 30;
      lay(stage.side, front);
      pavement.visible = road.visible = street.getObjectByName("figure")!.visible = !size.bare;

      const s = sun.shadow.camera;
      s.left = s.bottom = -radius * 1.1;
      s.right = s.top = radius * 1.1;
      s.near = 1;
      s.far = 170 + radius * 3;
      sun.position.set(70, 130, 90).setLength(170 + radius);
      s.updateProjectionMatrix();

      playing = held = false;
      heldUntil = 0;
      t = at;
      fit(true);
      moment();
      request();
    },
    play() {
      if (!stage || city) return;
      held = false;
      heldUntil = 0;
      t = 0;
      fit(true);
      playing = true;
      last = performance.now();
      moment();
      request();
    },
    show(at) {
      if (!stage || city) return;
      playing = false;
      heldUntil = 0;
      moveTo(at);
      moment();
      request();
    },
    openCity(buildings) {
      playing = false;
      city?.dispose();
      city = buildCity(buildings);
      scene = city.scene;
      fit(true);
    },
    inset(next) {
      clear = next;
      fit(false);
    },
    async picture(width, height, label) {
      // Drawn once at the size asked for, then put back, all before the screen refreshes.
      const before = renderer.getPixelRatio();
      renderer.setPixelRatio(1);
      renderer.setSize(width, height, false);
      camera.clearViewOffset();
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      draw();
      const page = document.createElement("canvas");
      page.width = width;
      page.height = height;
      const pen = page.getContext("2d")!;
      pen.drawImage(canvas, 0, 0);
      renderer.setPixelRatio(before);
      fit(false);
      draw();

      pen.fillStyle = "#17211D";
      pen.font = '600 40px "Public Sans", sans-serif';
      pen.fillText(label[0], 48, 80);
      pen.font = '400 22px "Public Sans", sans-serif';
      pen.fillText(label[1], 48, 116);
      pen.fillStyle = "#1E4B39";
      pen.font = '400 30px "Saira Stencil One", sans-serif';
      pen.fillText("Standing Timber", 48, height - 44);
      return new Promise((done) => page.toBlob(done, "image/png"));
    },
    get now() {
      return { t, visibleTrees: stage && !city ? stage.standing(t) : 0 };
    },
  };
}

// One plain standing figure, 5 feet 8 inches tall, so the trees read as tall.
function figure(): THREE.Group {
  const g = new THREE.Group();
  g.name = "figure";
  const skin = new THREE.MeshStandardMaterial({ color: "#17211D", roughness: 1 });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.62, 3.46, 4, 12).translate(0, 2.35, 0), skin);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.43, 16, 12).translate(0, 5.24, 0), skin);
  body.castShadow = head.castShadow = true;
  g.add(body, head);
  return g;
}
