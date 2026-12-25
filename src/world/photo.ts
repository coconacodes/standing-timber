import { byId, h } from "../ui/dom";
import example from "./example-ceiling.jpg";
import { gapAt, type Point, type Row } from "./row";
import type { Look, Seen } from "./joists.worker";
import type { Reply } from "./look.worker";
import { LOOSE } from "./survey";
import * as say from "./units";

const CARD = 85.6; // mm, the long side of every bank card (ISO/IEC 7810)
// The two edges of one joist in the example photo, as shares of its sides. Nobody measured it: the size is made up.
const SAMPLE = { mm: 140, ends: [[0.5845, 0.1803], [0.5755, 0.2122]] as [[number, number], [number, number]] };
const NEAR = [233, 184, 114], FAR = [14, 42, 31]; // the AI view: joists are wood-coloured, the rest is dark
const NS = "http://www.w3.org/2000/svg";

type Ask = { wide: number | null; units: say.Units; example: boolean; // the open building is the example, so the example photo may fill it in
  use(got: { apart?: number; wood?: true; by?: "ai" | "hand" }): void };
let ask: Ask | null = null, finder: Worker | null = null, judge: Worker | null = null, url = "", showing: { found: Row | null; k: number } | null = null, isExample = false;
let set = { white: false, gold: false }; // the person has moved it. Where it starts is only a guess.
let byHand = false, span: Line = [[0, 0], [0, 0]]; // the gap as a person marked it
let ends: Line = [[0, 0], [0, 0]]; // the two ends of the known length, in photo pixels

const dialog = byId<HTMLDialogElement>("photo"), stage = byId("photo-stage"), note = byId("photo-note"), picker = byId<HTMLInputElement>("photo-file");
const known = byId<HTMLInputElement>("photo-known"), bar = byId<HTMLProgressElement>("wood-bar"), out = byId("photo-out");

const step = (name: "start" | "live" | "busy" | "done") => { dialog.dataset.step = name; };

export function openPhoto(next: Ask) {
  ask = next;
  byId("photo-unit").textContent = say.unit(false, ask.units);
  known.value = say.show(ask.wide, false, ask.units);
  if (!showing) step("start");
  gap();
  dialog.showModal();
  finder ??= startFinder(); // small enough to load now, so the first photo is quick
}

function gap(): number | null {
  const found = showing?.found, mm = ask && say.read(known.value, false, ask.units);
  const long = Math.hypot(ends[0][0] - ends[1][0], ends[0][1] - ends[1][1]);
  const wide = byHand ? Math.hypot(span[0][0] - span[1][0], span[0][1] - span[1][1]) : found ? gapAt(found, (ends[0][0] + ends[1][0]) / 2 / showing!.k, (ends[0][1] + ends[1][1]) / 2 / showing!.k) * showing!.k : 0;
  const ready = set.white && (set.gold || !byHand), apart = ready && wide && mm && mm >= 5 && long > 2 ? (wide * mm) / long : null;
  const even = (mm: number) => (u === "metric" ? Math.round(mm / 10) * 10 : mm), u = ask?.units ?? "metric";
  const good = apart !== null && apart >= 150 && apart <= 3000;
  out.textContent = !found && !byHand ? "" : !set.white ? "First drag the white ends into place." : byHand && !set.gold ? "Now drag the gold ends into place." : long <= 2 ? "Drag the two ends of the caliper apart." : apart === null ? "Type how far apart the two ends are." : good
    ? `Gap about ${say.small(even(apart), u)}. Likely ${say.small(even(apart * (1 - LOOSE)), u)} to ${say.small(even(apart * (1 + LOOSE)), u)}.`
    : `That gives a gap of ${say.small(apart, u)}, which can't be right. Check the line and its length.`;
  byId<HTMLButtonElement>("photo-use").disabled = !good || (isExample && !ask?.example);
  return good ? even(apart) : null;
}

const el = (tag: string, props: Record<string, string | number>) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(props)) e.setAttribute(k, String(v));
  return e;
};

