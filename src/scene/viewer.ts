import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { layOut } from "../model/beams";
import type { Building } from "../model/wood";
import { buildStage, DURATION, type Stage } from "./building";
import { buildCity, type City } from "./city";

const FOV = 35, DRIFT = 0.045; // degrees, radians a second
const SKY = "#DFE6E4";

export type Viewer = {
  open(b: Building, t: number): void; // build it and show the moment t
  play(): void; // from 0 to the trees
  show(t: number): void; // stop, and show the moment t
  openCity(buildings: Building[]): void;
  inset(right: number): void; // pixels covered by the call sheet on the right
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
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = false; // the light is still, so shadows change only with the beams
  renderer.shadowMap.needsUpdate = true;

  const camera = new THREE.PerspectiveCamera(FOV, 1, 1, 1000);
  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false;
  canvas.style.touchAction = "pan-y"; // a thumb can still scroll the page past the drawing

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
  let scene: THREE.Scene = street, radius = 80, covered = 0;
  let t = 0, playing = false, drifting = false, last = 0, frame = 0;
  const aim = new THREE.Vector3(0, 28, 0);

  const draw = () => renderer.render(scene, camera);
  // One draw on the next frame, however many things asked for it.
  const request = () => { frame ||= requestAnimationFrame(tick); };

  function tick(now: number) {
    frame = 0;
    if (playing) {
      const step = Math.min(0.5, Math.max(0, (now - last) / 1000));
      last = now;
      t = Math.min(DURATION, t + step);
      if (drifting) {
        camera.position.sub(aim).applyAxisAngle(THREE.Object3D.DEFAULT_UP, step * DRIFT).add(aim);
        camera.lookAt(aim);
      }
      if (t >= DURATION) playing = false;
      moment();
    }
    draw();
    if (playing) request();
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
    const right = city ? 0 : covered, aspect = (w - right) / h;
    camera.aspect = w / h;
    if (right) camera.setViewOffset(w, h, right / 2, 0, w, h); else camera.clearViewOffset();
    const distance = city
      ? city.radius / Math.sin(THREE.MathUtils.degToRad(FOV / 2)) / Math.min(1, aspect)
      : (radius / Math.sin(THREE.MathUtils.degToRad(FOV / 2))) * 0.82 / Math.min(1, aspect);
    aim.set(0, city ? 0 : 28, 0);
    controls.target.copy(aim);
    if (reset) {
      const angle = city ? 0 : 0.72, high = city ? 1.5 : 0.3;
      camera.position.set(Math.sin(angle), high, Math.cos(angle));
      if (city) camera.position.setLength(distance);
      else camera.position.multiplyScalar(distance); // 0.3 of the distance above the ground
    } else {
      camera.position.sub(aim).setLength(distance * (city ? 1 : Math.hypot(1, 0.3))).add(aim);
    }
    camera.near = distance / 50;
    camera.far = distance * 8;
    camera.updateProjectionMatrix();
    fog.near = distance * 1.5;
    fog.far = distance * 4;
    ground.scale.setScalar(distance * 6);
    controls.minDistance = distance * 0.35;
    controls.maxDistance = distance * 1.6;
    controls.maxPolarAngle = Math.PI / 2 - 0.03; // never below the ground
    controls.update();
    request();
  }

  controls.addEventListener("start", () => { drifting = false; });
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

  return {
    open(b, at) {
      leaveCity();
      if (stage) { street.remove(stage.group); stage.dispose(); }
      stage = buildStage(b);
      radius = stage.radius;
      street.add(stage.group);

      const f = layOut(b.area, b.front, b.floors), front = f.depth / 2 + 0.7;
      pavement.scale.set(radius * 14, 0.5, 13);
      pavement.position.set(0, -0.1, front + 6.5);
      road.scale.set(radius * 14, 0.2, 34);
      road.position.set(0, -0.05, front + 30);
      street.getObjectByName("figure")!.position.set(f.width / 2 + 5, 0.15, front + 8);

      const s = sun.shadow.camera;
      s.left = s.bottom = -radius * 1.1;
      s.right = s.top = radius * 1.1;
      s.near = 1;
      s.far = 170 + radius * 3;
      sun.position.set(70, 130, 90).setLength(170 + radius);
      s.updateProjectionMatrix();

      playing = false;
      t = at;
      fit(true);
      moment();
      request();
    },
    play() {
      if (!stage || city) return;
      t = 0;
      playing = drifting = true;
      last = performance.now();
      moment();
      request();
    },
    show(at) {
      if (!stage || city) return;
      playing = false;
      t = at;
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
    inset(right) {
      if (right === covered) return;
      covered = right;
      fit(false);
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
