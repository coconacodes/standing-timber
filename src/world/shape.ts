// Turns a building's outline on the map into rows of joists. Metres throughout.
export type Point = [number, number];
export type Ring = Point[]; // closed by the reader: the last point is not a copy of the first

export const WALL = 0.3; // metres of wall left out at each end of a row

const LAT = 111_320; // metres in one degree of latitude

// Longitude and latitude to metres from a middle point. Good to a few centimetres over one building.
export function toMetres(rings: Ring[], middle: Point): Ring[] {
  const k = Math.cos((middle[1] * Math.PI) / 180);
  return rings.map((r) => open(r).map(([lon, lat]) => [(lon - middle[0]) * LAT * k, (lat - middle[1]) * LAT]));
}
const open = (r: Ring): Ring => {
  const a = r[0], b = r.at(-1);
  return a && b && r.length > 1 && a[0] === b[0] && a[1] === b[1] ? r.slice(0, -1) : r;
};

const signed = (r: Ring) => r.reduce((sum, [x, y], i) => {
  const [u, v] = r[(i + 1) % r.length]!;
  return sum + x * v - u * y;
}, 0) / 2;
// The first ring is the outside. The rest are courtyards.
export const area = (rings: Ring[]) => rings.reduce((sum, r, i) => sum + (i ? -1 : 1) * Math.abs(signed(r)), 0);

export function inside([x, y]: Point, rings: Ring[]): boolean {
  let hit = false;
  for (const r of rings) r.forEach(([ax, ay], i) => {
    const [bx, by] = r[(i + 1) % r.length]!;
    if ((ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) hit = !hit;
  });
  return hit;
}

export function away([x, y]: Point, rings: Ring[]): number { // 0 when the point is inside
  if (inside([x, y], rings)) return 0;
  let best = Infinity;
  for (const r of rings) r.forEach(([ax, ay], i) => {
    const [bx, by] = r[(i + 1) % r.length]!, dx = bx - ax, dy = by - ay;
    const k = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(x - ax - k * dx, y - ay - k * dy));
  });
  return best;
}

// Centred on 0,0. turn and mid say how the outline was moved, so the neighbours can be moved the same way.
export type Plan = { rings: Ring[]; width: number; depth: number; turn: number; mid: Point };
export const follow = (p: Plan, r: Ring): Ring => {
  const c = Math.cos(p.turn), s = Math.sin(p.turn);
  return r.map(([x, y]) => [x * c + y * s - p.mid[0], y * c - x * s - p.mid[1]]);
};

// Turns the outline so its smallest box is square to the axes and its short side runs along x.
// Joists normally cross a building the short way, so x is the way the joists run.
export function square(rings: Ring[]): Plan {
  const outer = rings[0]!;
  const box = (angle: number) => {
    const c = Math.cos(angle), s = Math.sin(angle);
    const turned = rings.map((r) => r.map(([x, y]): Point => [x * c + y * s, y * c - x * s]));
    const xs = turned[0]!.map((p) => p[0]), ys = turned[0]!.map((p) => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    return { turned, x0, y0, w: x1 - x0, d: y1 - y0 };
  };
  const angles = outer.map(([x, y], i) => {
    const [u, v] = outer[(i + 1) % outer.length]!;
    return Math.atan2(v - y, u - x);
  });
  // The smallest box always lies along one of the walls. A hair of slack keeps the choice steady.
  let best = box(angles[0]!), angle = angles[0]!;
  for (const a of angles) {
    const b = box(a);
    if (b.w * b.d < best.w * best.d * 0.9999) { best = b; angle = a; }
  }
  if (best.w > best.d) best = box(angle += Math.PI / 2);
  const cx = best.x0 + best.w / 2, cy = best.y0 + best.d / 2;
  return { rings: best.turned.map((r) => r.map(([x, y]): Point => [x - cx, y - cy])), width: best.w, depth: best.d, turn: angle, mid: [cx, cy] };
}

export type Row = { from: number; to: number; at: number }; // one joist: x from, x to, and its y

// Lays joists across the real outline, every `spacing` metres, and cuts each row into lengths of `span` or less.
export function rows(plan: Plan, spacing: number, span: number): Row[] {
  const out: Row[] = [];
  const n = Math.floor((plan.depth - 2 * WALL) / spacing + 1e-9);
  const first = -(n * spacing) / 2;
  for (let i = 0; i <= n && n >= 0; i++) {
    const y = first + i * spacing + 1e-6; // a hair off the corners
    const cuts: number[] = [];
    for (const r of plan.rings) r.forEach(([ax, ay], j) => {
      const [bx, by] = r[(j + 1) % r.length]!;
      if ((ay > y) !== (by > y)) cuts.push(((bx - ax) * (y - ay)) / (by - ay) + ax);
    });
    cuts.sort((a, b) => a - b);
    for (let j = 0; j + 1 < cuts.length; j += 2) {
      const from = cuts[j]! + WALL, long = cuts[j + 1]! - WALL - from;
      if (long < 0.5) continue;
      const parts = Math.ceil(long / span - 1e-9);
      for (let k = 0; k < parts; k++) out.push({ from: from + (long * k) / parts, to: from + (long * (k + 1)) / parts, at: y });
    }
  }
  return out;
}

// Drops corners that lie within `slack` metres of a straight wall, so a survey fits in a short link.
export function simplify(r: Ring, slack = 0.25): Ring {
  const out = [...r];
  for (let i = 0; i < out.length && out.length > 4;) {
    const [ax, ay] = out[(i - 1 + out.length) % out.length]!, [x, y] = out[i]!, [bx, by] = out[(i + 1) % out.length]!;
    const wall = Math.hypot(bx - ax, by - ay);
    const off = wall ? Math.abs((bx - ax) * (ay - y) - (ax - x) * (by - ay)) / wall : 0;
    if (off < slack) out.splice(i, 1); else i++;
  }
  return out;
}

// Settles an outline to 10 cm and to what a link can hold, so whoever opens the link counts the same joists.
export function settle(rings: Ring[]): Ring[] {
  const [outer, ...yards] = rings;
  if (!outer) return [];
  const kept = [outer, ...yards.sort((a, b) => area([b]) - area([a])).slice(0, 11)];
  for (let slack = 0.25; ; slack *= 1.6) {
    const out = kept.map((r) => simplify(r, slack).map(([x, y]): Point => [Math.round(x * 10) / 10, Math.round(y * 10) / 10]));
    if (slack > 20 || out.reduce((n, r) => n + r.length, 0) <= 300) return out;
  }
}