// The photo with the joists the model found, and a line the person lays over something they know the size of.
const closeUp = h("div", { class: "close-up", "aria-hidden": "true" });
// What the model saw, as a picture.
function mapPicture(r: { map: Float32Array; width: number; height: number }): string {
  const c = h("canvas", { width: r.width, height: r.height }), g = c.getContext("2d")!, px = g.createImageData(r.width, r.height);
  r.map.forEach((t, i) => { for (let j = 0; j < 3; j++) px.data[i * 4 + j] = FAR[j]! + (NEAR[j]! - FAR[j]!) * t; px.data[i * 4 + 3] = 255; });
  g.putImageData(px, 0, 0);
  return c.toDataURL("image/jpeg", 0.85);
}
function addView(src: string) {
  const view = h("img", { src, class: "depth", alt: "What the model sees. The bright parts are what it takes for joists." });
  view.hidden = true;
  const button = h("button", { type: "button", class: "ai-view", "aria-pressed": "false", click: () => { view.hidden = !view.hidden; button.setAttribute("aria-pressed", String(!view.hidden)); button.textContent = view.hidden ? "AI view" : "Photo"; } }, "AI view");
  stage.querySelector("img")!.after(view);
  stage.append(button);
}

type Line = [[number, number], [number, number]];
// Two grips on a line, like a caliper: a jaw at each edge, and a grip outside it that the finger can hold without hiding the edge.
function caliper(photo: HTMLImageElement, svg: Element, line: Line, name: string, kind: string) {
  const W = photo.naturalWidth, H = photo.naturalHeight, r = Math.max(W, H) / 60;
  const bars = [el("line", { class: `known under ${kind}` }), el("line", { class: `known ${kind}` })];
  const place = () => {
    for (const l of bars) { l.setAttribute("x1", String(line[0][0])); l.setAttribute("y1", String(line[0][1])); l.setAttribute("x2", String(line[1][0])); l.setAttribute("y2", String(line[1][1])); }
    const turn = (Math.atan2(line[1][1] - line[0][1], line[1][0] - line[0][0]) * 180) / Math.PI;
    dots.forEach((d, i) => d.setAttribute("transform", `translate(${line[i]!.join()}) rotate(${turn + (i ? 0 : 180)})`));
    gap();
  };
  // What lies under the jaw, four times larger, in the corner away from it.
  const near = (i: number) => {
    const [x, y] = line[i]!, size = 132, zoom = (4 * svg.getBoundingClientRect().width) / W;
    closeUp.hidden = false;
    closeUp.style.background = `url(${photo.src}) ${size / 2 - x * zoom}px ${size / 2 - y * zoom}px / ${W * zoom}px ${H * zoom}px no-repeat #17211D`;
    closeUp.classList.toggle("left", x > W / 2);
  };
  const dots = [0, 1].map((i) => {
    const g = el("g", { class: `known-end ${kind}`, tabindex: 0, role: "button", "aria-label": `End ${i + 1} of ${name}. Move it with the arrow keys.` });
    g.append(el("circle", { cx: r * 2.4, r: r * 2.4, fill: "transparent" }),
      ...["ring under", "ring"].flatMap((c) => [el("path", { d: `M0 ${-r}V${r}M0 0H${r * 1.4}`, class: c }), el("circle", { cx: r * 2.4, r, class: c })]));
    let hold: [number, number] = [0, 0];
    const under = (e: Event): [number, number] => { const b = svg.getBoundingClientRect(), p = e as PointerEvent; return [((p.clientX - b.left) / b.width) * W, ((p.clientY - b.top) / b.height) * H]; };
    const move = (x: number, y: number) => { line[i] = [Math.max(0, Math.min(W, x)), Math.max(0, Math.min(H, y))]; set[kind ? "gold" : "white"] = true; place(); near(i); };
    g.addEventListener("focus", () => near(i));
    g.addEventListener("blur", () => { closeUp.hidden = true; });
    g.addEventListener("pointerdown", (e) => { g.setPointerCapture((e as PointerEvent).pointerId); e.preventDefault(); const p = under(e); hold = [line[i]![0] - p[0], line[i]![1] - p[1]]; (g as SVGElement).focus(); });
    g.addEventListener("pointermove", (e) => {
      if (!g.hasPointerCapture((e as PointerEvent).pointerId)) return;
      const p = under(e);
      move(p[0] + hold[0], p[1] + hold[1]);
    });
    g.addEventListener("keydown", (e) => {
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[(e as KeyboardEvent).key];
      if (!d) return;
      e.preventDefault();
      const by = (e as KeyboardEvent).shiftKey ? 10 : 1;
      move(line[i]![0] + d[0]! * by, line[i]![1] + d[1]! * by);
    });
    return g;
  });
  svg.append(...bars, ...dots);
  place();
}

