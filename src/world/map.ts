import { area, away, inside, settle, toMetres, type Point, type Ring } from "./shape";
import type { Site } from "./passport";

const TIMEOUT = 15_000, PATIENCE = 3_000;
// The same open map from three servers. The next one is asked when one is busy.
const MAPS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
];

async function ask<T>(url: string, init: RequestInit = {}): Promise<T> {
  const reply = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT) });
  if (!reply.ok) throw new Error(`The server answered ${reply.status}`);
  return (await reply.json()) as T;
}
async function askMap(query: string, servers = MAPS): Promise<Element[]> {
  let problem: unknown;
  for (const url of servers) {
    try {
      const body = new URLSearchParams({ data: `[out:json][timeout:12];${query}` });
      const reply = await ask<{ elements: Element[]; remark?: string }>(url, { method: "POST", body });
      // A server that runs out of time answers 200 with a remark, and an incomplete list.
      if (reply.remark && /error/i.test(reply.remark)) throw new Error(reply.remark);
      return reply.elements;
    } catch (e) { problem = e; }
  }
  throw problem;
}

type LatLon = { lat: number; lon: number };
export type Element = {
  type: string; id: number; tags?: Record<string, string>;
  lat?: number; lon?: number; center?: LatLon; geometry?: LatLon[];
  members?: { type: string; role: string; geometry?: LatLon[] }[];
};

// ---- Finding a place

export type Place = { name: string; under: string; country: string; lat: number; lon: number };
type Photon = { features: { geometry: { coordinates: Point }; properties: Record<string, string | undefined> }[] };

export async function findPlace(text: string): Promise<Place[]> {
  const { features } = await ask<Photon>(`https://photon.komoot.io/api/?limit=5&lang=en&q=${encodeURIComponent(text)}`);
  const all = features.map(({ geometry: { coordinates: [lon, lat] }, properties: p }) => {
    const street = [p.housenumber, p.street].filter(Boolean).join(" ");
    const name = p.housenumber ? street : p.name || street || p.city || "Unnamed place";
    const under = [name === street ? "" : street, p.city || p.county, p.state, p.country].filter((x, i, all) => x && all.indexOf(x) === i).join(", ");
    return { name, under, country: p.countrycode ?? "", lat, lon };
  });
  // A door and the shop behind it come back as two answers with one name. One is enough.
  const same = (a: Place, b: Place) => a.name === b.name && a.under === b.under && Math.hypot(a.lat - b.lat, a.lon - b.lon) < 0.002;
  return all.filter((a, i) => all.findIndex((b) => same(a, b)) === i);
}

// ---- The buildings around a place

const NEAR = 60; // metres
// at: metres from the place that was picked, and mid: where the middle of site.rings lies in it
export type Outline = { site: Site; at: Ring[]; mid: Point; metres: number };

const ring = (g: LatLon[] | undefined): Ring | null => {
  if (!g || g.length < 4) return null;
  const a = g[0]!, b = g.at(-1)!;
  return a.lat === b.lat && a.lon === b.lon ? g.map((p): Point => [p.lon, p.lat]) : null;
};
const whole = (text?: string) => { const n = Math.round(Number(text)); return n >= 1 && n <= 200 ? n : null; };

export function outlines(elements: Element[], place: Place): Outline[] {
  const out: Outline[] = [];
  for (const e of elements) {
    let rings: Ring[] = [];
    if (e.type === "way") { const r = ring(e.geometry); if (r) rings = [r]; }
    if (e.type === "tile") { const r = ring(e.geometry); if (r) rings = [r, ...(e.members ?? []).map((m) => ring(m.geometry)).filter((x) => x !== null)]; }
    if (e.type === "relation") {
      const of = (role: string) => (e.members ?? []).filter((m) => m.role === role).map((m) => ring(m.geometry)).filter((r) => r !== null);
      const outer = of("outer");
      if (outer.length === 1) rings = [outer[0]!, ...of("inner")]; // an outline in several parts is left out
    }
    if (!rings.length) continue;
    const at = toMetres(rings, [place.lon, place.lat]);
    if (area(at) < 12) continue; // sheds
    const t = e.tags ?? {};
    const street = [t["addr:housenumber"], t["addr:street"]].filter(Boolean).join(" ");
    const mid = at[0]!.reduce((m, p): Point => [m[0] + p[0] / at[0]!.length, m[1] + p[1] / at[0]!.length], [0, 0] as Point);
    out.push({
      at, mid, metres: away([0, 0], at),
      site: {
        name: (t["addr:housenumber"] && street) || t.name || "", place: place.under, country: place.country, lat: place.lat, lon: place.lon,
        rings: settle(at.map((r) => r.map(([x, y]): Point => [x - mid[0], y - mid[1]]))),
        levels: whole(t["building:levels"]), built: (t.start_date ?? "").slice(0, 20), material: (t["building:material"] ?? "").replace(/_/g, " ").slice(0, 40),
        osm: `${e.type}/${e.id}`,
      },
    });
  }
  return out.sort((a, b) => a.metres - b.metres || area(a.at) - area(b.at)).slice(0, 60);
}

