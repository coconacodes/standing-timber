import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { raise, STOREY, type Beam, type Stage } from "../scene/building";
import type { Plan, Ring, Row } from "./shape";

const FEET = 1 / 0.3048;
const MOST_BEAMS = 6000, MOST_TREES = 400; // more than this only slows the drawing down

export const drawnTrees = (trees: number) => Math.min(MOST_TREES, trees);

export type Frame = { id: string; plan: Plan; rows: Row[]; levels: number; storeys: number; trees: number; wide: number; deep: number; near: Ring[][] }; // near: the neighbours, placed around the plan
export const size = (f: Frame) => ({ width: f.plan.width * FEET, depth: f.plan.depth * FEET, height: Math.max(f.levels, f.storeys) * STOREY, bare: f.near.length > 0 });

// The building's real outline, with every joist where the survey puts it.
export function frameStage(f: Frame): Stage {
  const { width, depth, height } = size(f);
  const storeys = Math.max(f.levels, f.storeys), beams: Beam[] = [];
  const step = Math.max(1, Math.ceil((f.rows.length * f.levels) / MOST_BEAMS));
  for (let n = 0; n < f.levels; n++) {
    const y = (storeys - f.levels + n + 1) * STOREY - 0.7; // the wooden levels are the upper ones, and the last is the roof
    f.rows.forEach((r, i) => {
      if (i % step) return;
      const long = (r.to - r.from) * FEET;
      beams.push({
        at: new THREE.Vector3(((r.from + r.to) / 2) * FEET, y, -r.at * FEET),
        size: new THREE.Vector3(Math.max(0.3, long - 0.3), (f.deep / 1000) * FEET, Math.max(0.2, (f.wide / 1000) * FEET)),
        floor: n, tree: 0, slot: 0,
      });
    });
  }

  // North on the map is away from the viewer, so the plan's y becomes -z.
  const solid = (rings: Ring[], tall: number) => {
    const flat = (r: Ring) => r.map(([x, y]) => new THREE.Vector2(x * FEET, y * FEET));
    const shape = new THREE.Shape(flat(rings[0]!));
    shape.holes = rings.slice(1).map((r) => new THREE.Path(flat(r)));
    return new THREE.ExtrudeGeometry(shape, { depth: tall, bevelEnabled: false }).rotateX(-Math.PI / 2);
  };
  const shell = solid(f.plan.rings, height + 2);

  const panes: THREE.Matrix4[] = [], up = new THREE.Vector3(0, 1, 0);
  for (const r of f.plan.rings) r.forEach(([ax, ay], i) => {
    const [bx, by] = r[(i + 1) % r.length]!, dx = (bx - ax) * FEET, dz = (ay - by) * FEET, long = Math.hypot(dx, dz);
    const bays = Math.floor(long / 9);
    if (!bays || panes.length > 4000) return;
    const turn = new THREE.Quaternion().setFromAxisAngle(up, -Math.atan2(dz, dx));
    for (let n = 0; n < storeys; n++) for (let k = 0; k < bays; k++)
      panes.push(new THREE.Matrix4().compose(
        new THREE.Vector3(ax * FEET + (dx * (k + 0.5)) / bays, n * STOREY + 6, -ay * FEET + (dz * (k + 0.5)) / bays),
        turn, new THREE.Vector3((long / bays) * 0.42, 5.4, 0.3)));
  });

  const stage = raise({ id: f.id, trees: drawnTrees(f.trees), levels: f.levels, top: height, width, depth, beams, shell, panes });
  if (f.near.length) {
    // The real neighbours, as low blocks: their heights are often unknown, and tall ones would hide the building.
    const blocks = mergeGeometries(f.near.map((r) => solid(r, 1.8))), lines = new THREE.EdgesGeometry(blocks, 30);
    const paper = new THREE.MeshStandardMaterial({ color: "#DDE5E3", roughness: 1 }), ink = new THREE.LineBasicMaterial({ color: "#A3B1AB" });
    const mesh = new THREE.Mesh(blocks, paper);
    mesh.castShadow = mesh.receiveShadow = true;
    stage.group.add(mesh, new THREE.LineSegments(lines, ink));
    const { dispose } = stage;
    stage.dispose = () => { dispose(); for (const x of [blocks, lines, paper, ink]) x.dispose(); };
  }
  return { ...stage, radius: Math.max(stage.radius, Math.hypot(width, depth, height) / 2) * 1.2 }; // room for a tall or a long one
}
