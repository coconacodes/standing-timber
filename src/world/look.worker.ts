import * as ort from "onnxruntime-web/wasm";
import engine from "onnxruntime-web/ort-wasm-simd-threaded.wasm?url";
import words from "./words.json";

// Both models run here, on the person's own device. The photo is never sent anywhere.
// Each file is pinned to one version and checked, so what runs is what was tested.
const HUB = "https://huggingface.co";
const DEPTH = {
  url: `${HUB}/onnx-community/depth-anything-v2-small/resolve/4472b7362082ad9968fee890ca0f1e5aca36b93d/onnx/model_quantized.onnx`,
  size: 27_258_801, sha: "fcf51f1b230362b28690bb9d1809bf0431f29cad20534e3f589bd7285547f20d",
};
const SIGHT = {
  url: `${HUB}/Xenova/clip-vit-base-patch16/resolve/342fdf2f67aded64d138ff074745fb4a5d2bba5f/onnx/vision_model_quantized.onnx`,
  size: 87_461_602, sha: "44eece4fe5fe4e0359a88268a327adf758633a1aade3917690b952bef1501f96",
};
export const MEGABYTES = Math.round((DEPTH.size + SIGHT.size) / 1e6);
const SHELF = "standing-timber-models-1";

export type Reply =
  | { type: "progress"; share: number }
  | { type: "reading" }
  | { type: "seen"; wood: number; names: { name: string; share: number }[]; depth: Float32Array; width: number; height: number; ms: number }
  | { type: "failed"; why: "network" | "device" };
const say = (r: Reply, move: Transferable[] = []) => (self as unknown as Worker).postMessage(r, move);

ort.env.wasm.wasmPaths = { wasm: new URL(engine, self.location.href).href };
ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;

const got = [0, 0];
async function fetchModel(model: typeof DEPTH, n: number): Promise<Uint8Array> {
  const shelf = await caches.open(SHELF).catch(() => null), kept = await shelf?.match(model.url);
  const response = kept ?? await fetch(model.url);
  if (!response.ok || !response.body) throw new Error("network");
  const bytes = new Uint8Array(model.size), reader = response.body.getReader();
  for (let at = 0; ;) {
    const { done, value } = await reader.read();
    if (done) { if (at !== model.size) throw new Error("network"); break; }
    if (at + value.length > model.size) throw new Error("network");
    bytes.set(value, at);
    at += value.length;
    got[n] = at;
    say({ type: "progress", share: (got[0]! + got[1]!) / (DEPTH.size + SIGHT.size) });
  }
  const sum = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), (b) => b.toString(16).padStart(2, "0")).join("");
  if (sum !== model.sha) { await shelf?.delete(model.url); throw new Error("network"); }
  if (!kept) await shelf?.put(model.url, new Response(bytes)).catch(() => {}); // no room is fine: it loads again next time
  return bytes;
}

let ready: Promise<{ depth: ort.InferenceSession; sight: ort.InferenceSession }> | null = null;
const load = () => (ready ??= (async () => {
  const [a, b] = await Promise.all([fetchModel(DEPTH, 0), fetchModel(SIGHT, 1)]);
  return { depth: await ort.InferenceSession.create(a!), sight: await ort.InferenceSession.create(b!) };
})().catch((e) => { ready = null; throw e; }));

// The photo at the size a model wants, as numbers in the range it was trained on.
function tensor(photo: ImageBitmap, w: number, h: number, crop: boolean, mean: number[], spread: number[]): ort.Tensor {
  const canvas = new OffscreenCanvas(w, h), ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = "high";
  const k = crop ? Math.max(w / photo.width, h / photo.height) : 0;
  if (crop) ctx.drawImage(photo, (w - photo.width * k) / 2, (h - photo.height * k) / 2, photo.width * k, photo.height * k);
  else ctx.drawImage(photo, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h), out = new Float32Array(3 * w * h);
  for (let i = 0; i < w * h; i++) for (let c = 0; c < 3; c++) out[c * w * h + i] = (data[i * 4 + c]! / 255 - mean[c]!) / spread[c]!;
  return new ort.Tensor("float32", out, [1, 3, h, w]);
}

function named(seen: Float32Array) {
  const size = Math.hypot(...seen), marks = words.vectors.map((v) => Math.exp((100 * v.reduce((t, x, i) => t + x * seen[i]!, 0)) / size - 20));
  const all = marks.reduce((a, b) => a + b, 0);
  return words.names.map((name, i) => ({ name, share: marks[i]! / all }));
}

const LONG = 518; // pixels, a multiple of 14 as the depth model needs. 644 took twice as long and found no more.
self.onmessage = async ({ data: photo }: MessageEvent<ImageBitmap>) => {
  try {
    const { depth, sight } = await load();
    say({ type: "reading" });
    const start = performance.now(), k = LONG / Math.max(photo.width, photo.height);
    const w = Math.max(14, Math.round((photo.width * k) / 14) * 14), h = Math.max(14, Math.round((photo.height * k) / 14) * 14);
    const a = await sight.run({ [sight.inputNames[0]!]: tensor(photo, 224, 224, true, [0.48145466, 0.4578275, 0.40821073], [0.26862954, 0.26130258, 0.27577711]) });
    const names = named((a["image_embeds"] ?? a[sight.outputNames[0]!]!).data as Float32Array);
    const b = await depth.run({ [depth.inputNames[0]!]: tensor(photo, w, h, false, [0.485, 0.456, 0.406], [0.229, 0.224, 0.225]) });
    const map = Float32Array.from(b[depth.outputNames[0]!]!.data as Float32Array);
    say({
      type: "seen", wood: names.slice(0, words.wood).reduce((t, n) => t + n.share, 0),
      names: names.sort((x, y) => y.share - x.share).slice(0, 3), depth: map, width: w, height: h, ms: performance.now() - start,
    }, [map.buffer]);
  } catch (e) {
    say({ type: "failed", why: (e as Error).message === "network" || e instanceof TypeError ? "network" : "device" });
  } finally { photo.close(); }
};
