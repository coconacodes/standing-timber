import { rows, type Plan, type Row } from "./shape";

// What a person can measure on one beam with a tape. Millimetres. null means nobody has measured it.
export type Tape = { wide: number | null; deep: number | null; apart: number | null };
export type Survey = Tape & { wood: boolean | null; photo: false | "ai" | "hand"; levels: number; span: number }; // wood: are the floors wood, null when nobody knows; span: longest clear joist, in metres;
// photo: the gap came from a photo, found by a model or marked by hand, and was not measured

// Before anyone measures, the page only assumes a joist lies somewhere between these two.
// They are our own limits, not a survey: small joists set far apart, and big joists set close together.
export const LEAST = { wide: 45, deep: 150, apart: 600 }, MOST = { wide: 75, deep: 250, apart: 400 };
export const SPAN = 5; // metres, until someone measures it
export const LOST = 0.2; // up to a fifth of the joists are left out, for stairs, chimneys and earlier work
export const LOOSE = 0.18; // how far off a gap read from a photo can be. Tested, see README.
export const LIMITS = {
  wide: [20, 400], deep: [50, 600], apart: [150, 3000], levels: [1, 12], span: [1, 15],
} as const;

const TREE = 350 * 0.0023597; // cubic metres: the same 350 board feet a tree as the New York page
const TRIM = 0.15; // metres cut off each end of a salvaged joist

export type Length = { metres: number; count: number };
export type Result = {
  rows: Row[]; // one level, for the drawing
  joists: { low: number; high: number };
  cubic: { low: number; high: number }; // cubic metres
  trees: { low: number; high: number; drawn: number };
  running: { low: number; high: number }; // metres of joist, end to end
  lengths: Length[]; // longest first, at the high end
  measured: number; // how many of the three are measured
};

export function work(plan: Plan, s: Survey): Result {
  const measured = [s.wide, s.deep, s.apart].filter((v) => v !== null).length;
  if (s.wood === false) {
    const none = { low: 0, high: 0 };
    return { rows: [], cubic: none, joists: none, running: none, trees: { ...none, drawn: 0 }, lengths: [], measured };
  }
  const side = (limit: typeof LEAST) => {
    const apart = ((s.apart ?? limit.apart) * (s.photo && s.apart ? (limit === LEAST ? 1 + LOOSE : 1 - LOOSE) : 1)) / 1000, one = rows(plan, apart, s.span);
    const metres = one.reduce((sum, r) => sum + r.to - r.from, 0) * s.levels;
    return { one, metres, count: one.length * s.levels, cubic: (metres * (s.wide ?? limit.wide) * (s.deep ?? limit.deep)) / 1e6 };
  };
  const least = side(LEAST), most = side(MOST), keep = s.wood || measured ? 1 - LOST : 0; // nobody has seen wood yet, so there may be none
  const counts = new Map<number, number>();
  for (const r of most.one) {
    const long = Math.round((r.to - r.from) * 10) / 10;
    counts.set(long, (counts.get(long) ?? 0) + s.levels);
  }
  const cubic = { low: least.cubic * keep, high: most.cubic };
  return {
    rows: most.one, cubic,
    joists: { low: Math.floor(least.count * keep), high: most.count },
    running: { low: least.metres * keep, high: most.metres },
    trees: {
      low: Math.max(cubic.low > 0 ? 1 : 0, Math.round(cubic.low / TREE)), high: Math.max(cubic.high > 0 ? 1 : 0, Math.round(cubic.high / TREE)),
      drawn: Math.max(1, Math.round((cubic.low + cubic.high) / 2 / TREE)),
    },
    lengths: [...counts].map(([metres, count]) => ({ metres, count })).sort((a, b) => b.metres - a.metres),
    measured,
  };
}

// How many pieces of one length come out of the joists, once both ends are trimmed off.
export function pieces(r: Result, need: number): { low: number; high: number } {
  if (!(need > 0)) return { low: 0, high: 0 };
  const high = r.lengths.reduce((sum, l) => sum + l.count * Math.max(0, Math.floor((l.metres - 2 * TRIM) / need + 1e-9)), 0);
  const share = r.joists.high ? r.joists.low / r.joists.high : 0;
  return { low: Math.floor(high * share), high };
}
