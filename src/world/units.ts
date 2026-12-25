// The page works in metres. People read and type in what they use at home.
export type Units = "metric" | "imperial";
const FOOT = 0.3048, INCH = 25.4, BOARD = 0.00235973722;

export const usual = (country: string): Units => (["US", "LR", "MM"].includes(country) ? "imperial" : "metric");
const tidy = (n: number, places: number) => n.toLocaleString("en-US", { maximumFractionDigits: places });
export const rough = (n: number) => (n >= 1000 ? Math.round(n / 100) * 100 : n >= 100 ? Math.round(n / 10) * 10 : n >= 10 ? Math.round(n) : Math.round(n * 10) / 10);

export const long = (m: number, u: Units) => (u === "metric" ? `${tidy(m, 1)} m` : `${tidy(m / FOOT, 1)} ft`);
export const small = (mm: number, u: Units) => (u === "metric" ? `${tidy(mm, 0)} mm` : `${tidy(mm / INCH, 1)} in`);
export const floor = (m2: number, u: Units) => (u === "metric" ? `${tidy(rough(m2), 0)} m²` : `${tidy(rough(m2 / FOOT ** 2), 0)} sq ft`);
const between = (a: number, b: number, unit: string) => {
  const low = tidy(rough(a), 1), high = tidy(rough(b), 1);
  if (!rough(a) && rough(b)) return `up to ${high} ${unit}`;
  return low === high ? `${low} ${unit}` : `${low} to ${high} ${unit}`;
};
export const wood = (low: number, high: number, u: Units) =>
  u === "metric" ? between(low, high, "cubic metres") : between(low / BOARD, high / BOARD, "board feet");
export const run = (low: number, high: number, u: Units) =>
  u === "metric" ? between(low, high, "metres") : between(low / FOOT, high / FOOT, "feet");

// For the boxes people type in: big things in m or ft, small things in mm or in.
export const unit = (big: boolean, u: Units) => (u === "metric" ? (big ? "m" : "mm") : big ? "ft" : "in");
const scale = (big: boolean, u: Units) => (u === "metric" ? 1 : big ? FOOT : INCH);
export const show = (value: number | null, big: boolean, u: Units) =>
  value === null ? "" : String(Number((value / scale(big, u)).toFixed(u === "metric" && !big ? 0 : 2)));
export function read(text: string, big: boolean, u: Units): number | null {
  const n = Number(text.trim().replace(",", "."));
  return text.trim() && Number.isFinite(n) ? n * scale(big, u) : null;
}
