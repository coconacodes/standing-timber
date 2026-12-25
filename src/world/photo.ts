import { byId, h } from "../ui/dom";
import example from "./example-ceiling.jpg";
import saved from "./example-reading.json";
import { findJoists, gapAt, type Found } from "./joists";
import type { Reply } from "./look.worker";
import { LOOSE } from "./survey";
import * as say from "./units";

const CARD = 85.6; // mm, the long side of every bank card (ISO/IEC 7810)
// The two edges of one joist in the example photo, as shares of its sides. Nobody measured it: the size is made up.
const SAMPLE = { mm: 140, ends: [[0.581, 0.192], [0.572, 0.224]] as [[number, number], [number, number]] };
const NS = "http://www.w3.org/2000/svg";

type Ask = { wide: number | null; units: say.Units; example: boolean; // the open building is the example, so the example photo may fill it in
  use(got: { apart?: number; wood?: true }): void };
let ask: Ask | null = null, worker: Worker | null = null, url = "", showing: { found: Found | null; k: number } | null = null, isExample = false;
let ends: [[number, number], [number, number]] = [[0, 0], [0, 0]]; // the two ends of the known length, in photo pixels

const dialog = byId<HTMLDialogElement>("photo"), stage = byId("photo-stage"), note = byId("photo-note"), picker = byId<HTMLInputElement>("photo-file");
const known = byId<HTMLInputElement>("photo-known"), bar = byId<HTMLProgressElement>("photo-bar"), out = byId("photo-out");

const step = (name: "start" | "busy" | "done") => { dialog.dataset.step = name; };

export function openPhoto(next: Ask) {
  ask = next;
  byId("photo-unit").textContent = say.unit(false, ask.units);
  known.value = say.show(ask.wide, false, ask.units);
  if (!showing) step("start");
  gap();
  dialog.showModal();
}

// Where the white line sits, measured along the line across the joists.
function along(): number {
  const { found, k } = showing!, img = stage.querySelector("img")!, x = (ends[0][0] + ends[1][0]) / 2 - img.naturalWidth / 2, y = (ends[0][1] + ends[1][1]) / 2 - img.naturalHeight / 2;
  return (x * Math.cos(found!.angle) + y * Math.sin(found!.angle)) / k;
}
function gap(): number | null {
  const found = showing?.found, mm = ask && say.read(known.value, false, ask.units);
  const long = Math.hypot(ends[0][0] - ends[1][0], ends[0][1] - ends[1][1]);
  const apart = found && mm && mm >= 5 && long > 2 ? (gapAt(found, along()) * showing!.k * mm) / long : null;
  const even = (mm: number) => (u === "metric" ? Math.round(mm / 10) * 10 : mm), u = ask?.units ?? "metric";
  const good = apart !== null && apart >= 150 && apart <= 3000;
  out.textContent = !found ? "" : long <= 2 ? "Drag the two ends of the caliper apart." : apart === null ? "Type how far apart the two ends are." : good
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
function draw(photo: HTMLImageElement, found: Found | null, k: number, set: typeof SAMPLE.ends | null) {
  const W = photo.naturalWidth, H = photo.naturalHeight, r = Math.max(W, H) / 60;
  const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, class: "photo-marks" });
  if (found) {
    const c = Math.cos(found.angle), s = Math.sin(found.angle), half = Math.min(W, H) * 0.11, shift = found.shift * k;
    const at = (along: number, across: number): [number, number] => [W / 2 + along * k * c - across * s, H / 2 + along * k * s + across * c];
    found.stripes.forEach((st, i) => {
      const p = [at(st.from, shift - half), at(st.to, shift - half), at(st.to, shift + half), at(st.from, shift + half)];
      const e = el("polygon", { points: p.map((q) => q.join()).join(" "), class: "joist-mark" });
      (e as SVGElement).style.animationDelay = `${i * 70}ms`;
      svg.append(e);
    });
    const mid = found.stripes[found.stripes.length >> 1]!;
    ends = set ? [[set[0][0] * W, set[0][1] * H], [set[1][0] * W, set[1][1] * H]] : [at(mid.from, shift), at(mid.to, shift)];
    const line = [el("line", { class: "known under" }), el("line", { class: "known" })];
    const place = () => {
      for (const l of line) { l.setAttribute("x1", String(ends[0][0])); l.setAttribute("y1", String(ends[0][1])); l.setAttribute("x2", String(ends[1][0])); l.setAttribute("y2", String(ends[1][1])); }
      const turn = (Math.atan2(ends[1][1] - ends[0][1], ends[1][0] - ends[0][0]) * 180) / Math.PI;
      dots.forEach((d, i) => d.setAttribute("transform", `translate(${ends[i]!.join()}) rotate(${turn + (i ? 0 : 180)})`));
      gap();
    };
    // What lies under the finger, four times larger, in the corner away from it.
    const near = (i: number) => {
      const [x, y] = ends[i]!, size = 132, zoom = (4 * svg.getBoundingClientRect().width) / W;
      closeUp.hidden = false;
      closeUp.style.background = `url(${photo.src}) ${size / 2 - x * zoom}px ${size / 2 - y * zoom}px / ${W * zoom}px ${H * zoom}px no-repeat #17211D`;
      closeUp.classList.toggle("left", x > W / 2);
    };
    const dots = [0, 1].map((i) => {
      const g = el("g", { class: "known-end", tabindex: 0, role: "button", "aria-label": `End ${i + 1} of the known length. Move it with the arrow keys.` });
      // Like a caliper: a jaw at the edge, and a grip outside it that the finger can hold without hiding the edge.
      const jaw = `M0 ${-r}V${r}M0 0H${r * 1.4}`;
      g.append(el("circle", { cx: r * 2.4, r: r * 2.4, fill: "transparent" }), ...["ring under", "ring"].flatMap((c) => [el("path", { d: jaw, class: c }), el("circle", { cx: r * 2.4, r, class: c })]));
      let hold: [number, number] = [0, 0];
      const under = (e: Event): [number, number] => { const b = svg.getBoundingClientRect(), p = e as PointerEvent; return [((p.clientX - b.left) / b.width) * W, ((p.clientY - b.top) / b.height) * H]; };
      const move = (x: number, y: number) => { ends[i] = [Math.max(0, Math.min(W, x)), Math.max(0, Math.min(H, y))]; place(); near(i); };
      g.addEventListener("focus", () => near(i));
      g.addEventListener("blur", () => { closeUp.hidden = true; });
      g.addEventListener("pointerdown", (e) => { g.setPointerCapture((e as PointerEvent).pointerId); e.preventDefault(); const p = under(e); hold = [ends[i]![0] - p[0], ends[i]![1] - p[1]]; (g as SVGElement).focus(); });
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
        move(ends[i]![0] + d[0]! * by, ends[i]![1] + d[1]! * by);
      });
      return g;
    });
    svg.append(...line, ...dots);
    place();
  }
  closeUp.hidden = true;
  stage.replaceChildren(photo, svg, closeUp);
}