// An outline round each whole joist. It narrows with the gap, as the joist runs away from the camera.
function marks(svg: Element, found: Row, k: number): SVGElement[] {
  const list = found.joists.map(({ ends: [a, b], wide }) => {
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) / long, ny = (b[0] - a[0]) / long, middle = gapAt(found, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
    const side = ([x, y]: Point, s: number) => { const half = (s * wide * Math.min(1.6, Math.max(0.4, gapAt(found, x, y) / middle))) / 2; return `${(x + nx * half) * k},${(y + ny * half) * k}`; };
    return el("polygon", { points: [side(a, 1), side(b, 1), side(b, -1), side(a, -1)].join(" "), class: "joist-mark" }) as SVGElement;
  });
  const inside = el("svg", { width: "100%", height: "100%", class: "inside" }); // nothing is drawn past the photo's edge
  inside.append(...list);
  svg.append(inside);
  return list;
}

function draw(photo: HTMLImageElement, found: Row | null, k: number, sample: Line | null) {
  const W = photo.naturalWidth, H = photo.naturalHeight, svg = el("svg", { viewBox: `0 0 ${W} ${H}`, class: "photo-marks" });
  closeUp.hidden = true;
  stage.replaceChildren(photo, svg, closeUp);
  set = { white: sample !== null, gold: false };
  // Without joists to start from, the calipers wait in the middle.
  ends = [[W * 0.44, H * 0.36], [W * 0.56, H * 0.36]];
  span = [[W * 0.3, H * 0.6], [W * 0.7, H * 0.6]];
  if (found) {
    if (!byHand) marks(svg, found, k).forEach((e, i) => { e.style.animationDelay = `${i * 70}ms`; });
    // The calipers wait on the joist nearest the middle of the photo, at its nearest point.
    const spot = ({ ends: [a, b] }: Row["joists"][number]) => {
      const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.min(0.85, Math.max(0.15, ((W / 2 / k - a[0]) * dx + (H / 2 / k - a[1]) * dy) / (dx * dx + dy * dy)));
      const way = (Math.abs(dy) > Math.abs(dx) ? -dy : dx) < 0 ? -1 : 1, long = Math.hypot(dx, dy) * way; // from left to right, or from top to bottom
      return { x: a[0] + t * dx, y: a[1] + t * dy, nx: -dy / long, ny: dx / long };
    };
    const [j, at] = found.joists.map((j) => [j, spot(j)] as const).sort(([, p], [, q]) => Math.hypot(p.x - W / 2 / k, p.y - H / 2 / k) - Math.hypot(q.x - W / 2 / k, q.y - H / 2 / k))[0]!;
    const off = (d: number, on = 0): Point => [Math.min(W, Math.max(0, (at.x + at.nx * d + at.ny * on) * k)), Math.min(H, Math.max(0, (at.y + at.ny * d - at.nx * on) * k))];
    ends = sample ? [[sample[0][0] * W, sample[0][1] * H], [sample[1][0] * W, sample[1][1] * H]] : [off(-j.wide / 2), off(j.wide / 2)];
    // The gold one sits further along the joist, towards the middle of the photo, so that the two can be told apart and picked up.
    const step = (Math.min(W, H) * 0.24) / k, [px, py] = off(0, step), side = Math.hypot(px - W / 2, py - H / 2) <= Math.hypot(off(0, -step)[0] - W / 2, off(0, -step)[1] - H / 2) ? step : -step;
    const next = gapAt(found, at.x + at.ny * side, at.y - at.nx * side);
    span = [off(0, side), off(next, side)];
  }
  if (byHand) caliper(photo, svg, span, "the gap", "wide");
  if (byHand || found) caliper(photo, svg, ends, "the known length", "");
}

// Marking by hand works on any photo and needs no model.
function mark() {
  const img = stage.querySelector("img");
  if (!img) return;
  turn++; // a reply still on its way is no longer wanted
  const { found, k } = showing ?? { found: null, k: 1 };
  byHand = true;
  showing = { found: null, k: 1 };
  step("done");
  dialog.dataset.by = "hand";
  if (isExample) known.value = "";
  byId("photo-made-up").hidden = true;
  byId("hand-note").textContent = "";
  byId("photo-scale").hidden = byId("photo-use").hidden = false;
  draw(img, found, k, null);
}

