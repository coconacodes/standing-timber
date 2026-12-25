import qrcode from "qrcode-generator";
import { today } from "../data/load";
import { DURATION } from "../scene/building";
import { createViewer } from "../scene/viewer";
import { byId, h } from "../ui/dom";
import { mailLink } from "../ui/message";
import { fullDate, number, shortDate } from "../ui/words";
import { CITIES, notices, type City, type Notice } from "./cities";
import example from "./example.json";
import { around as readAround, contains, findPlace, nearby, type Outline, type Place, type Taker } from "./map";
import { pack, unpack, type Passport, type Site } from "./passport";
import { forgetPhoto, openPhoto } from "./photo";
import { area, follow, settle, square, type Plan, type Ring } from "./shape";
import { drawnTrees, frameStage, size } from "./stage";
import { LEAST, LIMITS, MOST, pieces, SPAN, work, type Result, type Survey } from "./survey";
import * as say from "./units";

type Open = {
  site: Site; survey: Survey; plan: Plan; result: Result;
  first: number; // the high end before anyone measured, so the bar can show the range shrinking
  notice: { city: City; date: string } | null;
  around: Outline[]; from: "map" | "example" | "link" | "size"; on: string;
  need: number; takers: Taker[] | null;
};
let now: Open | null = null;
const home = /-([A-Z]{2})\b/.exec(navigator.language)?.[1] ?? "";
let units = say.usual(home);

const still = matchMedia("(prefers-reduced-motion: reduce)");
const view = byId("view"), body = byId("sheet-body"), answer = byId("answer");

// ---- The drawing

const VIEWS = [["building", 0], ["beams", 2.8], ["trees", DURATION]] as const;
const span = (r: { low: number; high: number }) => {
  const low = number(say.rough(r.low)), high = number(say.rough(r.high));
  return low === high ? high : r.low ? `${low} to ${high}` : `up to ${high}`;
};

function words(t: number): [string, string] {
  if (!now) return ["", ""];
  const r = now.result;
  if (now.survey.wood === false) return ["No wooden floors", now.site.name];
  if (t >= 5.33) {
    const all = drawnTrees(r.trees.drawn) === r.trees.drawn;
    return [`${span(r.trees)} trees`, all ? `the picture shows ${number(r.trees.drawn)}, the middle` : `the picture shows only ${number(drawnTrees(r.trees.drawn))}`];
  }
  if (t >= 0.7) return [`${span(r.joists)} joists`, r.measured === 3 ? now.survey.photo ? "laid out from your tape and photo" : "laid out from your measurements" : "a guess until you measure one"];
  return [now.site.name, now.site.place];
}
const viewer = createViewer(view, {
  time(t) {
    byId<HTMLInputElement>("scrub").value = String(t);
    for (const [name, at] of VIEWS) byId(`view-${name}`).setAttribute("aria-pressed", String(Math.abs(at - t) < 0.01));
    [byId("counter").textContent, byId("counter-note").textContent] = words(t);
  },
  pick() {}, hover() {},
});
Object.defineProperty(window, "__st", { get: () => viewer?.now }); // read by the browser tests
byId("no-3d").hidden = viewer !== null;
for (const [name, at] of VIEWS) byId(`view-${name}`).addEventListener("click", () => viewer?.show(at));
byId("scrub").addEventListener("input", (e) => viewer?.show(Number((e.target as HTMLInputElement).value)));
byId("replay").addEventListener("click", () => viewer?.play());
byId("replay").hidden = still.matches;
new ResizeObserver(() => viewer?.inset(innerWidth < 600
  ? { top: 44, right: 0, bottom: 44 }
  : innerWidth < 900 ? { top: 84, right: 0, bottom: 100 }
  : { top: 0, right: view.clientWidth > 660 ? 376 : 0, bottom: 0 })).observe(view);

