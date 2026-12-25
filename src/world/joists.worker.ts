import * as ort from "onnxruntime-web/wasm";
import engine from "onnxruntime-web/ort-wasm-simd-threaded.wasm?url";
import file from "./joists.onnx?url";
import { findRow, type Row } from "./row";

// Our own model, trained on ceilings we drew. It marks the undersides of joists, and it runs here, on the person's own device.
export type Look = { id: number; photo: ImageBitmap };
export type Seen =
  | { type: "loading"; share: number }
  | { type: "ready" }
  | { type: "seen"; id: number; found: Row | null; map: Float32Array; width: number; height: number; ms: number }
  | { type: "failed"; why: "network" | "device" };
const say = (r: Seen, move: Transferable[] = []) => (self as unknown as Worker).postMessage(r, move);

ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;

const LONG = 320; // pixels on the long side, as in training
const QUIET = 8000, BYTES = 18_900_000; // how long a download may stand still, and about how much there is to load, unpacked
let loaded = 0;
// Downloads sometimes stop halfway on a weak connection, so one that stands still is dropped and asked for again.
async function get(url: string, tries = 3): Promise<Uint8Array> {
  const stop = new AbortController(), parts: Uint8Array[] = [];
  let timer = setTimeout(() => stop.abort(), QUIET), size = 0;
  try {
    const reply = await fetch(new URL(url, self.location.href), { signal: stop.signal });
    if (!reply.ok || !reply.body) throw new Error("network");
    for (const from = reply.body.getReader(); ;) {
      const { done, value } = await from.read();
      clearTimeout(timer);
      if (done) break;
      timer = setTimeout(() => stop.abort(), QUIET);
      parts.push(value); size += value.length; loaded += value.length;
      say({ type: "loading", share: Math.min(0.99, loaded / BYTES) });
    }
    const all = new Uint8Array(size);
    parts.reduce((at, p) => (all.set(p, at), at + p.length), 0);
    return all;
  } catch {
    clearTimeout(timer); loaded -= size;
    if (tries > 1) return get(url, tries - 1);
    throw new Error("network");
  }
}
const ready = (async () => {
  const [model, wasm] = await Promise.all([get(file), get(engine)]);
  ort.env.wasm.wasmBinary = wasm.buffer as ArrayBuffer;
  return ort.InferenceSession.create(model);
})();
const fail = (e: unknown) => say({ type: "failed", why: (e as Error).message === "network" ? "network" : "device" });
ready.then(() => say({ type: "ready" }), fail);

self.onmessage = async ({ data: { id, photo } }: MessageEvent<Look>) => {
  try {
    const model = await ready, start = performance.now(), k = LONG / Math.max(photo.width, photo.height);
    const w = Math.max(32, Math.round((photo.width * k) / 32) * 32), h = Math.max(32, Math.round((photo.height * k) / 32) * 32);
    const ctx = new OffscreenCanvas(w, h).getContext("2d", { willReadFrequently: true })!;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(photo, 0, 0, w, h);
    const { data } = ctx.getImageData(0, 0, w, h), x = new Float32Array(3 * w * h);
    for (let i = 0; i < w * h; i++) for (let c = 0; c < 3; c++) x[c * w * h + i] = data[i * 4 + c]! / 255;
    const map = Float32Array.from((await model.run({ photo: new ort.Tensor("float32", x, [1, 3, h, w]) }))["joists"]!.data as Float32Array);
    say({ type: "seen", id, found: findRow(map, w, h), map, width: w, height: h, ms: performance.now() - start }, [map.buffer]);
  } catch (e) { fail(e); } finally { photo.close(); }
};
