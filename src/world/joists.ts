// Finds a row of joists in a depth picture: joists stand nearer to the camera than the boards above them.
export type Stripe = { from: number; to: number }; // pixels along the line across the joists, from the middle of the picture
export type Found = {
  angle: number; // direction across the joists, in radians
  shift: number; // how far along the joists the line was read, in pixels from the middle
  stripes: Stripe[]; // whole joists only
  width: number; gap: number; // medians, in pixels; the gap is from middle to middle
  even: number; // 0 to 1: how regular the row is
};

const median = (v: number[]) => {
  const s = [...v].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};

// A blur by running sums, across then down. Cheap at any size.
function blur(src: Float32Array, w: number, h: number, r: number): Float32Array {
  const pass = (a: Float32Array, n: number, lines: number, step: number, jump: number) => {
    const out = new Float32Array(a.length);
    for (let l = 0; l < lines; l++) {
      const at = (i: number) => l * jump + i * step;
      let sum = 0, count = 0;
      for (let i = 0; i < Math.min(r, n); i++) { sum += a[at(i)]!; count++; }
      for (let i = 0; i < n; i++) {
        if (i + r < n) { sum += a[at(i + r)]!; count++; }
        if (i - r - 1 >= 0) { sum -= a[at(i - r - 1)]!; count--; }
        out[at(i)] = sum / count;
      }
    }
    return out;
  };
  return pass(pass(src, w, h, 1, w), h, w, w, 1);
}

// The mean of a band of the picture, read along a line through its middle.
function profile(a: Float32Array, w: number, h: number, angle: number, half: number, from: number, to: number): Float32Array {
  const out = new Float32Array(2 * half + 1), c = Math.cos(angle), s = Math.sin(angle);
  for (let i = -half; i <= half; i++) {
    let sum = 0, n = 0;
    for (let j = from; j <= to; j += 2) {
      const x = Math.round(w / 2 + i * c - j * s), y = Math.round(h / 2 + i * s + j * c);
      if (x >= 0 && y >= 0 && x < w && y < h) { sum += a[y * w + x]!; n++; }
    }
    out[i + half] = n ? sum / n : 0;
  }
  return out;
}

// Each stripe is cut halfway between its own top and the valleys beside it, so a slope in the ceiling doesn't matter.
function stripesIn(p: Float32Array): Stripe[] {
  let top = -Infinity, low = Infinity;
  for (const v of p) { top = Math.max(top, v); low = Math.min(low, v); }
  const need = (top - low) * 0.22, turns: { at: number; up: boolean }[] = [];
  let hi = 0, lo = 0, rising: boolean | null = null;
  for (let i = 1; i < p.length; i++) {
    if (p[i]! > p[hi]!) hi = i;
    if (p[i]! < p[lo]!) lo = i;
    if (rising !== false && p[hi]! - p[i]! > need) { turns.push({ at: hi, up: true }); rising = false; lo = hi = i; }
    else if (rising !== true && p[i]! - p[lo]! > need) { turns.push({ at: lo, up: false }); rising = true; lo = hi = i; }
  }
  const cross = (valley: number, peak: number) => {
    const half = (p[valley]! + p[peak]!) / 2, step = Math.sign(peak - valley);
    for (let i = peak; i !== valley; i -= step)
      if (p[i]! >= half && p[i - step]! < half) return i - (step * (p[i]! - half)) / (p[i]! - p[i - step]!);
    return valley;
  };
  return turns.flatMap((t, k) => {
    const before = turns[k - 1], after = turns[k + 1];
    return t.up && before && after ? [{ from: cross(before.at, t.at), to: cross(after.at, t.at) }] : [];
  });
}