let shown = "";
function draw(at?: number) {
  if (!now || !viewer) return;
  const { plan, survey: s, result: r, site, around } = now, none = s.wood === false;
  const own = around.find((o) => o.site.osm === site.osm);
  const near = own ? around.filter((o) => o !== own).map((o) => o.at.map((r) => follow(plan, r.map(([x, y]) => [x - own.mid[0], y - own.mid[1]])))) : [];
  const frame = {
    near,
    id: site.osm || site.name, plan, rows: r.rows, levels: s.levels, storeys: Math.min(40, site.levels ?? s.levels), trees: r.trees.drawn,
    wide: s.wide ?? (LEAST.wide + MOST.wide) / 2, deep: s.deep ?? (LEAST.deep + MOST.deep) / 2,
  };
  const id = JSON.stringify([frame.id, near.length, plan.width, plan.depth, s, r.trees.drawn]);
  if (id === shown && at === undefined) return;
  shown = id;
  viewer.openStage(id, size(frame), () => frameStage(frame), none ? 0 : at ?? viewer.now.t);
  byId("player").hidden = none; // only the outside to show
}

// ---- Opening a building

const LARGEST = 20_000; // square metres. Past this it is a station or a mall, and the drawing means nothing.

function start(site: Site, from: Open["from"], more: Partial<Pick<Open, "survey" | "around" | "notice" | "on">> = {}): string {
  const plan = square(site.rings), ground = area(plan.rings);
  if (!(ground >= 12) || ground > LARGEST) return "That outline is too small or too large for this page to draw.";
  const survey = more.survey ?? { wood: null, photo: false, levels: Math.min(12, site.levels ?? 2), span: SPAN, wide: null, deep: null, apart: null };
  now = {
    site, survey, plan, from, result: work(plan, survey), notice: more.notice ?? null, around: more.around ?? [],
    first: work(plan, { ...survey, wide: null, deep: null, apart: null }).cubic.high, on: more.on ?? today(), need: units === "metric" ? 2.4 : 2.4384, takers: null,
  };
  forgetPhoto();
  if (site.country) setUnits(say.usual(site.country));
  if (from !== "link" && location.hash) history.replaceState(null, "", location.pathname + location.search);
  render();
  const play = viewer !== null && !still.matches && survey.wood !== false;
  draw(play ? 0 : DURATION);
  if (play) viewer!.play();
  byId("live").textContent = `${site.name}. ${headline(now)}`;
  if (from !== "example") body.scrollTop = 0;
  return "";
}

function setUnits(next: say.Units) {
  units = next;
  for (const el of document.querySelectorAll<HTMLElement>("[data-unit]")) el.textContent = say.unit(el.dataset.unit === "big", units);
}

const headline = (n: Open) => (n.survey.wood === false ? "No wooden floors." : `${span(n.result.trees)} trees${n.survey.wood || n.result.measured ? "" : ", if its floors are wood"}.`);

// Works everything out again after a change. The boxes stay as they are, so typing is never interrupted.
let soon = 0;
function change(next: Partial<Survey>) {
  if (!now) return;
  const was = now.survey.wood;
  now.survey = { ...now.survey, ...next };
  if (now.survey.wide ?? now.survey.deep ?? now.survey.apart) now.survey.wood = next.wood === false ? false : true; // you can't measure what isn't there
  if (now.survey.wood === false) Object.assign(now.survey, { wide: null, deep: null, apart: null });
  if (now.survey.apart === null) now.survey.photo = false;
  now.result = work(now.plan, now.survey);
  now.first = Math.max(now.result.cubic.high, work(now.plan, { ...now.survey, wide: null, deep: null, apart: null }).cubic.high);
  now.on = today();
  numbers();
  clearTimeout(soon);
  soon = window.setTimeout(() => {
    draw(was === false && now?.survey.wood !== false ? DURATION : undefined);
    if (now) byId("live").textContent = headline(now);
  }, 350);
}

// ---- The notice

const slot = (id: string, ...children: (Node | string)[]) => document.getElementById(id)?.replaceChildren(...children);

