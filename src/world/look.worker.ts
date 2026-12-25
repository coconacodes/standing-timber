import * as ort from "onnxruntime-web/wasm";
import engine from "onnxruntime-web/ort-wasm-simd-threaded.wasm?url";
import words from "./words.json";

// Is it wood? A second, larger model, loaded only when someone asks. It runs here, on the person's own device.
// The file is pinned to one version and checked, so what runs is what was tested.
const HUB = "https://huggingface.co";
const SIGHT = {
  url: `${HUB}/Xenova/clip-vit-base-patch16/resolve/342fdf2f67aded64d138ff074745fb4a5d2bba5f/onnx/vision_model_quantized.onnx`,
  size: 87_461_602, sha: "44eece4fe5fe4e0359a88268a327adf758633a1aade3917690b952bef1501f96",
};
const SHELF = "standing-timber-models-1";

export type Reply =
  | { type: "progress"; share: number }
  | { type: "reading" }
  | { type: "seen"; wood: number; names: { name: string; share: number }[]; ms: number }
  | { type: "failed"; why: "network" | "device" };
const say = (r: Reply) => (self as unknown as Worker).postMessage(r);

ort.env.wasm.wasmPaths = { wasm: new URL(engine, self.location.href).href };
ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;

async function fetchModel(model: typeof SIGHT): Promise<Uint8Array> {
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
    say({ type: "progress", share: at / model.size });
  }
  const sum = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), (b) => b.toString(16).padStart(2, "0")).join("");
  if (sum !== model.sha) { await shelf?.delete(model.url); throw new Error("network"); }
  if (!kept) await shelf?.put(model.url, new Response(bytes)).catch(() => {}); // no room is fine: it loads again next time
  return bytes;
}

let ready: Promise<ort.InferenceSession> | null = null;
const load = () => (ready ??= fetchModel(SIGHT).then((b) => ort.InferenceSession.create(b)).catch((e) => { ready = null; throw e; }));

// The middle of the photo, as numbers in the range the model was trained on.
const SIDE = 224, MEAN = [0.48145466, 0.4578275, 0.40821073], SPREAD = [0.26862954, 0.26130258, 0.27577711];
function tensor(photo: ImageBitmap): ort.Tensor {
  const ctx = new OffscreenCanvas(SIDE, SIDE).getContext("2d", { willReadFrequently: true })!, k = Math.max(SIDE / photo.width, SIDE / photo.height), n = SIDE * SIDE;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(photo, (SIDE - photo.width * k) / 2, (SIDE - photo.height * k) / 2, photo.width * k, photo.height * k);
  const { data } = ctx.getImageData(0, 0, SIDE, SIDE), out = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) out[c * n + i] = (data[i * 4 + c]! / 255 - MEAN[c]!) / SPREAD[c]!;
  return new ort.Tensor("float32", out, [1, 3, SIDE, SIDE]);
}

function named(seen: Float32Array) {
  const size = Math.hypot(...seen), marks = words.vectors.map((v) => Math.exp((100 * v.reduce((t, x, i) => t + x * seen[i]!, 0)) / size - 20));
  const all = marks.reduce((a, b) => a + b, 0);
  return words.names.map((name, i) => ({ name, share: marks[i]! / all }));
}

self.onmessage = async ({ data: photo }: MessageEvent<ImageBitmap>) => {
  try {
    const sight = await load();
    say({ type: "reading" });
    const start = performance.now(), a = await sight.run({ [sight.inputNames[0]!]: tensor(photo) });
    const names = named((a["image_embeds"] ?? a[sight.outputNames[0]!]!).data as Float32Array);
    say({
      type: "seen", wood: names.slice(0, words.wood).reduce((t, n) => t + n.share, 0),
      names: names.sort((x, y) => y.share - x.share).slice(0, 3), ms: performance.now() - start,
    });
  } catch (e) {
    say({ type: "failed", why: (e as Error).message === "network" || e instanceof TypeError ? "network" : "device" });
  } finally { photo.close(); }
};
