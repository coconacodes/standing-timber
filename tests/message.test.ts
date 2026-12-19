import { describe, expect, it } from "vitest";
import city from "./fixtures/city.json";
import type { Filing } from "../src/data/filings";
import type { Property } from "../src/data/property";
import { oldWood } from "../src/model/wood";
import { metres, onThisPage } from "../src/ui/finder";
import { draft, mailLink } from "../src/ui/message";
import { caption, counted } from "../src/ui/player";
import { clock } from "../src/ui/sheet";
import { aboutBeams, dateRange, distance } from "../src/ui/words";

const all = oldWood(city.filings as Filing[], city.property as Property[]);
const b = all.find((x) => x.address === "1361 1 Avenue")!;
const today = "2026-12-20";

describe("the drafted message", () => {
  const text = draft(b, today);
  it("holds the address, the estimate, the range and the word likely", () => {
    expect(text).toContain("Subject: Old timber at 1361 1 Avenue, filed for demolition on 16 December 2026");
    expect(text).toContain("a 4-floor walk-up apartment building built in 1910");
    expect(text).toContain("about 20,600 board feet of old timber, or 59 trees");
    expect(text).toContain("likely save 41 to 124 trees' worth");
    expect(text).toContain("The filing number is M01483495-I1.");
  });
  it("mentions the permit only while there is none", () => {
    expect(text).toContain("had not issued the permit when I checked on 20 December 2026");
    expect(draft({ ...b, open: false }, today)).not.toMatch(/permit/);
  });
  it("opens in mail with no recipient", () => {
    const link = mailLink(text);
    expect(link).toMatch(/^mailto:\?subject=Old%20timber/);
    expect(decodeURIComponent(link.split("&body=")[1]!)).toMatch(/^Hello,\r\n\r\nA full demolition/);
  });
});

describe("the clock", () => {
  const say = (filed: string, more = {}) => clock({ ...b, filed, ...more }, { today, checkedOn: today, permit: "2026-11-03" });
  it("counts the days and turns at 202", () => {
    expect(say("2026-12-16")).toBe("Filed 4 days ago. Half of all buildings wait more than 202 days for a permit.");
    expect(say("2026-12-20")).toMatch(/^Filed today\./);
    expect(say("2026-06-01")).toMatch(/^Filed 202 days ago\. Half/);
    expect(say("2026-05-31")).toBe("Filed 203 days ago. More than half of all buildings have their permit by now, so call soon.");
  });
  it("gives the permit date when there is one", () => {
    expect(say("2026-06-01", { open: false })).toBe("The city issued a demolition permit on 3 November. This building may come down soon.");
  });
});

describe("the words over the drawing", () => {
  it("rounds beams and lands on the estimate", () => {
    expect(aboutBeams(517)).toBe("500");
    expect(aboutBeams(87)).toBe("90");
    expect(caption(b, 517, 2.8)[0]).toBe("about 500 beams");
    expect(caption(b, 517, 7)).toEqual(["about 59 trees", "a crew might save 41 to 124 trees' worth"]);
    expect(counted(59, 5.5)).toBeGreaterThanOrEqual(25);
    expect(counted(59, 5.5)).toBeLessThanOrEqual(30);
    expect(counted(59, 6.23)).toBe(59);
  });
});

describe("dates and distances", () => {
  it("writes them the way the page says them", () => {
    expect(dateRange("2026-12-11", "2026-12-17")).toBe("11 to 17 December");
    expect(dateRange("2026-11-28", "2026-12-04")).toBe("28 November to 4 December");
    expect(dateRange("2026-12-28", "2027-01-03")).toBe("28 December 2026 to 3 January 2027");
    expect(distance(233, true)).toBe("230 metres");
    expect(distance(612, false)).toBe("about 600 metres");
  });
  it("measures on the globe", () => {
    expect(metres(40, -73, 41, -73)).toBeCloseTo(111_195, -2);
  });
  it("finds a street on this page when the address service is down", () => {
    expect(onThisPage(all, "1350 First Ave, New York").map((x) => x.address)).toEqual(["1361 1 Avenue"]);
    expect(onThisPage(all, "somewhere else")).toEqual([]);
  });
});
