// Turns the model's map (how likely each pixel is to be the underside of a joist) into a row of joists.
// Joists are straight, parallel and evenly spaced, so in a photo they are lines that meet at one far point.
export type Point = [number, number];
export type Joist = { ends: [Point, Point]; wide: number; n: number }; // the middle line, its width in pixels, and its place in the row
export type Row = {
  joists: Joist[];
  // The place in the row of any pixel: (a·x + b·y + c) / (d·x + e·y + 1). It is 0, 1, 2 … along the joists' middle lines.
  place: [number, number, number, number, number];
};

type Piece = { n: number; x: number; y: number; xx: number; xy: number; yy: number; sure: number }; // sums over its pixels
type Line = Piece & { cx: number; cy: number; ux: number; uy: number; long: number; wide: number };

function line(p: Piece): Line {
  const cx = p.x / p.n, cy = p.y / p.n, xx = p.xx / p.n - cx * cx, xy = p.xy / p.n - cx * cy, yy = p.yy / p.n - cy * cy;
  const turn = 0.5 * Math.atan2(2 * xy, xx - yy), mean = (xx + yy) / 2, off = Math.hypot((xx - yy) / 2, xy);
  const long = Math.sqrt(12 * (mean + off)), wide = Math.sqrt(12 * Math.max(mean - off, 1 / 12)); // a bar's spread, turned back into its sides
  return { ...p, cx, cy, ux: Math.cos(turn), uy: Math.sin(turn), long, wide };
}
const join = (a: Piece, b: Piece): Piece => ({ n: a.n + b.n, x: a.x + b.x, y: a.y + b.y, xx: a.xx + b.xx, xy: a.xy + b.xy, yy: a.yy + b.yy, sure: a.sure + b.sure });

// Patches of the map that touch.
function pieces(map: Float32Array, on: Uint8Array, w: number, h: number): Piece[] {
  const seen = new Uint8Array(w * h), stack: number[] = [], out: Piece[] = [];
  for (let s = 0; s < w * h; s++) {
    if (seen[s] || !on[s]) continue;
    const p: Piece = { n: 0, x: 0, y: 0, xx: 0, xy: 0, yy: 0, sure: 0 };
    seen[s] = 1; stack.push(s);
    while (stack.length) {
      const i = stack.pop()!, x = i % w, y = (i - x) / w;
      p.n++; p.x += x; p.y += y; p.xx += x * x; p.xy += x * y; p.yy += y * y; p.sure += map[i]!;
      for (const [ok, j] of [[x > 0, i - 1], [x < w - 1, i + 1], [y > 0, i - w], [y < h - 1, i + w]] as [boolean, number][])
        if (ok && !seen[j] && on[j]) { seen[j] = 1; stack.push(j); }
    }
    out.push(p);
  }
  return out;
}

// Least squares for a few unknowns.
function solve(rows: number[][], right: number[], weights: number[]): number[] | null {
  const n = rows[0]!.length, a = Array.from({ length: n }, (_, i) => Array.from({ length: n + 1 }, (_, j) =>
    rows.reduce((t, r, k) => t + weights[k]! * r[i]! * (j < n ? r[j]! : right[k]!), 0) + (i === j ? 1e-9 : 0)));
  for (let i = 0; i < n; i++) {
    let top = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(a[r]![i]!) > Math.abs(a[top]![i]!)) top = r;
    [a[i], a[top]] = [a[top]!, a[i]!];
    if (Math.abs(a[i]![i]!) < 1e-12) return null;
    for (let r = 0; r < n; r++) if (r !== i) { const f = a[r]![i]! / a[i]![i]!; for (let c = i; c <= n; c++) a[r]![c]! -= f * a[i]![c]!; }
  }
  return a.map((r, i) => r[n]! / r[i]!);
}

const GENTLE = [0.01, 0.1, 1], SURE = 0.5;
const ENOUGH = 2.4; // chosen on 68 photos: every wrong find scored less
const placeOf = (p: Row["place"], x: number, y: number) => (p[0] * x + p[1] * y + p[2]) / (p[3] * x + p[4] * y + 1);

