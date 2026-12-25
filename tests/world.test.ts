import { PbfWriter } from "pbf";
import { describe, expect, it } from "vitest";
import { CITIES } from "../src/world/cities";
import { findJoists, gapAt } from "../src/world/joists";
import { outlines, takers, type Element, type Place } from "../src/world/map";
import { pack, unpack, type Passport } from "../src/world/passport";
import { area, away, inside, rows, settle, simplify, square, toMetres, type Ring } from "../src/world/shape";
import { LOOSE, pieces, work, type Survey } from "../src/world/survey";
import { readTile } from "../src/world/tiles";
import { read, show, wood } from "../src/world/units";

const rect = (w: number, d: number): Ring => [[0, 0], [w, 0], [w, d], [0, d]];
const spin = (r: Ring, a: number): Ring => r.map(([x, y]) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]);
const measured: Survey = { wood: true, photo: false, levels: 2, span: 5, wide: 50, deep: 200, apart: 400 };

describe("the outline", () => {
  it("finds a turned building's true width and depth", () => {
    for (const a of [0, 0.3, 1.1, 2.5, 4]) {
      const p = square([spin(rect(6, 10), a)]);
      expect(p.width).toBeCloseTo(6, 6);
      expect(p.depth).toBeCloseTo(10, 6);
    }
  });
  it("takes courtyards off the area", () => {
    const yard: Ring = [[4, 4], [6, 4], [6, 6], [4, 6]];
    expect(area([rect(10, 10), yard])).toBeCloseTo(96);
    expect(inside([5, 5], [rect(10, 10), yard])).toBe(false);
    expect(away([12, 5], [rect(10, 10)])).toBeCloseTo(2);
  });
  it("turns degrees into metres anywhere", () => {
    for (const lat of [0, 23.7, 51.5, -37.8, 64]) {
      const k = Math.cos((lat * Math.PI) / 180) * 111_320;
      const r: Ring = [[10, lat], [10 + 8 / k, lat], [10 + 8 / k, lat + 12 / 111_320], [10, lat + 12 / 111_320], [10, lat]];
      expect(area(toMetres([r], [10, lat]))).toBeCloseTo(96, 1);
    }
  });
  it("drops needless corners and keeps real ones", () => {
    expect(simplify([[0, 0], [3, 0.05], [6, 0], [6, 10], [0, 10]])).toHaveLength(4);
    expect(simplify([[0, 0], [6, 0], [6, 5], [4, 5], [4, 10], [0, 10]])).toHaveLength(6);
  });
});

describe("the joists", () => {
  it("matches a count by hand", () => {
    // 5.6 m wide is 5.0 m clear. 9.0 m deep is 8.4 m clear: 21 gaps of 0.4 m, so 22 joists a level.
    const r = work(square([rect(5.6, 9)]), measured);
    expect(r.joists.high).toBe(44);
    expect(r.running.high).toBeCloseTo(220, 5);
    expect(r.cubic.high).toBeCloseTo(220 * 0.05 * 0.2, 5);
    expect(r.cubic.low).toBeCloseTo(2.2 * 0.8, 5);
    expect(r.lengths).toEqual([{ metres: 5, count: 44 }]);
  });
  it("cuts long rows at the longest joist", () => {
    expect(rows(square([rect(12.6, 20)]), 0.4, 5).slice(0, 3).map((r) => +(r.to - r.from).toFixed(3))).toEqual([4, 4, 4]);
  });
  it("keeps every joist inside an L-shaped wall and out of a courtyard", () => {
    const ell: Ring = [[0, 0], [7.4, 0], [7.4, 10], [4.2, 10], [4.2, 14.5], [0, 14.5]];
    const yard: Ring = [[5, 5], [9, 5], [9, 14], [5, 14]];
    for (const rings of [[ell], [rect(14, 20), yard]]) {
      const plan = square(rings), all = rows(plan, 0.4, 5);
      expect(all.length).toBeGreaterThan(20);
      for (const r of all) for (const x of [r.from, (r.from + r.to) / 2, r.to]) expect(inside([x, r.at], plan.rings)).toBe(true);
    }
  });
  it("narrows with every measurement, and stays inside the first range", () => {
    const plan = square([rect(8, 12)]), s: Survey = { wood: true, photo: false, levels: 3, span: 5, wide: null, deep: null, apart: null };
    const steps = [s, { ...s, wide: 60 }, { ...s, wide: 60, deep: 200 }, { ...s, wide: 60, deep: 200, apart: 450 }].map((x) => work(plan, x));
    const gap = (r: (typeof steps)[0]) => r.cubic.high - r.cubic.low;
    for (let i = 1; i < 4; i++) {
      expect(gap(steps[i]!)).toBeLessThan(gap(steps[i - 1]!));
      expect(steps[i]!.cubic.low).toBeGreaterThanOrEqual(steps[0]!.cubic.low);
      expect(steps[i]!.cubic.high).toBeLessThanOrEqual(steps[0]!.cubic.high);
    }
  });
  it("promises nothing until someone has seen wood", () => {
    const plan = square([rect(8, 12)]), s: Survey = { wood: null, photo: false, levels: 3, span: 5, wide: null, deep: null, apart: null };
    expect(work(plan, s).cubic.low).toBe(0);
    expect(work(plan, s).trees.low).toBe(0);
    expect(work(plan, { ...s, wood: true }).cubic.low).toBeGreaterThan(0);
    expect(work(plan, { ...s, wide: 50 }).cubic.low).toBeGreaterThan(0);
    expect(work(plan, { ...s, wood: false }).cubic.high).toBe(0);
  });
  it("counts the pieces that fit after trimming", () => {
    const r = work(square([rect(5.6, 9)]), measured); // 44 joists of 5 m, 4.7 m once trimmed
    expect(pieces(r, 2.3)).toEqual({ low: 70, high: 88 });
    expect(pieces(r, 4.7)).toEqual({ low: 35, high: 44 });
    expect(pieces(r, 4.8).high).toBe(0);
    expect(pieces(r, 0).high).toBe(0);
  });
});

