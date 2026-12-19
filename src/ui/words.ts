import type { Building } from "../model/wood";

export const number = (n: number) => Math.round(n).toLocaleString("en-US");
export const aboutFeet = (feet: number) => number(Math.round(feet / 100) * 100);
export const aboutBeams = (n: number) => number(n < 100 ? Math.round(n / 10) * 10 : Math.round(n / 100) * 100);

const KINDS: Record<string, string> = {
  A: "one-family house", B: "two-family house", C: "walk-up apartment building",
  S: "walk-up with shops", E: "warehouse", O: "office building",
};
export const kind = (b: Building) => KINDS[b.buildingClass[0] ?? ""] ?? "building";
export const floors = (b: Building) => `${b.floors} ${b.floors === 1 ? "floor" : "floors"}`;

const parts = (date: string) => {
  const d = new Date(date + "T00:00:00Z");
  return { day: d.getUTCDate(), month: d.toLocaleString("en-GB", { month: "long", timeZone: "UTC" }), year: d.getUTCFullYear() };
};
export const fullDate = (date: string) => { const p = parts(date); return `${p.day} ${p.month} ${p.year}`; };
// The year is left out when it is this year.
export const shortDate = (date: string, now: string) =>
  date.slice(0, 4) === now.slice(0, 4) ? fullDate(date).replace(/ \d{4}$/, "") : fullDate(date);
export function dateRange(from: string, to: string): string {
  const a = parts(from), b = parts(to);
  if (a.year !== b.year) return `${fullDate(from)} to ${fullDate(to)}`;
  return a.month === b.month ? `${a.day} to ${b.day} ${b.month}` : `${a.day} ${a.month} to ${b.day} ${b.month}`;
}

export function distance(metres: number, near: boolean): string {
  if (near) return `${Math.max(10, Math.round(metres / 10) * 10)} metres`;
  return metres < 1950 ? `about ${number(Math.round(metres / 100) * 100)} metres` : `about ${(metres / 1000).toFixed(1)} kilometres`;
}