export async function around(place: Place): Promise<Outline[]> {
  const where = `(around:${NEAR},${place.lat.toFixed(6)},${place.lon.toFixed(6)})`;
  const full = (servers: string[]) => askMap(`(way${where}[building];relation${where}[building][type=multipolygon];);out tags geom 100;`, servers);
  // Both are asked at once. The full map knows addresses and years, so it gets three seconds to answer first.
  const best = full(MAPS.slice(0, 1)), backup = import("./tiles").then((t) => t.fromTiles(place));
  best.catch(() => {}); backup.catch(() => {});
  const late = new Promise<never>((_, no) => setTimeout(() => no(new Error("late")), PATIENCE));
  const found = await Promise.race([best, late]).catch(() => backup).catch(() => best).catch(() => full(MAPS.slice(1)));
  return outlines(found, place).filter((o) => o.metres <= NEAR);
}
export const contains = (o: Outline) => inside([0, 0], o.at);

// ---- People nearby who may want the wood

export type Taker = { name: string; kind: string; metres: number; site: string; map: string };
const KINDS: Record<string, string> = {
  carpenter: "Carpenter", joiner: "Joiner", cabinet_maker: "Cabinet maker", sawmill: "Sawmill",
};
const REACH = 15_000;

export function takers(elements: Element[], from: LatLon): Taker[] {
  const k = Math.cos((from.lat * Math.PI) / 180);
  const list = elements.flatMap((e): Taker[] => {
    const t = e.tags ?? {}, p = e.center ?? (e.lat !== undefined && e.lon !== undefined ? { lat: e.lat, lon: e.lon } : null);
    if (!p) return [];
    const kind = KINDS[t.craft ?? ""] ?? (t.amenity === "recycling" ? "Takes wood for recycling" : "Second-hand or reclaimed goods");
    const name = t.name || t.operator || "";
    if (!name) return []; // nobody can look up a place with no name
    const link = t.website ?? t["contact:website"] ?? "";
    return [{
      name, kind, metres: Math.hypot((p.lon - from.lon) * k, p.lat - from.lat) * 111_320,
      site: /^https?:\/\/[^\s]+$/i.test(link) ? link : "", map: `https://www.openstreetmap.org/${e.type}/${e.id}`,
    }];
  });
  const reuse = (t: Taker) => (t.kind.startsWith("Second") ? 0 : 1); // reclaimed goods first, then the nearest
  return list.sort((a, b) => reuse(a) - reuse(b) || a.metres - b.metres).slice(0, 8);
}

export async function nearby(lat: number, lon: number): Promise<Taker[]> {
  const w = `(around:${REACH},${lat.toFixed(4)},${lon.toFixed(4)})`; // rounded: the server needs the area, not the door
  const full = askMap(
    `(nwr${w}[craft~"^(carpenter|cabinet_maker|joiner|sawmill)$"];nwr${w}[amenity=recycling]["recycling:wood"=yes];`
    + `nwr${w}[shop~"^(doityourself|trade|building_materials|second_hand|antiques|charity|furniture)$"][name~"salvage|reclaim|reuse|re-use|restore|kringloop|bauteil|r[eé]emploi|recuper",i];);out tags center 150;`);
  // Photon knows the crafts but not their websites, so the full map gets a few seconds to answer first.
  const backup = crafts(lat, lon), late = new Promise<never>((_, no) => setTimeout(() => no(new Error("late")), PATIENCE + 2000));
  full.catch(() => {}); backup.catch(() => {});
  return takers(await Promise.race([full, late]).catch(() => backup).catch(() => full), { lat, lon });
}
async function crafts(lat: number, lon: number): Promise<Element[]> {
  const tags = Object.keys(KINDS).map((k) => `&osm_tag=craft:${k}`).join("");
  const { features } = await ask<Photon>(`https://photon.komoot.io/reverse?lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}&radius=${REACH / 1000}&limit=40&lang=en${tags}`);
  return features.map(({ geometry: { coordinates: [x, y] }, properties: p }) => ({
    type: { N: "node", W: "way", R: "relation" }[p.osm_type ?? "N"] ?? "node", id: p.osm_id ?? 0, lat: y, lon: x, tags: { name: p.name ?? "", craft: p.osm_value ?? "" },
  })) as Element[];
}
