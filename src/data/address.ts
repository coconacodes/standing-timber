const WORDS: Record<string, string> = {
  ST: "STREET", AVE: "AVENUE", AV: "AVENUE", BLVD: "BOULEVARD", RD: "ROAD", PL: "PLACE",
  DR: "DRIVE", LN: "LANE", CT: "COURT", PKWY: "PARKWAY", TER: "TERRACE",
  E: "EAST", W: "WEST", N: "NORTH", S: "SOUTH",
  FIRST: "1", SECOND: "2", THIRD: "3", FOURTH: "4", FIFTH: "5", SIXTH: "6",
  SEVENTH: "7", EIGHTH: "8", NINTH: "9", TENTH: "10", ELEVENTH: "11", TWELFTH: "12",
};
const SAME: Record<string, string> = { "NEW YORK": "MANHATTAN", "THE BRONX": "BRONX" };

export const plain = (s = "") => s.toUpperCase().replace(/[.,#]/g, " ").trim().split(/\s+/)
  .map((w) => w.replace(/^(\d+)(ST|ND|RD|TH)$/, "$1"))
  .map((w) => WORDS[w] ?? w).join(" ");

export type Match = {
  geometry: { coordinates: [number, number] }; // longitude, latitude
  properties: { label: string; housenumber?: string; street?: string; postalcode?: string; borough?: string };
};
export type Reply = {
  geocoding: { query: { parsed_text?: Record<string, string | undefined> } };
  features: Match[];
};

// A match opens only if every part that was typed agrees with it.
export function decide(reply: Reply): { open: Match } | { ask: Match[] } {
  const typed = reply.geocoding.query.parsed_text ?? {};
  const agrees = ({ properties: m }: Match) => {
    if (!typed.housenumber || !typed.street) return false;
    if (plain(typed.housenumber) !== plain(m.housenumber)) return false;
    if (plain(typed.street) !== plain(m.street)) return false;
    if (typed.region && !/^(NY|NEW YORK)$/i.test(typed.region)) return false;
    if (typed.country && !/^(US|USA|UNITED STATES)$/i.test(typed.country)) return false;
    if (typed.postcode && typed.postcode !== m.postalcode) return false;
    const place = (typed.borough ?? typed.locality ?? "").toUpperCase();
    const city = (m.label.split(",")[1] ?? "").trim().toUpperCase();
    return !place || place === "NYC" || place === city
      || (SAME[place] ?? place) === (m.borough ?? "").toUpperCase();
  };
  const found = reply.features.filter(agrees);
  const oneBorough = new Set(found.map((f) => f.properties.borough)).size === 1;
  return oneBorough ? { open: found[0]! } : { ask: reply.features.slice(0, 3) };
}

export const addressUrl = (text: string) =>
  "https://geosearch.planninglabs.nyc/v2/search?size=5&text=" + encodeURIComponent(text);