function numbers() {
  if (!now) return;
  const { result: r, survey: s, first, need } = now;
  slot("big-number", span(r.trees));
  for (const b of document.querySelectorAll(".pick button")) b.setAttribute("aria-pressed", String(b.id === `wood-${s.wood}`));
  const none = s.wood === false;
  for (const el of document.querySelectorAll<HTMLElement>("[data-wood]")) el.hidden = none;
  slot("range", none ? "No joists to save. The roof, stairs and doors may still be worth a look." : `${say.wood(r.cubic.low, r.cubic.high, units)} of joists, ${say.run(r.running.low, r.running.high, units)} end to end.`);
  const band = document.querySelector<HTMLElement>(".band i");
  if (band && first) {
    band.style.left = `${(r.cubic.low / first) * 100}%`;
    band.style.width = `${((r.cubic.high - r.cubic.low) / first) * 100}%`;
  }
  slot("band-note", none ? "" : [s.wood ? "Wooden floors, but nobody has measured a beam. Still a wide guess." : "Nobody has looked inside. There may be no wood at all.", "One of three measured. The range is shrinking.",
    "Two of three measured. One to go.", s.photo ? "The gap came from a photo, so it stays a little wide. A tape makes it exact." : "Measured. What's left is stairs, chimneys and earlier work."][r.measured]!);
  const top = r.lengths.slice(0, 5), rest = r.lengths.slice(5).reduce((n, l) => n + l.count, 0);
  slot("lengths",
    ...top.map((l) => h("tr", {}, h("td", {}, say.long(l.metres, units)), h("td", {}, `up to ${number(l.count)}`))),
    ...(rest ? [h("tr", {}, h("td", {}, "Shorter"), h("td", {}, `up to ${number(rest)}`))] : []));
  const p = pieces(r, need);
  slot("fits", p.high ? `${span(p)} pieces` : "None that long");
  slot("section", s.wide && s.deep ? `Each about ${say.small(s.wide, units)} × ${say.small(s.deep, units)}.` : "Measure a beam to know how thick they are.");
  const text = document.getElementById("message") as HTMLTextAreaElement | null;
  if (text && !text.dataset.edited) text.value = message();
  mailTo();
}
const mailTo = () => {
  const text = document.getElementById("message") as HTMLTextAreaElement | null;
  document.getElementById("mail")?.setAttribute("href", mailLink(text?.value ?? ""));
};

function link(): string {
  const { site, survey, on } = now!;
  return `${location.origin}${location.pathname}#b=${pack({ site: { ...site, name: called(now!) }, survey, on })}`;
}
const measuredWords = (s: Survey) => (s.wide && s.deep && s.apart
  ? `One beam was measured: ${say.small(s.wide, units)} × ${say.small(s.deep, units)}, set ${s.photo ? "about " : ""}${say.small(s.apart, units)} apart.${s.photo ? s.photo === "ai" ? " The gap was read from a photo by an AI model." : " The gap was marked by hand on a photo." : ""}`
  : "Nobody has measured the beams yet, so this is a rough guess.");
const comingDown = (n: Open) => (n.notice
  ? n.notice.city.says === "applied" ? `Someone applied to demolish it on ${fullDate(n.notice.date)}` : `${n.notice.city.name} issued a demolition permit for it on ${fullDate(n.notice.date)}`
  : "");

// Nobody has measured the example, so whatever leaves the page says that it is one.
function called(n: Open) { return n.from === "example" ? `Example: ${n.site.name}` : n.site.name; }

function message(): string {
  const n = now!, { site, survey, result: r } = n;
  const where = [called(n), site.place].filter(Boolean).join(", "), down = comingDown(n);
  return `Subject: Old beams at ${called(n)}

Hello,

Would you want old beams from ${where}?${down ? ` ${down}, so there may be little time.` : ""}

${survey.wood ? "There" : "If its floors are wood, there"} are likely ${span(r.joists)} joists: ${say.wood(r.cubic.low, r.cubic.high, units)}. The longest are about ${say.long(r.lengths[0]?.metres ?? 0, units)}. ${measuredWords(survey)}

The sizes and lengths are here:
${link()}

The owner has to agree before anyone goes in or takes anything.

Thank you,
[Your name]`;
}

