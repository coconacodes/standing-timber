import { VectorTile } from "@mapbox/vector-tile";
import { PbfReader } from "pbf";
import type { Element, Place } from "./map";

// The same open map, cut into squares and served from many places by OpenFreeMap. It has shapes and heights but no
// addresses or years, and corners are good to about half a metre. Used only when the full map doesn't answer.
const Z = 14, STOREY = 3.66, UNKNOWN = 5; // metres. A height of 5 means the map has none.
const TIMEOUT = 8_000;

export async function fromTiles(place: Place): Promise<Element[]> {
  const get = async (url: string) => {
    const reply = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT) });
    if (!reply.ok) throw new Error(`The server answered ${reply.status}`);
    return reply;
  };
  const { tiles } = (await (await get("https://tiles.openfreemap.org/planet")).json()) as { tiles: string[] };
  const k = 2 ** Z, x = Math.floor(((place.lon + 180) / 360) * k);
  const y = Math.floor(((1 - Math.asinh(Math.tan((place.lat * Math.PI) / 180)) / Math.PI) / 2) * k);
  const url = tiles[0]!.replace("{z}", String(Z)).replace("{x}", String(x)).replace("{y}", String(y));
  if (new URL(url).host !== "tiles.openfreemap.org") throw new Error("Another host");
  return readTile(await (await get(url)).arrayBuffer(), x, y, place);
}

export function readTile(data: ArrayBuffer, x: number, y: number, place: Place): Element[] {
  const layer = new VectorTile(new PbfReader(data)).layers["building"], out: Element[] = [];
  const near = 90 / 111_320, wide = near / Math.cos((place.lat * Math.PI) / 180);
  for (let i = 0; layer && i < layer.length; i++) {
    const f = layer.feature(i), { geometry: g } = f.toGeoJSON(x, y, Z);
    const parts = g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : [];
    const tall = Number(f.properties["render_height"]);
    parts.forEach((rings, n) => {
      const geometry = rings.map((r) => r.map(([lon, lat]) => ({ lon: lon!, lat: lat! })));
      if (!geometry[0]?.some((p) => Math.abs(p.lat - place.lat) < near && Math.abs(p.lon - place.lon) < wide)) return;
      out.push({
        type: "tile", id: i * 100 + n, geometry: geometry[0], members: geometry.slice(1).map((r) => ({ type: "way", role: "inner", geometry: r })),
        tags: tall > 0 && tall !== UNKNOWN ? { "building:levels": String(Math.max(1, Math.round(tall / STOREY))) } : {},
      });
    });
  }
  return out;
}