describe("the photo", () => {
  // A ceiling as the depth model would see it: joists of one width, a slope, and a little noise.
  const ceiling = (gap: number, wide: number, turn: number, noise = 0.02, w = 518, h = 350) => {
    let seed = 3;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, c = Math.cos(turn), s = Math.sin(turn);
    return { w, h, map: Float32Array.from({ length: w * h }, (_, i) => {
      const x = (i % w) - w / 2, y = Math.floor(i / w) - h / 2, at = ((((x * c + y * s) % gap) + gap) % gap);
      return 5 + x * 0.004 + y * 0.002 + (at < wide ? 1 : 0) + rnd() * noise;
    }) };
  };
  it("finds the gap, whichever way the joists run", () => {
    for (const turn of [0, 0.5, 1.2, 2.2, 3]) for (const gap of [45, 70]) {
      const { map, w, h } = ceiling(gap, gap * 0.35, turn), f = findJoists(map, w, h);
      expect(f).not.toBeNull();
      expect(Math.abs(f!.gap / gap - 1)).toBeLessThan(0.05);
    }
  });
  it("finds nothing in a plain ceiling or in noise", () => {
    for (const noise of [0, 0.02, 1]) { const { map, w, h } = ceiling(50, 0, 0, noise); expect(findJoists(map, w, h)).toBeNull(); }
  });
  it("reads the gap where the known length is, not on average", () => {
    const f = { angle: 0, shift: 0, width: 10, gap: 60, even: 1, stripes: [0, 40, 90, 150, 220].map((x) => ({ from: x - 5, to: x + 5 })) };
    expect(Math.abs(gapAt(f, 20) / 40 - 1)).toBeLessThan(0.05);
    expect(Math.abs(gapAt(f, 185) / 70 - 1)).toBeLessThan(0.05);
    expect(gapAt(f, 9999)).toBeLessThanOrEqual(70);
  });
  it("keeps a gap read from a photo less certain than a tape", () => {
    const plan = square([rect(8, 12)]), tape = work(plan, measured), photo = work(plan, { ...measured, photo: "hand" });
    expect(photo.cubic.high).toBeGreaterThan(tape.cubic.high);
    expect(photo.cubic.low).toBeLessThan(tape.cubic.low);
    expect(LOOSE).toBeGreaterThanOrEqual(0.17); // nine test ceilings in ten were within 17%
  });
});

describe("the link", () => {
  const p: Passport = {
    on: "2026-12-25", survey: { ...measured, apart: null },
    site: { name: "হাউস ১২, Straße", place: "Dhaka, Bangladesh", country: "BD", lat: 23.7, lon: 90.4, rings: [rect(6, 10)], levels: 2, built: "1920", material: "", osm: "way/5" },
  };
  it("comes back the same, in any script", () => { expect(unpack(pack(p))).toEqual(p); });
  it("gives whoever opens it the same count, for any outline", () => {
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 300; i++) {
      const n = i % 50 === 0 ? 900 : 4 + Math.floor(rnd() * 12), r = 4 + rnd() * 25; // now and then an outline too fine for a link
      const ring: Ring = Array.from({ length: n }, (_, j) => { const a = (j / n) * 2 * Math.PI, d = r * (0.7 + rnd() * 0.3); return [d * Math.cos(a), d * Math.sin(a)]; });
      const site = { ...p.site, rings: settle([ring]) }, code = pack({ ...p, site });
      expect(code.length).toBeLessThan(6000);
      expect(work(square(unpack(code)!.site.rings), measured)).toEqual(work(square(site.rings), measured));
    }
  });
  it("refuses what it can't trust", () => {
    const coded = (v: unknown) => btoa(JSON.stringify(v)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
    const good = [1, "A", "", "GB", 1, 1, [[0, 0, 60, 0, 60, 90]], 2, "", "", "way/1", 2, 5, 50, 200, 400, "2026-12-25"];
    const but = (i: number, v: unknown) => unpack(coded(good.map((x, j) => (j === i ? v : x))));
    expect(but(0, 1)).not.toBeNull();
    for (const [i, v] of [[0, 2], [1, ""], [6, []], [6, [[0, 0]]], [6, [[0, 0, 1e9, 0, 5, 5]]], [6, [["a", 0, 1, 1, 2, 2]]], [16, "soon"]] as const) expect(but(i, v)).toBeNull();
    expect(but(10, "javascript:alert(1)")!.site.osm).toBe("");
    expect(but(13, 99999)!.survey.wide).toBeNull();
    expect(but(11, 1e6)!.survey.levels).toBe(1);
    expect(unpack("%%%")).toBeNull();
    expect(unpack("A".repeat(7000))).toBeNull();
  });
});