let toasting = 0;
function toast(text: string) {
  const el = byId("toast");
  el.textContent = text;
  el.classList.add("up");
  clearTimeout(toasting);
  toasting = window.setTimeout(() => { el.classList.remove("up"); el.textContent = ""; }, 2400);
}
async function copy(text: string, done: string) {
  try { await navigator.clipboard.writeText(text); toast(done); } catch { toast("This browser blocked copying"); }
}
function save(data: Blob, name: string) {
  const url = URL.createObjectURL(data);
  h("a", { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
const file = (end: string) => `standing-timber-${now!.site.name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "building"}.${end}`;

// One line for each length. A cell that starts like a formula is made plain, so a spreadsheet never runs it.
function csv(): string {
  const { result: r, survey: s, site } = now!;
  const cell = (v: string | number) => { const t = String(v), safe = typeof v === "string" && /^[=+\-@\t]/.test(t) ? `'${t}` : t; return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe; };
  return [["Building", "Length in metres", "Joists, at most", "Width in mm", "Depth in mm", "Gap between centres in mm"],
    ...r.lengths.map((l) => [site.name, l.metres, l.count, s.wide ? Math.round(s.wide) : "not measured", s.deep ? Math.round(s.deep) : "not measured", s.apart ? Math.round(s.apart) : "not measured"])]
    .map((row) => row.map(cell).join(",")).join("\r\n");
}

const NS = "http://www.w3.org/2000/svg";
const svg = (tag: string, props: Record<string, string>, ...children: Node[]) => {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(props)) el.setAttribute(k, v);
  el.append(...children);
  return el;
};
const path = (rings: Ring[]) => rings.map((r) => `M${r.map(([x, y]) => `${x.toFixed(1)} ${(-y).toFixed(1)}`).join("L")}Z`).join("");

// The outlines around the place, north up. Tapping one switches to it.
function plan(n: Open): Element {
  const el = svg("svg", { class: "plan", viewBox: "-55 -32 110 64", preserveAspectRatio: "xMidYMid slice", role: "group", "aria-label": "Buildings on the map here" });
  n.around.forEach((o, i) => {
    const on = o.site.osm === n.site.osm, name = o.site.name || `Building ${i + 1}, ${Math.round(o.metres)} metres away`;
    const p = svg("path", { d: path(o.at), "fill-rule": "evenodd", tabindex: "0", role: "button", "aria-pressed": String(on), "aria-label": name });
    const title = svg("title", {}); title.textContent = name; p.append(title);
    const pick = () => {
      if (o.site.osm === now?.site.osm) return;
      const problem = start({ ...o.site, name: o.site.name || `Building near ${lastPlace}` }, "map", { around: n.around });
      if (problem) toast(problem); else document.querySelector<SVGElement>('.plan [aria-pressed="true"]')?.focus();
    };
    p.addEventListener("click", pick);
    p.addEventListener("keydown", (e) => { if (["Enter", " "].includes((e as KeyboardEvent).key)) { e.preventDefault(); pick(); } });
    el.append(p);
  });
  return el;
}

const icon = () => svg("svg", { viewBox: "0 0 24 24", class: "icon", "aria-hidden": "true" }, svg("path", { d: "M3 7h4l2-3h6l2 3h4v13H3zM12 9.5a4 4 0 1 0 0 8 4 4 0 0 0 0-8z", fill: "none", stroke: "currentColor", "stroke-width": "2" }));

// Two joists seen from the end, with the three things to measure.
function sketch(): Element {
  const wood = (x: number) => svg("rect", { x: String(x), y: "20", width: "20", height: "44", fill: "#C08A52", stroke: "#8A5220" });
  const line = (d: string) => svg("path", { d, stroke: "#17211D", fill: "none", "stroke-width": "1.2" });
  const text = (x: number, y: number, t: string) => { const e = svg("text", { x: String(x), y: String(y), "font-size": "12", "font-weight": "600", fill: "#17211D" }); e.textContent = t; return e; };
  return svg("svg", { class: "sketch", viewBox: "0 0 296 84", "aria-hidden": "true" },
    svg("rect", { x: "20", y: "12", width: "256", height: "8", fill: "#E6D3BC", stroke: "#8A5220" }), wood(70), wood(200),
    line("M58 20V64M54 20H62M54 64H62"), text(18, 46, "Depth"), line("M70 70H90M70 66V74M90 66V74"), text(62, 83, "Width"),
    line("M80 42H210M80 38V46M210 38V46"), text(133, 37, "Gap"));
}

function box(key: keyof typeof LIMITS, name: string): HTMLElement {
  const big = key === "span", plain = key === "levels", value = now!.survey[key];
  const input = h("input", { id: `m-${key}`, inputmode: plain ? "numeric" : "decimal", autocomplete: "off", "aria-describedby": "tape-problem" });
  input.value = plain ? String(value) : say.show(value, big, units);
  input.addEventListener("input", () => {
    const empty = !input.value.trim(), typed = plain ? Number(input.value) : say.read(input.value, big, units);
    const [low, high] = LIMITS[key], good = typed !== null && Number.isFinite(typed) && typed >= low && typed <= high && (!plain || Number.isInteger(typed));
    const optional = !plain && !big;
    input.setAttribute("aria-invalid", String(!good && !(empty && optional)));
    const limit = (v: number) => (plain ? String(v) : big ? say.long(v, units) : say.small(v, units));
    slot("tape-problem", good || (empty && optional) ? "" : `${name} should be between ${limit(low)} and ${limit(high)}.`);
    const typedGap: Partial<Survey> = key === "apart" ? { photo: false } : {}; // a tape beats a photo
    if (good) change({ [key]: typed, ...typedGap }); else if (empty && optional) change({ [key]: null, ...typedGap });
  });
  return h("div", {}, h("label", { for: `m-${key}` }, plain ? name : `${name} (${say.unit(big, units)})`), input);
}

function takersList(list: Taker[] | null): Node[] {
  if (!list) return [];
  if (!list.length) return [h("p", {}, "The map shows none within 15 km. Try a local builder, a carving or furniture class, or a neighbourhood group.")];
  return [
    h("ul", { class: "takers" }, ...list.map((t) => h("li", {}, h("b", {}, t.name),
      `${t.kind}, ${t.metres < 950 ? `${Math.max(50, Math.round(t.metres / 50) * 50)} metres` : `${(t.metres / 1000).toFixed(1)} km`} away. `,
      h("a", { href: t.site || t.map, target: "_blank", rel: "noreferrer noopener" }, t.site ? "Website" : "On the map")))),
    h("p", { class: "hint" }, "From OpenStreetMap. Nobody has asked them, and they may not take old wood. Look them up before you write."),
  ];
}

function render() {
  const n = now!, { site, survey, notice } = n;
  const ground = area(n.plan.rings), down = comingDown(n);
  const facts = [site.place, `${say.floor(ground, units)} footprint`, site.levels ? `${site.levels} ${site.levels === 1 ? "floor" : "floors"}` : "", site.built ? `built ${site.built}` : ""].filter(Boolean).join(" · ");
  const text = h("textarea", { id: "message", rows: 6, spellcheck: "false" });
  text.addEventListener("input", () => { text.dataset.edited = "yes"; mailTo(); });
  const need = h("input", { id: "need", inputmode: "decimal", autocomplete: "off" });
  need.value = say.show(n.need, true, units);
  need.addEventListener("input", () => {
    const typed = say.read(need.value, true, units), good = typed !== null && typed >= 0.1 && typed <= 15;
    need.setAttribute("aria-invalid", String(!good));
    if (good) { n.need = typed; numbers(); } else slot("fits", "Type a length");
  });
  const where = h("div", { id: "takers" }, ...takersList(n.takers));
  const look = h("button", { type: "button", class: "button wide-button", click: async () => {
    look.disabled = true; look.textContent = "Looking…";
    try {
      n.takers = await nearby(site.lat!, site.lon!);
      if (now === n) { slot("takers", ...takersList(n.takers)); look.hidden = true; }
    } catch {
      if (now === n) { slot("takers", h("p", {}, "The map is busy. Try again in a minute.")); look.disabled = false; look.textContent = "Try again"; }
    }
  } }, "Find who nearby may want it");
  look.hidden = n.takers !== null;

  let steps = 0;
  const step = (title: string, wood = false) => h("h3", wood ? { "data-wood": "" } : {}, `${++steps}. ${title}`);
  body.replaceChildren(...[
    h("h2", { id: "sheet-title" }, site.name),
    h("p", { class: "facts" }, facts),
    n.from === "example" && h("p", { class: "pill" }, "An example. Find your own building."),
    n.from === "link" && h("p", { class: "warn" }, `Someone shared this survey, last changed on ${fullDate(n.on)}. The page can't check it.`),
    down ? h("p", { class: "warn" }, `${down}. `, h("a", { href: notice!.city.source, target: "_blank", rel: "noreferrer" }, "City record")) : null,
    /concrete|steel|glass|metal/i.test(site.material) && h("p", { class: "warn" }, `The map says this building is ${site.material}, so it may have no wooden floors.`),
    h("p", { class: "amount" }, h("span", { class: "big-number", id: "big-number" }), h("span", { class: "label" }, " trees")),
    h("p", { class: "range", id: "range" }),
    h("div", { class: "band", "aria-hidden": "true" }, h("i")),
    h("p", { class: "band-note", id: "band-note" }),
    h("p", { class: "hint" }, h("button", { type: "button", class: "turn", id: "how-sure", click: () => byId<HTMLDialogElement>("sure").showModal() }, "How sure is this?")),

    n.around.length > 1 && step("Is it this building?"),
    n.around.length > 1 && h("p", { class: "hint" }, "Tap another outline if it isn't."),
    n.around.length > 1 && plan(n),

    step("Are its floors wood?"),
    site.levels !== null && site.levels > 6 && h("p", { class: "warn" }, `The map says it has ${site.levels} floors. Most buildings this tall have concrete or steel ones.`),
    h("p", { class: "hint" }, "The map can't tell. Look for beams in a cellar or a loft."),
    h("button", { type: "button", class: "button main wide-button snap", id: "open-photo", click: () => openPhoto({ example: now!.from === "example", wide: now!.survey.wide, units, use: (got) => {
      if (got.apart) { byId<HTMLInputElement>("m-apart").value = say.show(got.apart, false, units); change({ apart: Math.round(got.apart), wood: true, photo: got.by ?? "ai" }); toast("Gap filled in from your photo"); }
      else { change({ wood: true }); toast("Marked as wood"); }
    } }) }, icon(), "Photograph the ceiling"),
    h("p", { class: "hint" }, "AI on your own device checks for wood and measures the gap between joists. Or say what you see:"),
    h("div", { class: "pick", role: "group", "aria-label": "Are its floors wood?" }, ...([["Yes", true], ["No", false], ["Not sure", null]] as const).map(([name, wood]) =>
      h("button", { type: "button", class: "button", id: `wood-${wood}`, click: () => {
        change({ wood, ...(wood === null ? { wide: null, deep: null, apart: null } : {}) });
        for (const k of ["wide", "deep", "apart"] as const) if (now!.survey[k] === null) byId<HTMLInputElement>(`m-${k}`).value = "";
      } }, name))),

    step("Measure one beam", true),
    h("div", { "data-wood": "", class: "group" }, h("p", { class: "hint" }, "Look where joists already show, such as a cellar ceiling or a loft. Ask the owner first, and stay out of a building that is closed or unsafe."),
    sketch(),
    h("div", { class: "tape" }, box("wide", "Width"), box("deep", "Depth"), box("apart", "Gap")),
    h("div", { class: "tape two" }, box("levels", "Wooden levels"), box("span", "Longest joist")),
    h("p", { class: "hint", id: "tape-problem", role: "status" }),
    h("p", { class: "hint" }, "Gap runs from the middle of one joist to the middle of the next. Count each floor with joists under it, and the roof if it has them. ",
      h("button", { type: "button", class: "turn", id: "units", click: () => { setUnits(units === "metric" ? "imperial" : "metric"); render(); byId("units").focus(); } },
        units === "metric" ? "Use feet and inches" : "Use metres"))),

    step("What would come out", true),
    h("div", { "data-wood": "", class: "group" }, h("table", { class: "lengths" }, h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "Joist length"), h("th", { scope: "col" }, "How many"))), h("tbody", { id: "lengths" })),
    h("p", { class: "hint", id: "section" }),
    h("div", { class: "need" }, h("div", {}, h("label", { for: "need" }, `I need pieces (${say.unit(true, units)})`), need), h("p", { id: "fits", role: "status" })),
    h("button", { type: "button", class: "button wide-button", click: () => save(new Blob(["\ufeff" + csv()], { type: "text/csv" }), file("csv")) }, "Download the list")),

    step("Pass it on"),
    site.lat !== null && look, site.lat !== null && where,
    h("div", { class: "actions" },
      h("button", { type: "button", class: "button main", id: "copy-link", click: () => void copy(link(), "Link copied") }, "Copy link"),
      h("button", { type: "button", class: "button main", id: "make-poster", click: () => void poster() }, "Make a poster")),
    h("p", { class: "hint" }, "The link carries this whole survey, so the next person can carry on measuring. Anyone with it can read the address."),
    h("label", { for: "message" }, "A message you can send"), text,
    h("div", { class: "actions" },
      h("button", { type: "button", class: "button", click: () => void copy(text.value, "Copied") }, "Copy message"),
      h("a", { class: "button", id: "mail", href: "mailto:" }, "Open in mail"),
      viewer && h("button", { type: "button", class: "button", click: async () => { const png = await picture(); if (png) save(png, file("png")); } }, "Save this view")),
    site.osm && h("p", { class: "source" }, "Outline from ", h("a", { href: /^(way|relation)/.test(site.osm) ? `https://www.openstreetmap.org/${site.osm}` : `https://www.openstreetmap.org/#map=19/${site.lat}/${site.lon}`, target: "_blank", rel: "noreferrer" }, "OpenStreetMap"), ". Wrong? You can fix it there."),
  ].filter((x) => x instanceof Element));
  byId("sheet").hidden = false;
  setUnits(units);
  numbers();
}