// The mean of the map around each pixel, by running sums.
function around(map: Float32Array, w: number, h: number, r: number): Float32Array {
  const sum = new Float64Array((w + 1) * (h + 1)), out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0, line = 0; x < w; x++) { line += map[y * w + x]!; sum[(y + 1) * (w + 1) + x + 1] = sum[y * (w + 1) + x + 1]! + line; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const a = Math.max(0, x - r), b = Math.min(w, x + r + 1), c = Math.max(0, y - r), d = Math.min(h, y + r + 1);
    out[y * w + x] = (sum[d * (w + 1) + b]! - sum[c * (w + 1) + b]! - sum[d * (w + 1) + a]! + sum[c * (w + 1) + a]!) / ((b - a) * (d - c));
  }
  return out;
}

// Clear joists stand out at one level. Thin ones, far away, blur into each other, so there each pixel is compared with what is around it.
export function findRow(map: Float32Array, w: number, h: number): Row | null {
  const near = around(map, w, h, Math.round(Math.min(w, h) / 20));
  const tries = [Uint8Array.from(map, (v) => (v >= 0.5 ? 1 : 0)), Uint8Array.from(map, (v, i) => (v >= 0.3 && v > near[i]! * 1.12 ? 1 : 0))].map((on) => rowIn(map, on, w, h));
  return tries.reduce((a, b) => (b && (!a || b.score > a.score * 1.1) ? b : a))?.row ?? null;
}