function verdict(r: { wood: number }, found: Found | null) {
  const share = `${Math.round(r.wood * 100)}%`, wood = r.wood >= 0.5;
  byId("photo-wood").textContent = wood ? `Looks like wood (${share} sure).` : `Doesn't look like wood to the model (${share}). It misses some, so trust your eyes.`;
  byId("photo-is-wood").hidden = isExample && !ask?.example;
  byId("photo-found").textContent = found ? `${found.stripes.length} joists marked. Are the green boxes on joists?`
    : "No even row of joists found. Stand right under them, point the camera straight up, and get four or more in the picture.";
  byId("photo-scale").hidden = !found;
  byId("photo-use").hidden = !found;
}

// The example opens at once, with what the same two models said about it before. live runs them again here.
async function read(file: Blob, sample: boolean, live = !sample) {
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
  showing = null;
  stage.replaceChildren(img);
  const show = (r: { wood: number; width: number }, found: Found | null) => {
    const k = img.naturalWidth / r.width;
    showing = { found, k };
    if (sample) known.value = say.show(SAMPLE.mm, false, ask!.units);
    byId("photo-made-up").hidden = !sample;
    byId("photo-saved").hidden = live;
    draw(img, found, k, sample ? SAMPLE.ends : null);
    verdict(r, found);
    step("done");
    gap();
  };
  if (!live) return show(saved, saved.found as Found);
  step("busy");
  bar.value = 0;
  byId("photo-busy").textContent = "Loading the models…";
  worker ??= new Worker(new URL("./look.worker.ts", import.meta.url), { type: "module" });
  worker.onerror = () => fail("device");
  worker.onmessage = ({ data: r }: MessageEvent<Reply>) => {
    if (r.type === "progress") { bar.value = r.share; byId("photo-busy").textContent = r.share < 1 ? `Loading the models, ${Math.floor(r.share * 100)}%. Only the first time.` : "Starting the models…"; }
    else if (r.type === "reading") { bar.removeAttribute("value"); byId("photo-busy").textContent = "Looking at your photo, on this device…"; }
    else if (r.type === "failed") fail(r.why);
    else {
      show(r, findJoists(r.depth, r.width, r.height));
      dialog.dataset.ms = String(Math.round(r.ms));
    }
  };
  worker.postMessage(photo, [photo]);
}
function fail(why: "network" | "device") {
  worker?.terminate();
  worker = null;
  step("start");
  note.textContent = why === "network" ? "The model didn't load. Check the connection and try again." : "This device can't run the model. Measuring by tape works just as well.";
}

byId("photo-pick").addEventListener("click", () => picker.click());
byId("photo-again").addEventListener("click", () => { showing = null; step("start"); });
const sample = async (live: boolean) => read(await (await fetch(example)).blob(), true, live);
byId("photo-sample").addEventListener("click", () => void sample(false));
byId("photo-live").addEventListener("click", () => void sample(true));
picker.addEventListener("change", () => { const f = picker.files?.[0]; picker.value = ""; note.textContent = ""; if (f) void read(f, false); });
known.addEventListener("input", gap);
byId("photo-card").addEventListener("click", () => { known.value = say.show(CARD, false, ask!.units); gap(); });
byId("photo-use").addEventListener("click", () => { const apart = gap(); if (apart) { ask!.use({ apart, wood: true }); dialog.close(); } });
byId("photo-is-wood").addEventListener("click", () => { ask!.use({ wood: true }); dialog.close(); });
byId("photo-close").addEventListener("click", () => dialog.close());
// Another building: forget the photo.
export function forgetPhoto() { showing = null; stage.replaceChildren(); if (url) URL.revokeObjectURL(url); url = ""; }