const picture = () => viewer!.picture(1440, 900, [called(now!), `${span(now!.result.trees)} trees${now!.survey.wood ? " of old joists" : ", if its floors are wood"}.`]);

// ---- The poster

let art = "";
async function poster() {
  const n = now!, { site, result: r } = n;
  byId("poster-where").textContent = [called(n), site.place].filter(Boolean).join(", ");
  byId("poster-wood").textContent = n.survey.wood === false ? "No wooden floors found." : `Likely ${span(r.joists)} old joists, up to ${say.long(r.lengths[0]?.metres ?? 0, units)} long.`;
  byId("poster-how").textContent = [comingDown(n) && `${comingDown(n)}.`, measuredWords(n.survey), `Checked ${fullDate(n.on)}.`].filter(Boolean).join(" ");
  const code = qrcode(0, "L");
  code.addData(link());
  const el = document.getElementById("poster-code")!, figure = el.closest("figure")!;
  figure.hidden = false;
  try {
    code.make();
    const c = code.getModuleCount(), quiet = 4;
    let d = "";
    for (let y = 0; y < c; y++) for (let x = 0; x < c; x++) if (code.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`;
    el.setAttribute("viewBox", `${-quiet} ${-quiet} ${c + 2 * quiet} ${c + 2 * quiet}`);
    el.setAttribute("shape-rendering", "crispEdges");
    el.replaceChildren(svg("path", { d, fill: "#000" }));
  } catch { figure.hidden = true; } // an outline too long for a code
  const png = viewer && await picture(), img = byId<HTMLImageElement>("poster-picture");
  if (art) URL.revokeObjectURL(art);
  art = png ? URL.createObjectURL(png) : "";
  img.hidden = !png;
  if (png) { img.src = art; img.alt = `The beams or trees inside ${site.name}, drawn by the page`; }
  byId<HTMLDialogElement>("poster").showModal();
}
byId("reach").addEventListener("input", (e) => {
  const typed = (e.target as HTMLInputElement).value.trim();
  byId("poster-reach").textContent = typed && `Want them? ${typed}`;
});
byId("poster").querySelector("form")!.addEventListener("submit", (e) => { e.preventDefault(); byId<HTMLDialogElement>("poster").close(); });
byId("print").addEventListener("click", () => print());

// ---- Finding a building

const tell = (text: string, ...buttons: HTMLElement[]) => answer.replaceChildren(h("p", {}, text), ...buttons);
const typeSize = () => h("button", { type: "button", class: "choice", click: () => openSize(true) }, "Type its size instead");
let turn = 0, lastPlace = example.site.name;

async function go(place: Place, notice: Open["notice"] = null) {
  const id = ++turn;
  lastPlace = place.name;
  tell("Reading the map…");
  let found: Outline[];
  try { found = await readAround(place); } catch {
    if (id === turn) tell("The map is busy. Try again in a minute.", h("button", { type: "button", class: "choice", click: () => void go(place, notice) }, "Try again"), typeSize());
    return;
  }
  if (id !== turn) return;
  const best = found[0];
  if (!best) return tell("The map has no building outline here yet.", typeSize());
  const site: Site = { ...best.site, name: notice || !best.site.name ? place.name : best.site.name };
  const problem = start(site, "map", { around: found, notice });
  if (problem) return tell(problem, typeSize());
  tell(contains(best) ? `Opened ${site.name}.` : `Opened the nearest outline, ${Math.max(1, Math.round(best.metres))} metres away. Check it's the right one.`);
}

byId("find").addEventListener("submit", async (e) => {
  e.preventDefault();
  const text = byId<HTMLInputElement>("address").value.trim();
  if (!text) return tell("Type a street and a town.");
  const id = ++turn;
  byId("find").classList.add("busy");
  tell("Looking…");
  try {
    const places = await findPlace(text);
    if (id !== turn) return;
    if (!places.length) tell("No place found. Check the spelling, or add the town.", typeSize());
    else if (places.length === 1) await go(places[0]!); // nothing to choose from
    else tell("Which one?", ...places.map((p) => h("button", { type: "button", class: "choice", click: () => void go(p) }, p.name, h("small", {}, p.under))));
  } catch {
    if (id === turn) tell("The address finder is not answering. Try again in a minute.", typeSize());
  } finally { byId("find").classList.remove("busy"); }
});

byId("here").addEventListener("click", () => {
  if (!navigator.geolocation) return tell("This browser can't share where you are.");
  tell("Finding you…");
  navigator.geolocation.getCurrentPosition(
    ({ coords }) => void go({ name: "where you stood", under: "", country: home, lat: coords.latitude, lon: coords.longitude }),
    () => tell("The browser didn't share where you are. Search for the address instead."),
    { enableHighAccuracy: true, timeout: 15_000 });
});

const sizeForm = byId<HTMLFormElement>("size");
function openSize(yes: boolean) {
  sizeForm.hidden = !yes;
  byId("by-size").setAttribute("aria-expanded", String(yes));
  if (yes) byId("size-name").focus();
}
byId("by-size").addEventListener("click", () => openSize(sizeForm.hidden !== false));
sizeForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const long = say.read(byId<HTMLInputElement>("size-long").value, true, units), wide = say.read(byId<HTMLInputElement>("size-wide").value, true, units);
  if (!long || !wide || long < 2 || wide < 2 || long > 250 || wide > 250) {
    byId("size-answer").textContent = `Both should be between ${say.long(2, units)} and ${say.long(250, units)}.`;
    return;
  }
  turn++;
  answer.replaceChildren();
  byId("size-answer").textContent = start({
    name: byId<HTMLInputElement>("size-name").value.trim() || "A building", place: "", country: "", lat: null, lon: null,
    rings: settle([[[0, 0], [wide, 0], [wide, long], [0, long]]]), levels: null, built: "", material: "", osm: "",
  }, "size");
});

