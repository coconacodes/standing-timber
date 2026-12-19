import * as THREE from "three";
import type { Building } from "../model/wood";
import outlines from "./boroughs.json";

// A flat map in kilometres, centred on the five boroughs. North is -z.
const LAT = 40.705, LON = -73.975, KM = 111.32, SQUASH = Math.cos((40.7 * Math.PI) / 180);
const place = (lon: number, lat: number): [number, number] => [(lon - LON) * SQUASH * KM, -(lat - LAT) * KM];

const TREES_PER_CONE = 10;
export const conesFor = (trees: number) => Math.max(1, Math.round(trees / TREES_PER_CONE));

export type City = {
  scene: THREE.Scene; radius: number;
  nearest(x: number, y: number, camera: THREE.Camera, width: number, height: number): Building | null;
  dispose(): void;
};

export function buildCity(buildings: Building[]): City {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#DFE6E4");
  const sun = new THREE.DirectionalLight("#FFF3DF", 2.4);
  sun.position.set(-30, 50, 20);
  scene.add(new THREE.HemisphereLight("#F4F8F6", "#8A9088", 1.6), sun);

  const shapes = outlines.features.flatMap((f) => (f.geometry.coordinates as number[][][][]).map((polygon) => {
    const [outer, ...holes] = polygon.map((ring) => ring.map(([lon, lat]) => {
      const [x, z] = place(lon!, lat!);
      return new THREE.Vector2(x, -z);
    }));
    const shape = new THREE.Shape(outer);
    shape.holes = holes.map((h) => new THREE.Path(h));
    return shape;
  }));
  const land = new THREE.ExtrudeGeometry(shapes, { depth: 0.35, bevelEnabled: false })
    .rotateX(-Math.PI / 2).translate(0, -0.35, 0);
  const soil = new THREE.MeshStandardMaterial({ color: "#C3CBC4", roughness: 1 });
  const shore = new THREE.LineSegments(
    new THREE.EdgesGeometry(land, 40), new THREE.LineBasicMaterial({ color: "#8E9A93" }));
  scene.add(new THREE.Mesh(land, soil), shore);

  const placed = buildings.filter((b) => b.lat !== null && b.lon !== null);
  const spots = placed.map((b) => {
    const [x, z] = place(b.lon!, b.lat!);
    return new THREE.Vector3(x, 0, z);
  });
  const cone = new THREE.ConeGeometry(0.27, 1.25, 7).translate(0, 0.625, 0);
  const needles = new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true });
  const cones = placed.reduce((n, b) => n + conesFor(b.trees), 0);
  const mesh = new THREE.InstancedMesh(cone, needles, cones);
  const m4 = new THREE.Matrix4(), tint = new THREE.Color();
  let i = 0;
  placed.forEach((b, n) => {
    for (let k = 0; k < conesFor(b.trees); k++, i++) {
      const angle = k * 2.39996, out = 0.3 * Math.sqrt(k), size = 1 - (k % 4) * 0.09; // a sunflower spiral
      m4.makeScale(size, size, size)
        .setPosition(spots[n]!.x + Math.cos(angle) * out, 0, spots[n]!.z + Math.sin(angle) * out);
      mesh.setMatrixAt(i, m4);
      mesh.setColorAt(i, tint.setHSL(0.39 + (k % 5) * 0.01, 0.4, 0.18 + (k % 3) * 0.04));
    }
  });
  mesh.frustumCulled = false;
  scene.add(mesh);

  const p = new THREE.Vector3();
  return {
    scene, radius: 24,
    nearest(x, y, camera, width, height) {
      let best: Building | null = null, reach = 22; // pixels
      spots.forEach((spot, n) => {
        p.copy(spot).setY(0.5).project(camera);
        const away = Math.hypot(((p.x + 1) / 2) * width - x, ((1 - p.y) / 2) * height - y);
        if (away < reach) { reach = away; best = placed[n]!; }
      });
      return best;
    },
    dispose() {
      for (const g of [land, shore.geometry, cone]) g.dispose();
      for (const m of [soil, shore.material, needles]) m.dispose();
      mesh.dispose();
    },
  };
}
