import * as THREE from "three";
import { layOut } from "../model/beams";
import type { Building } from "../model/wood";

// Scene units are feet. The lot is centred on the origin, the street runs along x at +z.
export const DURATION = 7; // seconds from click to trees
export const STOREY = 10.5;
const LOG = 40; // storey height, usable log length of one tree

const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const phase = (t: number, from: number, to: number) => ease((t - from) / (to - from));

// A small repeatable random source, so one building always grows the same forest.
function random(seed: string) {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

export type Beam = { at: THREE.Vector3; size: THREE.Vector3; floor: number; tree: number; slot: number };

export type Stage = {
  group: THREE.Group; radius: number; // half the diagonal of everything the scene ever shows
  side: number; // feet from the middle to the side of the building or the forest, whichever is wider
  show(t: number): void; // t in seconds, 0 to DURATION, in any order
  standing(t: number): number; // how many trees are up at the moment t
  dispose(): void;
};

// What it takes to draw one building: its beams, its walls, its windows and its number of trees.
export type Plot = {
  id: string; trees: number; levels: number; top: number; width: number; depth: number;
  beams: Beam[]; shell: THREE.BufferGeometry; panes: THREE.Matrix4[];
};

export function buildStage(b: Building): Stage {
  const f = layOut(b.area, b.front, b.floors);
  const top = f.floors * STOREY;

  // Every beam, where it sits in the building.
  const beams: Beam[] = [];
  const push = (x: number, y: number, z: number, sx: number, sy: number, sz: number, floor: number) =>
    beams.push({ at: new THREE.Vector3(x, y, z), size: new THREE.Vector3(sx, sy, sz), floor, tree: 0, slot: 0 });
  const bay = f.width / (f.girders + 1);
  const rowZ = (i: number) => -f.depth / 2 + (f.joistsPerRow > 1 ? (i / (f.joistsPerRow - 1)) * f.depth : 0);
  for (let n = 0; n < f.floors; n++) {
    const y = n * STOREY + 1;
    for (let g = 1; g <= f.girders; g++) push(-f.width / 2 + g * bay, y - 0.9, 0, 0.67, 1, f.depth, n);
    for (let i = 0; i < f.joistsPerRow; i++)
      for (let k = 0; k <= f.girders; k++) push(-f.width / 2 + (k + 0.5) * bay, y, rowZ(i), bay - 0.3, 0.83, 0.3, n);
  }
  for (let i = 0; i < f.joistsPerRow; i++) push(0, top, rowZ(i), f.width, 0.67, 0.3, f.floors);

  const bays = Math.max(2, Math.round(f.width / 8)), panes: THREE.Matrix4[] = [];
  for (let n = 0; n < f.floors; n++) for (let i = 0; i < bays; i++) for (const side of [1, -1])
    panes.push(new THREE.Matrix4().compose(
      new THREE.Vector3(((i + 0.5) / bays - 0.5) * f.width, n * STOREY + 6, side * (f.depth / 2 + 0.75)),
      new THREE.Quaternion(), new THREE.Vector3(f.width / bays * 0.45, 5.4, 0.12)));
  return raise({
    id: b.id, trees: Math.max(1, b.trees), levels: f.floors, top, width: f.width, depth: f.depth, beams, panes,
    shell: new THREE.BoxGeometry(f.width + 1.4, top + 3, f.depth + 1.4).translate(0, (top + 3) / 2, 0),
  });
}

export function raise({ id, trees, levels, top, width, depth, beams, shell, panes: windows }: Plot): Stage {
  const rnd = random(id);
  const group = new THREE.Group();

  // Where each tree stands: a jittered grid over the lot, spilling past it when the lot is full.
  const ground = Math.max(width * depth, trees * 95);
  const gw = Math.sqrt(ground * Math.min(1, Math.max(0.35, width / depth))), gd = ground / gw;
  const cols = Math.max(1, Math.round(Math.sqrt((trees * gw) / gd))), rows = Math.ceil(trees / cols);
  const spots = Array.from({ length: trees }, (_, i) => new THREE.Vector3(
    ((i % cols) + 0.5 + (rnd() - 0.5) * 0.6) / cols * gw - gw / 2, 0,
    (Math.floor(i / cols) + 0.5 + (rnd() - 0.5) * 0.6) / rows * gd - gd / 2))
    .sort((a, b) => b.z - a.z); // the front of the lot grows first
  const tall = spots.map(() => 0.82 + rnd() * 0.36);
  const perTree = Math.ceil(beams.length / trees);
  beams.forEach((m, i) => { m.tree = i % trees; m.slot = Math.floor(i / trees); });

  const box = new THREE.BoxGeometry(1, 1, 1);
  const wood = new THREE.MeshStandardMaterial({ roughness: 0.85 });
  const beamMesh = new THREE.InstancedMesh(box, wood, beams.length);
  const tint = new THREE.Color();
  beams.forEach((_, i) => beamMesh.setColorAt(i, tint.setHSL(0.075 + rnd() * 0.025, 0.52, 0.5 + rnd() * 0.16)));

  const trunkGeo = new THREE.CylinderGeometry(0.45, 0.83, 1, 8).translate(0, 0.5, 0);
  const bark = new THREE.MeshStandardMaterial({ color: "#7a5236", roughness: 1 });
  const trunkMesh = new THREE.InstancedMesh(trunkGeo, bark, trees);
  const cone = new THREE.ConeGeometry(1, 1, 9).translate(0, 0.5, 0);
  const needles = new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true });
  const crownMesh = new THREE.InstancedMesh(cone, needles, trees * 3);
  for (let i = 0; i < trees * 3; i++) crownMesh.setColorAt(i, tint.setHSL(0.39 + rnd() * 0.05, 0.4, 0.17 + rnd() * 0.12));

  // The walls turn to frosted glass, then vanish from the bottom up behind this plane.
  const cut = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const brick = new THREE.MeshStandardMaterial({ color: "#8e4a3a", roughness: 0.95, transparent: true, clippingPlanes: [cut], clipShadows: true });
  const walls = new THREE.Mesh(shell, brick);
  const glass = new THREE.MeshStandardMaterial({ color: "#26333a", roughness: 0.3, transparent: true, clippingPlanes: [cut] });
  const panes = new THREE.InstancedMesh(box, glass, windows.length);
  windows.forEach((w, i) => panes.setMatrixAt(i, w));
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(walls.geometry), new THREE.LineBasicMaterial({ color: "#5d3429", transparent: true }));
  for (const mesh of [beamMesh, trunkMesh, crownMesh, walls]) mesh.castShadow = mesh.receiveShadow = true;
  for (const mesh of [beamMesh, trunkMesh, crownMesh]) mesh.frustumCulled = false; // instances move after the first frame
  const m4 = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
  group.add(walls, panes, edges, beamMesh, trunkMesh, crownMesh);

  const upright = new THREE.Quaternion(), flat = new THREE.Quaternion();
  const turnX = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2);
  const turnZ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
  const end = new THREE.Vector3(), endSize = new THREE.Vector3(), from = new THREE.Vector3();

  function show(t: number) {
    const frost = phase(t, 0.3, 1.1), gone = phase(t, 1, 2.5), ghost = 0.13 * (1 - phase(t, 5.6, 6.4));
    const solid = t < 2.5; // after that the walls are only a faint shell, so the beams still read as a building
    cut.constant = solid ? -gone * (top + 4) : 1;
    brick.opacity = solid ? 1 - 0.55 * frost : ghost * phase(t, 2.5, 3.1);
    glass.opacity = 1 - 0.7 * frost;
    walls.castShadow = frost < 0.5; brick.depthWrite = frost < 0.02; panes.visible = solid;
    edges.material.opacity = 1 - phase(t, 5.6, 6.4); walls.visible = edges.visible = t < 6.4;

    beams.forEach((beam, i) => {
      const start = 0.7 + (beam.floor / (levels + 1)) * 1.5;
      const grow = phase(t, start, start + 0.55);
      const wave = beam.tree / trees, up = 3.1 + (beam.floor / (levels + 1)) * 0.3 + wave; // lowest floors first
      const lift = phase(t, up, up + 1.5);
      const spot = spots[beam.tree]!, piece = (LOG * tall[beam.tree]!) / perTree;
      end.set(spot.x, (beam.slot + 0.5) * piece, spot.z);
      from.copy(beam.at); from.y += Math.sin(lift * Math.PI) * 14;
      const alongX = beam.size.x >= beam.size.z;
      flat.identity(); upright.copy(alongX ? turnX : turnZ);
      q.slerpQuaternions(flat, upright, lift);
      endSize.copy(beam.size); if (alongX) endSize.set(piece, 1, 1); else endSize.set(1, 1, piece);
      const left = 1 - phase(t, 4.75 + wave, 5.2 + wave);
      s.copy(beam.size).lerp(endSize, lift).multiplyScalar(Math.max(1e-4, grow * (0.2 + 0.8 * left)));
      if (left <= 0) s.setScalar(1e-4);
      beamMesh.setMatrixAt(i, m4.compose(p.lerpVectors(from, end, lift), q, s));
    });
    beamMesh.instanceMatrix.needsUpdate = true; beamMesh.visible = t < 6.25;

    q.identity();
    spots.forEach((spot, i) => {
      const late = i / trees, h = LOG * tall[i]! * 1.5;
      const trunk = phase(t, 4.2 + late, 5 + late), crown = phase(t, 4.6 + late, 5.9 + late);
      trunkMesh.setMatrixAt(i, m4.compose(spot, q, s.set(trunk || 1e-4, Math.max(1e-4, h * trunk), trunk || 1e-4)));
      for (let c = 0; c < 3; c++) {
        const wide = (5.6 - c * 1.35) * tall[i]! * crown, y = h * (0.42 + c * 0.19);
        crownMesh.setMatrixAt(i * 3 + c, m4.compose(p.set(spot.x, y, spot.z), q, s.set(wide || 1e-4, Math.max(1e-4, h * 0.3 * crown), wide || 1e-4)));
      }
    });
    trunkMesh.instanceMatrix.needsUpdate = crownMesh.instanceMatrix.needsUpdate = true;
    trunkMesh.visible = t > 4.2; crownMesh.visible = t > 4.6;
  }
  show(0);

  return {
    group, radius: Math.hypot(Math.max(width, gw), Math.max(depth, gd), LOG * 1.8) / 2, side: Math.max(width, gw) / 2, show,
    standing: (t) => spots.filter((_, i) => t >= 5 + i / trees).length,
    dispose() {
      for (const g of [box, trunkGeo, cone, walls.geometry, edges.geometry]) g.dispose();
      for (const m of [wood, bark, needles, brick, glass, edges.material]) m.dispose();
      for (const i of [beamMesh, trunkMesh, crownMesh, panes]) i.dispose();
    },
  };
}
