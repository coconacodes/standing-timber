export type Frame = {
  floors: number; width: number; depth: number; girders: number;
  joistsPerRow: number; floorJoists: number; roofJoists: number; beams: number; cubicFeet: number;
};

const SPACING = 16 / 12; // feet between joists
const section = (wide: number, deep: number) => (wide * deep) / 144; // inches to square feet

// Feet throughout. Depth comes from the counted floor area, so the drawing matches the estimate.
export function layOut(area: number, front: number, floors: number): Frame {
  const n = Math.max(1, Math.round(floors));
  const width = Math.min(120, Math.max(12, front || 20));
  const depth = Math.min(220, Math.max(12, area / (n * width)));
  const girders = Math.max(1, Math.round(width / 13.5) - 1); // one line for an ordinary lot
  const joistsPerRow = Math.floor(depth / SPACING) + 1;
  const floorJoists = joistsPerRow * (girders + 1) * n;
  const roofJoists = joistsPerRow;
  const cubicFeet =
    joistsPerRow * n * width * section(3, 10)
    + n * girders * depth * section(8, 12)
    + width * depth * n * (0.75 / 12)
    + roofJoists * width * section(3, 8)
    + width * depth * (0.75 / 12);
  return { floors: n, width, depth, girders, joistsPerRow, floorJoists, roofJoists,
    beams: floorJoists + roofJoists + girders * n, cubicFeet };
}