function rowIn(map: Float32Array, on: Uint8Array, w: number, h: number): { row: Row; score: number } | null {
  const short = Math.min(w, h);
  let lines = pieces(map, on, w, h).filter((p) => p.n >= short * 0.08).map(line).sort((a, b) => b.long - a.long);
  // A pipe or a wire in front cuts one joist into pieces. Pieces on one line belong together.
  for (let i = 0; i < lines.length; i++) for (let j = i + 1; j < lines.length; j++) {
    const a = lines[i]!, b = lines[j]!, dx = b.cx - a.cx, dy = b.cy - a.cy, apart = Math.hypot(dx, dy);
    const off = Math.abs(dx * a.uy - dy * a.ux), turn = Math.abs(a.ux * b.uy - a.uy * b.ux);
    if (apart < a.long / 2 || off > Math.max(1.5, 0.45 * Math.max(a.wide, b.wide)) + apart * 0.015 || (b.long > 2.5 * b.wide && turn > 0.12)) continue;
    const both = line(join(a, b));
    if (both.wide > 1.35 * Math.max(a.wide, b.wide) + 1) continue;
    lines[i] = both; lines.splice(j, 1); j = i;
  }
  lines = lines.filter((l) => l.long > short * 0.13 && l.long > 2.2 * l.wide && l.sure / l.n > SURE);
  if (lines.length < 3) return null;
  const weight = (l: Line) => Math.min(1, l.long / (short * 0.5)) * Math.min(1, l.sure / l.n / 0.8); // a long, clear line says more than a scrap

  // Where the lines cross one line drawn across the row, in order.
  const sum = line(lines.map((l) => ({ n: l.long, x: l.cx * l.long, y: l.cy * l.long, xx: 0, xy: 0, yy: 0, sure: 0 })).reduce(join));
  let c2 = 0, s2 = 0; // the mean direction, where a line and its reverse are the same
  for (const l of lines) { c2 += l.long * (l.ux * l.ux - l.uy * l.uy); s2 += l.long * 2 * l.ux * l.uy; }
  const lie = Math.atan2(s2, c2) / 2, ax = -Math.sin(lie), ay = Math.cos(lie);
  const cross = lines.flatMap((l) => { const d = ax * l.uy - ay * l.ux; return Math.abs(d) < 0.35 ? [] : [{ l, t: ((l.cx - sum.cx) * l.uy - (l.cy - sum.cy) * l.ux) / d }]; }).sort((a, b) => a.t - b.t);
  if (cross.length < 3) return null;

  // Try three neighbours as places 0, 1, 2 (or with one hidden joist between) and see how many others fall on whole places.
  let best: { score: number; got: { l: Line; n: number }[] } | null = null;
  for (let i = 0; i + 2 < cross.length; i++) for (let j = i + 1; j < Math.min(i + 3, cross.length - 1); j++) for (let k = j + 1; k < Math.min(j + 3, cross.length); k++)
    for (const [p, q] of [[1, 2], [1, 3], [2, 3]] as const) {
      const ts = [cross[i]!.t, cross[j]!.t, cross[k]!.t], ns = [0, p, q];
      const f = solve(ts.map((t, m) => [t / w, 1, -(ns[m]! * t) / w]), ns, [1, 1, 1]);
      if (!f) continue;
      const got = new Map<number, { l: Line; n: number; off: number }>();
      for (const { l, t } of cross) {
        const under = (f[2]! * t) / w + 1, at = ((f[0]! * t) / w + f[1]!) / under, n = Math.round(at), off = Math.abs(at - n);
        const had = got.get(n);
        if (under > 0.1 && off < 0.17 && (!had || weight(had.l) - had.off < weight(l) - off)) got.set(n, { l, n, off });
      }
      if (got.size < 3) continue;
      const list = [...got.values()].sort((a, b) => a.n - b.n), holes = list.at(-1)!.n - list[0]!.n + 1 - list.length;
      const score = list.reduce((t, g) => t + weight(g.l) * (1 - 3 * g.off), 0) - 0.5 * holes - 0.15 * Math.abs(f[2]!);
      if (!best || score > best.score) best = { score, got: list };
    }
  if (!best || best.got.reduce((t, g) => t + weight(g.l), 0) < cross.reduce((t, c) => t + weight(c.l), 0) * 0.55) return null;

  // One perspective for the whole row, fitted to both ends of every joist. Three joists hardly pin it down, so the tilt is
  // taken to be small unless the lines say otherwise, and of a few strengths the one that makes the joists most alike is kept.
  const all = best.got.map(({ l, n }) => ({ l, n, ends: [-1, 1].map((s) => [l.cx + (s * l.ux * l.long) / 2, l.cy + (s * l.uy * l.long) / 2]) as [Point, Point] }));
  const fits = GENTLE.flatMap((gentle) => {
    let use = all, place: Row["place"] | null = null;
    for (let round = 0; round < 3; round++) {
      const pts = use.flatMap((u) => u.ends.map((e) => ({ x: (e[0] - w / 2) / w, y: (e[1] - h / 2) / w, n: u.n }))), before: Row["place"] | null = place;
      const weights = pts.map((p) => (before ? 1 / Math.max(0.2, before[3] * p.x + before[4] * p.y + 1) ** 2 : 1));
      const f = solve([...pts.map((p) => [p.x, p.y, 1, -p.n * p.x, -p.n * p.y]), [0, 0, 0, 1, 0], [0, 0, 0, 0, 1]], [...pts.map((p) => p.n), 0, 0], [...weights, gentle, gentle]) as Row["place"] | null;
      if (!f) return [];
      place = f;
      use = use.filter((u) => u.ends.every(([x, y]) => { const X = (x - w / 2) / w, Y = (y - h / 2) / w; return f[3] * X + f[4] * Y + 1 > 0.05 && Math.abs(placeOf(f, X, Y) - u.n) < 0.22; }));
      if (use.length < 3) return [];
    }
    // Back to pixels: the middle of the picture moves to its corner.
    const [a, b, c, d, e] = place!, k = 1 - d / 2 - (e * h) / (2 * w);
    if (Math.abs(k) < 1e-3) return [];
    const row: Row = { place: [a / w / k, b / w / k, (c - a / 2 - (b * h) / (2 * w)) / k, d / w / k, e / w / k], joists: [] };
    // Joists in one row are alike: each takes about the same share of its own gap.
    const share = use.map((u) => u.l.wide / gapAt(row, u.l.cx, u.l.cy)), mid = [...share].sort((p, q) => p - q)[share.length >> 1]!;
    const kept = use.filter((_, i) => share[i]! > mid * 0.42 && share[i]! < mid * 2.4);
    row.joists = kept.map((u) => ({ ends: u.ends, wide: u.l.wide, n: u.n }));
    const uneven = Math.sqrt(share.reduce((t, v) => t + Math.log(v / mid) ** 2, 0) / share.length), places = kept.map((u) => u.n).sort((p, q) => p - q);
    // The more joists, and the longer, clearer and more alike they are, the surer the row.
    const strong = kept.reduce((t, u) => t + weight(u.l), 0) / kept.length;
    if (kept.length < 3 || mid > 0.8 || !places.some((n, i) => places[i + 1] === n + 1)) return [];
    const score = kept.length * strong * (1 - Math.min(0.6, uneven));
    return score < ENOUGH ? [] : [{ row, score }];
  });
  return fits.length ? fits.reduce((a, b) => (b.score > a.score * 1.05 ? b : a)) : null;
}

// The gap from middle to middle, in pixels, at one spot of the photo.
export function gapAt({ place: [a, b, c, d, e] }: Row, x: number, y: number): number {
  const under = d * x + e * y + 1, n = (a * x + b * y + c) / under;
  return Math.abs(under) / Math.hypot(a - n * d, b - n * e);
}
