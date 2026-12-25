// Tests the whole path: picture, model, row of joists, then a caliper across one joist, as a person would do it.
// npm i --no-save onnxruntime-node @huggingface/transformers
// node train/test.mjs pictures/test src/world/joists.onnx          a drawn set, with known sizes
// node train/test.mjs photos src/world/joists.onnx labels.json     photos, with {"row": ["000", ...], "none": [...]}
import { RawImage } from "@huggingface/transformers";
import * as ort from "onnxruntime-node";
import fs from "node:fs";
import { findRow, gapAt } from "../src/world/row.ts";

const [, , set, file, labels] = process.argv, model = await ort.InferenceSession.create(file), LONG = 320;
async function look(im) {
  const k = LONG / Math.max(im.width, im.height), w = Math.round((im.width * k) / 32) * 32, h = Math.round((im.height * k) / 32) * 32;
  const { data } = await im.resize(w, h, { resample: 2 }), x = new Float32Array(3 * w * h);
  for (let i = 0; i < w * h; i++) for (let c = 0; c < 3; c++) x[c * w * h + i] = data[i * 3 + c] / 255;
  const map = Float32Array.from((await model.run({ photo: new ort.Tensor("float32", x, [1, 3, h, w]) })).joists.data);
  return { row: findRow(map, w, h), w, h };
}

if (labels) for (const [kind, ids] of Object.entries(JSON.parse(fs.readFileSync(labels, "utf8")))) {
  const hit = [];
  for (const id of ids) if ((await look((await RawImage.read(`${set}/${id}.jpg`)).rgb())).row) hit.push(id);
  console.log(`${kind}: a row was marked in ${hit.length} of ${ids.length}`, hit.join(" "));
}
else {
  const wrong = [];
  let rows = 0, found = 0, plain = 0, bad = 0;
  for (const [i, c] of JSON.parse(fs.readFileSync(`${set}/info.json`, "utf8")).entries()) {
    const name = `${set}/${String(i).padStart(5, "0")}`, mask = (await RawImage.read(`${name}.png`)).grayscale(), W = mask.width, H = mask.height, S = W / 320;
    const on = (x, y) => x >= 0 && y >= 0 && x < W && y < H && mask.data[(y | 0) * W + (x | 0)] > 127;
    // The joists really in view: those with a good length of their middle line on the mask.
    const inView = c.lines.flatMap((l) => {
      const g = l.filter(Boolean).map(([x, y]) => [x * S, y * S]);
      if (g.length < 2) return [];
      const [ax, ay] = g[0], [bx, by] = g.at(-1), long = Math.hypot(bx - ax, by - ay), n = Math.min(6000, Math.ceil(long)), at = [];
      for (let k = 0; k <= n; k++) { const x = ax + ((bx - ax) * k) / n, y = ay + ((by - ay) * k) / n; if (on(x, y)) at.push([x, y]); }
      return at.length > H * 0.15 ? [{ at, ux: (bx - ax) / long, uy: (by - ay) / long }] : [];
    });
    const { row, w, h } = await look((await RawImage.read(`${name}.jpg`)).rgb());
    if (inView.length < 3) { plain++; if (row && inView.length < 2) bad++; continue; }
    rows++;
    if (!row) continue;
    found++;
    // The person lays the caliper across a clear spot of the joist nearest the middle.
    let spot = null, near = Infinity;
    for (const j of inView) for (const [x, y] of j.at) {
      const far = Math.hypot(x - W / 2, y - H / 2);
      if (far < near && [-12, -6, 6, 12].every((d) => on(x + j.ux * d, y + j.uy * d))) { near = far; spot = { x, y, ux: j.ux, uy: j.uy }; }
    }
    if (!spot) continue;
    let r = 0, l = 0;
    while (on(spot.x - spot.uy * r, spot.y + spot.ux * r)) r += 0.5;
    while (on(spot.x + spot.uy * l, spot.y - spot.ux * l)) l += 0.5;
    wrong.push(Math.abs((c.w * gapAt(row, (spot.x * w) / W, (spot.y * h) / H) * (W / w)) / (r + l) / c.g - 1));
  }
  wrong.sort((a, b) => a - b);
  const at = (p) => `${(wrong[Math.min(wrong.length - 1, Math.floor(wrong.length * p))] * 100).toFixed(1)}%`;
  console.log(`rows found ${found} of ${rows}, marked by mistake ${bad} of ${plain}. Gap: half within ${at(0.5)}, nine in ten within ${at(0.9)}, worst ${at(1)}, within 18%: ${wrong.filter((e) => e < 0.18).length} of ${wrong.length}`);
}
