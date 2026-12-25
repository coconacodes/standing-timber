import type { Ring } from "./shape";
import { LIMITS, SPAN, type Survey } from "./survey";

// Everything about one building, small enough to travel inside a link. No server ever sees it.
export type Site = {
  name: string; place: string; country: string;
  lat: number | null; lon: number | null;
  rings: Ring[]; // metres, any turn
  levels: number | null; built: string; material: string; // from the map, may be empty
  osm: string; // "way/123", or empty when the size was typed in
};
export type Passport = { site: Site; survey: Survey; on: string }; // on: YYYY-MM-DD

const cut = (s: unknown, n: number) => (typeof s === "string" ? s.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, n) : "");
const num = (v: unknown, low: number, high: number): number | null =>
  typeof v === "number" && Number.isFinite(v) && v >= low && v <= high ? v : null;

export function pack({ site: s, survey: v, on }: Passport): string {
  const data = [1, s.name, s.place, s.country, s.lat, s.lon,
    s.rings.map((r) => r.flatMap(([x, y]) => [Math.round(x * 10), Math.round(y * 10)])),
    s.levels, s.built, s.material, s.osm, v.levels, v.span, v.wide, v.deep, v.apart, on, v.wood, v.photo === "hand" ? 2 : v.photo === "ai"];
  const bytes = new TextEncoder().encode(JSON.stringify(data));
  return btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join("")).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

// A link can come from anyone, so every value is checked. Anything odd gives null, never a half-filled page.
export function unpack(text: string): Passport | null {
  try {
    if (text.length > 6000) return null;
    const bytes = Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
    const d = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) as unknown[];
    if (!Array.isArray(d) || d[0] !== 1 || !Array.isArray(d[6]) || !d[6].length || d[6].length > 12) return null;
    const rings = d[6].map((flat: unknown): Ring => {
      if (!Array.isArray(flat) || flat.length < 6 || flat.length % 2 || flat.length > 800) throw new Error("ring");
      return Array.from({ length: flat.length / 2 }, (_, i) => {
        const x = num(flat[i * 2], -5000, 5000), y = num(flat[i * 2 + 1], -5000, 5000);
        if (x === null || y === null) throw new Error("point");
        return [x / 10, y / 10];
      });
    });
    const name = cut(d[1], 120), on = cut(d[16], 10), osm = cut(d[10], 30);
    if (!name || !/^\d{4}-\d\d-\d\d$/.test(on)) return null;
    const lat = num(d[4], -90, 90), lon = num(d[5], -180, 180);
    return {
      on,
      site: {
        name, place: cut(d[2], 120), country: /^[A-Z]{2}$/.test(String(d[3])) ? String(d[3]) : "",
        lat: lon === null ? null : lat, lon: lat === null ? null : lon, rings,
        levels: num(d[7], 1, 200), built: cut(d[8], 20), material: cut(d[9], 40),
        osm: /^(way|relation)\/\d+$/.test(osm) ? osm : "",
      },
      survey: {
        wood: typeof d[17] === "boolean" ? d[17] : null,
        photo: d[18] === true ? "ai" : d[18] === 2 ? "hand" : false,
        levels: Math.round(num(d[11], ...LIMITS.levels) ?? 1), span: num(d[12], ...LIMITS.span) ?? SPAN,
        wide: num(d[13], ...LIMITS.wide), deep: num(d[14], ...LIMITS.deep), apart: num(d[15], ...LIMITS.apart),
      },
    };
  } catch {
    return null;
  }
}