const alike = (a: Float32Array, b: Float32Array) => {
  const mean = (v: Float32Array) => v.reduce((t, x) => t + x, 0) / v.length, ma = mean(a), mb = mean(b);
  let ab = 0, aa = 0, bb = 0;
  for (let i = 0; i < a.length; i++) { const x = a[i]! - ma, y = b[i]! - mb; ab += x * y; aa += x * x; bb += y * y; }
  return ab / Math.sqrt(aa * bb || 1);
};

export function findJoists(depth: Float32Array, w: number, h: number): Found | null {
  const short = Math.min(w, h), wide = blur(depth, w, h, Math.round(short / 7)), fine = blur(depth, w, h, 1);
  const flat = fine.map((v, i) => v - wide[i]!), all = Math.sqrt(flat.reduce((a, v) => a + v * v, 0) / flat.length);
  const band = Math.round(short * 0.11);
  let best: Found | null = null, bestScore = all * 0.3;
  for (let deg = 0; deg < 180; deg += 3) for (const shift of [0, -0.24, 0.24].map((v) => Math.round(v * short))) {
    const angle = (deg * Math.PI) / 180, c = Math.abs(Math.cos(angle)), s = Math.abs(Math.sin(angle));
    const half = Math.floor(Math.min(w / 2 / Math.max(c, 1e-6), h / 2 / Math.max(s, 1e-6)) * 0.94 - (Math.abs(shift) * Math.min(c, s)) / Math.max(c, s));
    if (half < short * 0.25) continue;
    const a = profile(flat, w, h, angle, half, shift - band, shift - 1), b = profile(flat, w, h, angle, half, shift + 1, shift + band);
    const p = a.map((v, i) => (v + b[i]!) / 2), mean = p.reduce((t, v) => t + v, 0) / p.length;
    const same = alike(a, b), score = Math.sqrt(p.reduce((t, v) => t + (v - mean) ** 2, 0) / p.length) * same * (shift ? 0.9 : 1);
    if (score <= bestScore || same < 0.7) continue; // a joist runs on, so both halves of the band must agree
    const stripes = stripesIn(p).map((x) => ({ from: x.from - half, to: x.to - half }));
    if (stripes.length < 3) continue;
    const gaps = stripes.slice(1).map((x, i) => (x.from + x.to - stripes[i]!.from - stripes[i]!.to) / 2);
    const gap = median(gaps), width = median(stripes.map((x) => x.to - x.from));
    const even = Math.max(0, 1 - ((stripes.length < 5 ? Math.max(...gaps.map((g) => Math.abs(g - gap))) : median(gaps.map((g) => Math.abs(g - gap)))) / gap) * 2);
    const odd = stripes.filter((x) => { const r = (x.to - x.from) / width; return r < 0.5 || r > 1.8; }).length; // furniture comes in all sizes, joists don't
    if (even < 0.5 || width / gap > 0.75 || odd > stripes.length * 0.2) continue;
    bestScore = score;
    best = { angle, shift, stripes, width, gap, even };
  }
  return best;
}

// The gap at one spot along the line. With a tilted camera the near joists look further apart, so a straight
// trend is fitted through the gaps, and never followed past what was seen.
export function gapAt(f: Found, along: number): number {
  const mid = f.stripes.map((s) => (s.from + s.to) / 2), gaps = mid.slice(1).map((m, i) => ({ at: (m + mid[i]!) / 2, gap: m - mid[i]! }));
  if (gaps.length < 3) return f.gap;
  const x = gaps.reduce((t, g) => t + g.at, 0) / gaps.length, y = gaps.reduce((t, g) => t + g.gap, 0) / gaps.length;
  const lean = gaps.reduce((t, g) => t + (g.at - x) * (g.gap - y), 0) / (gaps.reduce((t, g) => t + (g.at - x) ** 2, 0) || 1);
  const spot = Math.min(mid.at(-1)!, Math.max(mid[0]!, along));
  return Math.min(Math.max(...gaps.map((g) => g.gap)), Math.max(Math.min(...gaps.map((g) => g.gap)), y + lean * (spot - x)));
}