// ---- Coming down now

async function comingSoon() {
  const list = byId("list");
  const got = await Promise.allSettled(CITIES.map(async (city) => (await notices(city)).map((n) => ({ n, city }))));
  const all = got.flatMap((g) => (g.status === "fulfilled" ? g.value : [])).sort((a, b) => b.n.date.localeCompare(a.n.date));
  const missing = CITIES.filter((_, i) => got[i]!.status === "rejected").map((c) => c.name);
  byId("list-note").textContent = all.length
    ? `The latest ${all.length} demolition permits in ${CITIES.length - missing.length} cities.${missing.length ? ` No answer from ${missing.join(", ")}.` : ""}`
    : "The cities are not answering. You can still search for any address.";
  const day = today();
  list.replaceChildren(...all.map(({ n, city }: { n: Notice; city: City }) => {
    const row = h("button", { type: "button", class: "row", click: () => {
      for (const r of list.querySelectorAll("[aria-current]")) r.removeAttribute("aria-current");
      row.setAttribute("aria-current", "true");
      void go(n, { city, date: n.date });
    } }, h("span", { class: "where" }, n.name, h("small", {}, ` · ${city.name}`)),
      h("span", { class: "when" }, `${city.says === "applied" ? "applied" : "permit issued"} ${shortDate(n.date, day)}`));
    return h("li", {}, row);
  }));
}

// ---- Start

function fromLink(): boolean {
  const code = /^#b=([\w-]+)$/.exec(location.hash)?.[1];
  if (!code) return false;
  const p: Passport | null = unpack(code);
  const problem = p ? start(p.site, "link", { survey: p.survey, on: p.on }) : "This link is damaged or cut short. Ask for it again.";
  if (problem) tell(problem);
  return !problem;
}
setUnits(units);
if (!fromLink()) start(example.site as unknown as Site, "example", { around: example.around as unknown as Outline[] });
addEventListener("hashchange", fromLink);
void comingSoon();
