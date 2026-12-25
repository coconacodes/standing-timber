import * as ort from "onnxruntime-web/wasm";
import engine from "onnxruntime-web/ort-wasm-simd-threaded.wasm?url";
import file from "./joists.onnx?url";
import { findRow, type Row } from "./row";

// Our own model, trained on ceilings we drew. It marks the undersides of joists, and it runs here, on the person's own device.
export type Look = { id: number; photo: ImageBitmap };
export type Seen =
  | { type: "ready" }
  | { type: "seen"; id: number; found: Row | null; map: Float32Array; width: number; height: number; ms: number }
  | { type: "failed"; why: "network" | "device" };
const say = (r: Seen, move: Transferable[] = []) => (self as unknown as Worker).postMessage(r, move);

ort.env.wasm.wasmPaths = { wasm: new URL(engine, self.location.href).href };
ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;

const LONG = 320; // pixels on the long side, as in training
const ready = (async () => {
  const reply = await fetch(new URL(file, self.location.href)).catch(() => null);
  if (!reply?.ok) throw new Error("network");
  return ort.InferenceSession.create(new Uint8Array(await reply.arrayBuffer()));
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