describe("the map", () => {
  const place: Place = { name: "x", under: "Town", country: "GB", lat: 51.5, lon: 0 };
  const way = (id: number, lon: number, tags = {}): Element => {
    const w = 8 / (111_320 * Math.cos((51.5 * Math.PI) / 180)), d = 10 / 111_320;
    return { type: "way", id, tags, geometry: [[0, 0], [w, 0], [w, d], [0, d], [0, 0]].map(([x, y]) => ({ lon: lon + x!, lat: 51.5 + y! })) };
  };
  it("puts the nearest outline first and skips broken ones", () => {
    const list = outlines([way(1, 0.001), way(2, -0.00005, { "building:levels": "3", "addr:housenumber": "4", "addr:street": "High St" }), { type: "way", id: 3, geometry: [] }], place);
    expect(list.map((o) => o.site.osm)).toEqual(["way/2", "way/1"]);
    expect(list[0]!.site).toMatchObject({ name: "4 High St", levels: 3 });
    expect(area(list[0]!.site.rings)).toBeCloseTo(80, 0);
  });
  it("reads outlines and floors from the backup map's squares", () => {
    // One square holding one 40 by 30 unit building, 3 floors high, written the way the map writes it.
    const zig = (n: number) => (n << 1) ^ (n >> 31), moves = [9, zig(2000), zig(2000), 26, zig(40), 0, 0, zig(30), zig(-40), 0, 15];
    const pbf = new PbfWriter();
    pbf.writeMessage(3, (_: unknown, layer: PbfWriter) => {
      layer.writeVarintField(15, 2); layer.writeStringField(1, "building"); layer.writeVarintField(5, 4096);
      layer.writeMessage(2, (_f: unknown, f: PbfWriter) => { f.writePackedVarint(2, [0, 0]); f.writeVarintField(3, 3); f.writePackedVarint(4, moves); }, null);
      layer.writeStringField(3, "render_height");
      layer.writeMessage(4, (_v: unknown, v: PbfWriter) => v.writeDoubleField(3, 10.98), null);
    }, null);
    const x = 8186, y = 5448, k = 2 ** 14, lon = ((x + 2020 / 4096) / k) * 360 - 180, lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + 2015 / 4096)) / k))) * 180) / Math.PI;
    const here: Place = { name: "x", under: "", country: "", lat, lon }, data = pbf.finish();
    const list = outlines(readTile(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer, x, y, here), here);
    expect(list).toHaveLength(1);
    expect(list[0]!.metres).toBe(0);
    expect(list[0]!.site.levels).toBe(3);
    const unit = (40_075_017 * Math.cos((lat * Math.PI) / 180)) / k / 4096; // metres
    expect(area(list[0]!.at) / (40 * 30 * unit ** 2)).toBeCloseTo(1, 1);
  });
  it("lists only named trades, with safe links", () => {
    const at = { lat: 51.501, lon: 0 };
    const list = takers([
      { type: "node", id: 1, ...at, tags: { craft: "carpenter" } },
      { type: "node", id: 2, ...at, tags: { craft: "carpenter", name: "Oak", website: "javascript:alert(1)" } },
      { type: "way", id: 3, center: { lat: 51.51, lon: 0 }, tags: { shop: "antiques", name: "Reclaim It", website: "https://a.example" } },
    ], { lat: 51.5, lon: 0 });
    expect(list.map((t) => [t.name, t.site])).toEqual([["Reclaim It", "https://a.example"], ["Oak", ""]]);
  });
});

it("asks the cities for no personal details", () => {
  for (const c of CITIES) expect(decodeURIComponent(c.url)).not.toMatch(/owner|applicant|contact|contractor|description|\*/i);
});
it("reads and writes both kinds of units", () => {
  expect(read("10", true, "imperial")).toBeCloseTo(3.048);
  expect(read("2,4", true, "metric")).toBeCloseTo(2.4);
  expect(read("", false, "metric")).toBeNull();
  expect(show(50.8, false, "imperial")).toBe("2");
  expect(wood(0.00235973722 * 350, 0.00235973722 * 350, "imperial")).toBe("350 board feet");
});