// ---- The joist finder

let turn = 0, answer: ((r: Extract<Seen, { type: "seen" }>) => void) | null = null;
function startFinder(): Worker {
  const w = new Worker(new URL("./joists.worker.ts", import.meta.url), { type: "module" });
  let loaded = false;
  const fail = (why: "network" | "device") => {
    w.terminate();
    if (finder === w) finder = null;
    if (dialog.dataset.step === "live") { stopCamera(); step("start"); }
    if (dialog.dataset.step === "busy") { mark(); byId("hand-note").textContent = "The model didn't load, so mark this one yourself."; return; }
    note.textContent = why === "network" ? "The model didn't load. Check the connection and try again." : "This device can't run the model. Choose a photo and mark it yourself.";
  };
  w.onerror = () => fail("device");
  w.onmessage = ({ data: r }: MessageEvent<Seen>) => {
    if (r.type === "failed") fail(r.why);
    else if (r.type === "loading") { const tell = `Loading the AI, ${Math.floor(r.share * 100)}%. Only the first time.`; byId("photo-busy").textContent = tell; if (!loaded) byId("photo-live").textContent = tell; }
    else if (r.type === "ready") { loaded = true; byId("photo-busy").textContent = "Looking for joists, on this device…"; }
    else if (r.id === turn) answer?.(r);
  };
  return w;
}
function look(photo: ImageBitmap, then: (r: Extract<Seen, { type: "seen" }>) => void) {
  answer = then;
  finder ??= startFinder();
  finder.postMessage({ id: ++turn, photo } satisfies Look, [photo]);
}

async function read(file: Blob, sample: boolean) {
  isExample = sample;
  let photo: ImageBitmap;
  const small = async () => { // phone photos are huge. 1280 pixels is plenty.
    const full = await createImageBitmap(file, { imageOrientation: "from-image" }), k = Math.min(1, 1280 / Math.max(full.width, full.height));
    const canvas = h("canvas", {});
    canvas.width = Math.round(full.width * k); canvas.height = Math.round(full.height * k);
    canvas.getContext("2d")!.drawImage(full, 0, 0, canvas.width, canvas.height);
    full.close();
    return canvas;
  };
  const img = new Image();
  try {
    const canvas = await small();
    photo = await createImageBitmap(canvas);
    if (url) URL.revokeObjectURL(url);
    url = URL.createObjectURL(await new Promise<Blob>((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error())), "image/jpeg", 0.9)));
    img.src = url;
    img.alt = sample ? "Example: the joists of a church porch in Rovigo, Italy" : "Your photo";
    await img.decode();
  } catch { step("start"); note.textContent = "This file isn't a photo the browser can open."; return; }
  showing = null; byHand = false; delete dialog.dataset.by;
  stage.replaceChildren(img);
  resetWood();
  step("busy");
  look(photo, (r) => {
    const { found } = r, k = img.naturalWidth / r.width;
    showing = { found, k };
    if (sample) known.value = say.show(SAMPLE.mm, false, ask!.units);
    byId("photo-made-up").hidden = !sample || !found;
    draw(img, found, k, sample ? SAMPLE.ends : null);
    addView(mapPicture(r));
    byId("photo-found").textContent = found ? `${found.joists.length} joists marked. Are they all joists?`
      : "No even row of joists found. Try again from right under them, with four or more in the picture. Or mark it yourself.";
    byId("photo-scale").hidden = byId("photo-use").hidden = !found;
    step("done");
    dialog.dataset.ms = String(Math.round(r.ms));
    gap();
  });
}

// ---- The live camera: the same model, over and over, on what the camera sees

