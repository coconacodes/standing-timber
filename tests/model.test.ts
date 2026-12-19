import { describe, expect, it } from "vitest";
import city from "./fixtures/city.json";
import { filingsUrl, onePerBuilding, type Filing } from "../src/data/filings";
import { propertyUrls, type Property } from "../src/data/property";
import { oldWood } from "../src/model/wood";
import { layOut } from "../src/model/beams";

const filings = onePerBuilding(city.filings as Filing[]);
const found = oldWood(filings, city.property as Property[]);

describe("from city rows to old-wood buildings", () => {
  it("keeps the newest filing of a building", () => {
    expect(city.filings).toHaveLength(11);
    expect(filings).toHaveLength(10);
    expect(filings.some((f) => f.job_filing_number === "Q01472366-I1")).toBe(false);
  });
  it("keeps five and drops the rest", () => {
    expect(found.map((b) => [b.address, b.trees, b.treesLow, b.treesHigh])).toEqual([
      ["1361 1 Avenue", 59, 41, 124],
      ["151 14 Street", 14, 10, 30],
      ["130 East 30 Street", 27, 19, 58],
      ["137 Beach 144 Street", 35, 25, 74],
      ["124 Broadway", 57, 40, 119],
    ]);
  });
  it("gets 1361 First Avenue right", () => {
    const b = found[0]!;
    expect(b).toMatchObject({ area: 8152, year: 1910, floors: 4, factor: 0.211, open: true, oneFamily: false });
    expect(b.cubicFeet).toBeCloseTo(1720.07, 2);
    expect(Math.round(b.boardFeet)).toBe(20641);
  });
  it("uses the smaller floor area when the records disagree", () => {
    expect(found[1]).toMatchObject({ area: 1350, oneFamily: true });
  });
});

describe("beams", () => {
  it("lands within 2% of the city report's worked example", () => {
    const v = layOut(19 * 45 * 3, 19, 3).cubicFeet;
    expect(v).toBeCloseTo(815, 0);
    expect(Math.abs(v / 826 - 1)).toBeLessThan(0.02);
  });
  it("draws 517 beams for 1361 First Avenue", () => {
    expect(layOut(8152, 27, 4)).toMatchObject({ joistsPerRow: 57, girders: 1, floorJoists: 456, roofJoists: 57, beams: 517 });
  });
});

describe("requests", () => {
  it("never asks for a name, an email or a description", () => {
    const u = new URL(filingsUrl("2026-11-20"));
    const cols = u.searchParams.get("$select")!.split(",");
    expect(cols).toHaveLength(13);
    expect(cols.join()).not.toMatch(/owner|applicant|representative|first_name|email|phone|description/i);
  });
  it("asks for 150 lots at a time", () => {
    expect(propertyUrls(Array.from({ length: 301 }, (_, i) => String(1000000000 + i)))).toHaveLength(3);
  });
});
