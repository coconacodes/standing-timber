import { describe, expect, it } from "vitest";
import { decide, type Reply } from "../src/data/address";

const reply = (typed: Record<string, string>, ...m: [string, string, string, string, string][]): Reply => ({
  geocoding: { query: { parsed_text: typed } },
  features: m.map(([housenumber, street, borough, postalcode, city]) => ({
    geometry: { coordinates: [-73.95, 40.76] },
    properties: { housenumber, street, borough, postalcode, label: `${housenumber} ${street}, ${city}, NY, USA` },
  })),
});
const opens = (r: Reply) => { const d = decide(r); return "open" in d ? d.open.properties.label : null; };

describe("a typed address", () => {
  it("opens an exact match, with abbreviations", () => {
    expect(opens(reply({ housenumber: "1361", street: "1st Ave", locality: "New York", region: "NY" },
      ["1361", "1 AVENUE", "Manhattan", "10021", "New York"]))).toBe("1361 1 AVENUE, New York, NY, USA");
  });
  it("opens nothing for a misspelled street", () => {
    expect(opens(reply({ housenumber: "1361", street: "Frist Avnue" },
      ["1361", "ZEREGA AVENUE", "Bronx", "10462", "Bronx"]))).toBeNull();
  });
  it("opens nothing for another city", () => {
    expect(opens(reply({ housenumber: "1600", street: "Pennsylvania Avenue", locality: "Washington", region: "DC" },
      ["317", "PENNSYLVANIA AVENUE", "Brooklyn", "11207", "Brooklyn"]))).toBeNull();
    expect(opens(reply({ housenumber: "10", street: "Downing Street", locality: "London" },
      ["10", "DOWNING STREET", "Manhattan", "10014", "New York"]))).toBeNull();
  });
  it("opens nothing when the ZIP or borough is wrong", () => {
    const hit: [string, string, string, string, string] = ["105", "POWERS STREET", "Brooklyn", "11211", "Brooklyn"];
    expect(opens(reply({ housenumber: "105", street: "Powers St", postcode: "10001" }, hit))).toBeNull();
    expect(opens(reply({ housenumber: "105", street: "Powers St", locality: "Queens" }, hit))).toBeNull();
  });
  it("asks when two boroughs have the address", () => {
    const d = decide(reply({ housenumber: "350", street: "5 Avenue" },
      ["350", "5 AVENUE", "Manhattan", "10118", "New York"], ["350", "5 AVENUE", "Brooklyn", "11215", "Brooklyn"]));
    expect("ask" in d && d.ask).toHaveLength(2);
  });
  it("opens nothing for a place name or an empty reply", () => {
    expect(opens(reply({ subject: "hello world" }, ["1", "WORLD TOWER", "Manhattan", "10017", "New York"]))).toBeNull();
    expect(decide({ geocoding: { query: {} }, features: [] })).toEqual({ ask: [] });
  });
});