let stream: MediaStream | null = null;
const video = h("video", { playsinline: true, "aria-label": "The camera" });
video.muted = true;
function stopCamera() { stream?.getTracks().forEach((t) => t.stop()); stream = null; video.srcObject = null; turn++; }
async function openCamera() {
  note.textContent = "";
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1280 } } });
    video.srcObject = stream;
    await video.play();
  } catch { stopCamera(); note.textContent = "The camera didn't open. Allow it in the browser, or choose a photo."; return; }
  if (!dialog.open) return stopCamera();
  const mine = stream, W = video.videoWidth, H = video.videoHeight, svg = el("svg", { viewBox: `0 0 ${W} ${H}`, class: "photo-marks live" }), says = byId("photo-live");
  stage.replaceChildren(video, svg);
  if (!/^Loading/.test(says.textContent ?? "")) says.textContent = "Starting…";
  step("live");
  const next = async () => {
    if (stream !== mine) return;
    look(await createImageBitmap(video), (r) => {
      if (stream !== mine) return;
      svg.replaceChildren();
      if (r.found) marks(svg, r.found, W / r.width);
      says.textContent = r.found ? `${r.found.joists.length} joists. Hold still and take the photo.` : "Point it straight up at the joists.";
      setTimeout(() => void next(), Math.max(80, r.ms)); // rest as long as it worked, so the phone stays cool
    });
  };
  void next();
}
async function takePhoto() {
  const c = h("canvas", { width: video.videoWidth, height: video.videoHeight });
  c.getContext("2d")!.drawImage(video, 0, 0);
  stopCamera();
  const shot = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/jpeg", 0.92));
  if (shot) await read(shot, false);
}

// ---- Is it wood? A second model, only when someone asks

function resetWood() { byId("photo-wood").textContent = ""; byId("wood-ask").hidden = false; bar.hidden = byId("photo-is-wood").hidden = true; }
async function askWood() {
  const img = stage.querySelector("img"), tell = byId("photo-wood");
  if (!img) return;
  byId("wood-ask").hidden = true; bar.hidden = false; bar.value = 0;
  tell.textContent = "Loading the second model…";
  const src = img.src, still = () => stage.querySelector("img")?.src === src;
  const fail = (why: "network" | "device") => { judge?.terminate(); judge = null; if (still()) { resetWood(); tell.textContent = why === "network" ? "It didn't load. Check the connection." : "This device can't run it. Trust your eyes."; } };
  judge ??= new Worker(new URL("./look.worker.ts", import.meta.url), { type: "module" });
  judge.onerror = () => fail("device");
  judge.onmessage = ({ data: r }: MessageEvent<Reply>) => {
    if (r.type === "failed") return fail(r.why);
    if (!still()) return;
    if (r.type === "progress") { bar.value = r.share; tell.textContent = r.share < 1 ? `Loading the second model, ${Math.floor(r.share * 100)}%.` : "Starting it…"; }
    else if (r.type === "reading") { bar.removeAttribute("value"); tell.textContent = "Looking, on this device…"; }
    else {
      const share = `${Math.round(r.wood * 100)}%`;
      bar.hidden = true;
      tell.textContent = r.wood >= 0.5 ? `Looks like wood (${share} sure).` : `Doesn't look like wood to the model (${share}). It misses some, so trust your eyes.`;
      byId("photo-is-wood").hidden = isExample && !ask?.example;
    }
  };
  const photo = await createImageBitmap(img);
  judge.postMessage(photo, [photo]);
}

byId("photo-pick").addEventListener("click", () => picker.click());
byId("photo-again").addEventListener("click", () => { showing = null; step("start"); });
byId("photo-sample").addEventListener("click", async () => { note.textContent = ""; await read(await (await fetch(example)).blob(), true); });
byId("photo-camera").hidden = !navigator.mediaDevices?.getUserMedia;
byId("photo-camera").addEventListener("click", () => void openCamera());
byId("photo-take").addEventListener("click", () => void takePhoto());
byId("photo-stop").addEventListener("click", () => { stopCamera(); step("start"); });
byId("wood-ask").addEventListener("click", () => void askWood());
dialog.addEventListener("close", () => { if (stream) { stopCamera(); step("start"); } });
picker.addEventListener("change", () => { const f = picker.files?.[0]; picker.value = ""; note.textContent = ""; if (f) void read(f, false); });
known.addEventListener("input", gap);
byId("photo-card").addEventListener("click", () => { known.value = say.show(CARD, false, ask!.units); gap(); });
byId("photo-use").addEventListener("click", () => { const apart = gap(); if (apart) { ask!.use({ apart, wood: true, by: byHand ? "hand" : "ai" }); dialog.close(); } });
byId("photo-is-wood").addEventListener("click", () => { ask!.use({ wood: true }); dialog.close(); });
for (const id of ["photo-skip", "photo-hand"]) byId(id).addEventListener("click", mark);
byId("photo-close").addEventListener("click", () => dialog.close());
// Another building: forget the photo.
export function forgetPhoto() { showing = null; stage.replaceChildren(); if (url) URL.revokeObjectURL(url); url = ""; }
