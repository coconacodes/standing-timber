import type { Filing } from "../data/filings";
import { lot, type Property } from "../data/property";
import factors from "./factors.json";

export type Building = {
  id: string; address: string; borough: string; filed: string; open: boolean;
  lat: number | null; lon: number | null;
  buildingClass: string; year: number; floors: number; area: number; front: number; depth: number;
  factor: number; cubicFeet: number; boardFeet: number;
  trees: number; treesLow: number; treesHigh: number; oneFamily: boolean;
};

export function woodFactor(buildingClass: string, year: number): number {
  const hit = factors.find((f) =>
    f.class.includes(buildingClass[0] ?? "?") && year >= f.from && year <= f.to);
  return hit?.factor ?? 0;
}

// On buildings that crews took apart by hand, they saved 0.7 to 2.1 times our number.
const LOW = 0.7, HIGH = 2.1, TREE = 350; // board feet in one old tree

export function estimate(area: number, factor: number) {
  const cubicFeet = area * factor;
  const boardFeet = cubicFeet * 12;
  return {
    cubicFeet, boardFeet,
    trees: Math.round(boardFeet / TREE),
    treesLow: Math.round((boardFeet * LOW) / TREE),
    treesHigh: Math.round((boardFeet * HIGH) / TREE),
  };
}

const num = (v?: string) => Number(v ?? 0) || 0;
const title = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase()
  .replace(/(^|[\s-])([a-z])/g, (_, a, b) => a + b.toUpperCase());

// The five old-wood rules. Returns null when any rule fails.
export function toBuilding(f: Filing, p: Property | undefined): Building | null {
  if (!p) return null;
  const buildingClass = p.bldgclass ?? "";
  const year = num(p.yearbuilt);
  const factor = woodFactor(buildingClass, year); // rules 1 and 2
  if (!factor) return null;
  const floors = num(f.existing_stories) || num(p.numfloors);
  if (floors > 6) return null; // rule 3
  const a = num(f.total_construction_floor_area), b = num(p.bldgarea);
  const area = a > 200 && b > 200 ? Math.min(a, b) : Math.max(a, b);
  if (area < 600) return null; // rule 4; rule 5 is in the query
  return {
    id: f.job_filing_number,
    address: title(`${f.house_no ?? ""} ${f.street_name ?? ""}`),
    borough: f.borough ?? "", filed: f.filing_date.slice(0, 10),
    open: !f.first_permit_date && !f.signoff_date,
    lat: f.latitude ? Number(f.latitude) : null, lon: f.longitude ? Number(f.longitude) : null,
    buildingClass, year, floors, area, front: num(p.bldgfront), depth: num(p.bldgdepth),
    factor, ...estimate(area, factor), oneFamily: buildingClass.startsWith("A"),
  };
}

export function oldWood(filings: Filing[], properties: Property[]): Building[] {
  const byLot = new Map(properties.map((p) => [lot(p.bbl), p]));
  return filings.map((f) => toBuilding(f, byLot.get(lot(f.bbl)))).filter((b) => b !== null);
}
