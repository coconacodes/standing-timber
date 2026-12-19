import "@fontsource/public-sans/latin-400.css";
import "@fontsource/public-sans/latin-600.css";
import "@fontsource/saira-stencil-one/latin-400.css";
import "./style.css";
import { loadMonth, loadYear, thisWeek, today, weekStart, type Batch } from "./data/load";
import type { Building } from "./model/wood";
import { DURATION } from "./scene/building";
import { createViewer } from "./scene/viewer";
import { byId, h } from "./ui/dom";
import { createFinder, type Pool } from "./ui/finder";
import { arrowKeys, markCurrent, renderList } from "./ui/list";
import { createPlayer } from "./ui/player";
import { renderSheet } from "./ui/sheet";
import { dateRange, fullDate, number } from "./ui/words";

// Fill these in once the repo exists. Empty ones are not shown.
const REPO = "", CONTACT = "";

type Mode = "week" | "month" | "year";
let month: Batch | null = null;
let year: Batch | null = null;
let yearFailed = false;
let yearReady: Promise<Batch | null> = Promise.resolve(null);
let mode: Mode = "week";
let current: Building | null = null;

const list = byId("list"), sheet = byId("sheet"), view = byId("view"), tip = byId("tip");
const still = matchMedia("(prefers-reduced-motion: reduce)");
const wide = matchMedia("(min-width: 900px)");

const viewer = createViewer(view, {
  time: (t) => player.time(t),
  pick: (b) => open(b),
  hover(b, x, y) {
    tip.hidden = !b;
    if (!b) return;
    tip.textContent = `${b.address}, ${b.borough}: about ${b.trees} trees. A crew might save ${b.treesLow} to ${b.treesHigh}.`;
    tip.style.left = `${Math.min(x + 14, view.clientWidth - 250)}px`;
    tip.style.top = `${y > view.clientHeight - 110 ? y - 90 : y + 14}px`;
  },
});
const player = createPlayer({
  show: (t) => viewer?.show(t),
  replay: () => viewer?.play(),
});
byId("no-3d").hidden = viewer !== null;
const setReplay = () => { byId("replay").hidden = still.matches; };
still.addEventListener("change", setReplay);
setReplay();

function caption(big: string, small: string) {
  byId("counter").textContent = big;
  byId("counter-note").textContent = small;
}

// The sheet covers part of the drawing on a wide screen, so the building is centred in what is left.
function makeRoom() {
  const covers = wide.matches && !sheet.hidden && view.clientWidth - sheet.offsetWidth > 420;
  viewer?.inset(covers ? sheet.offsetWidth + 24 : 0);
}
new ResizeObserver(makeRoom).observe(sheet);
new ResizeObserver(makeRoom).observe(view);

const permitOf = (b: Building) => year?.permits.get(b.id) ?? month?.permits.get(b.id);

function open(b: Building) {
  current = b;
  if (mode === "year") mode = "month", renderFilings();
  markCurrent(list, b.id);
  document.body.classList.remove("city");
  const now = today();
  renderSheet(sheet, b, { today: now, checkedOn: month?.savedOn ?? now, permit: permitOf(b) },
    () => byId<HTMLDialogElement>("sure").showModal());
  makeRoom();
  if (viewer) {
    player.set(b);
    viewer.open(b, still.matches ? DURATION : 0);
    if (!still.matches) viewer.play();
  }
  if (!wide.matches) view.scrollIntoView({ behavior: still.matches ? "auto" : "smooth", block: "start" });
  byId("live").textContent =
    `About ${b.trees} trees inside ${b.address}. A crew might save ${b.treesLow} to ${b.treesHigh} trees' worth.`;
}

function renderFilings() {
  for (const m of ["week", "month", "year"] as const) byId(`mode-${m}`).setAttribute("aria-pressed", String(m === mode));
  if (!month) return;
  const title = byId("list-title"), note = byId("list-note"), week = thisWeek(month);
  const likely = (n: number) => `${number(n)} ${n === 1 ? "building" : "buildings"} likely ${n === 1 ? "holds" : "hold"} old wood.`;
  let shown: Building[];
  if (mode === "year") {
    title.textContent = "Filed in the past year, no permit yet";
    shown = year?.buildings.filter((b) => b.open) ?? [];
    note.textContent = year ? likely(shown.length) : yearFailed ? "The past year did not load." : "Loading the past year…";
  } else if (mode === "month" || !week.length) {
    title.textContent = "Filed for demolition in the past 30 days";
    shown = month.buildings;
    note.textContent = (mode === "week" ? "No likely old-wood buildings were filed this week. " : "") + likely(shown.length);
  } else {
    title.textContent = "Filed for demolition this week";
    shown = week;
    note.textContent = `${likely(shown.length)} Filed ${dateRange(weekStart(month.newest), month.newest)}.`;
  }
  renderList(list, shown, today(), current?.id, open);
}

function openCity() {
  mode = "year";
  current = null;
  sheet.hidden = true;
  byId("player").hidden = true;
  document.body.classList.add("city");
  renderFilings();
  list.scrollTop = 0;
  if (!year) {
    caption(yearFailed ? "The past year did not load" : "Loading the past year…", "");
    viewer?.openCity([]);
    return;
  }
  const waiting = year.buildings.filter((b) => b.open);
  const trees = Math.round(waiting.reduce((sum, b) => sum + b.boardFeet, 0) / 350); // rounded once, at the end
  const title = `${number(waiting.length)} buildings, about ${number(trees)} trees, no permit yet`;
  caption(title, "One small cone is about ten trees. Pick a stand to open its building.");
  byId("live").textContent = title;
  viewer?.openCity(waiting);
}

const setMode = (m: Mode) => {
  if (m === "year") {
    openCity();
    if (!wide.matches) view.scrollIntoView({ block: "start" });
    return;
  }
  const fromCity = mode === "year";
  mode = m;
  renderFilings();
  if (fromCity) preview();
};
for (const m of ["week", "month", "year"] as const) byId(`mode-${m}`).addEventListener("click", () => setMode(m));

// Before anyone picks, the building with the most timber stands there as plain brick.
function preview() {
  document.body.classList.remove("city");
  const week = month ? thisWeek(month) : [];
  const first = [...(week.length ? week : month?.buildings ?? [])].sort((a, b) => b.boardFeet - a.boardFeet)[0];
  if (first) viewer?.open(first, 0);
  caption(first ? "Pick a building to see the forest inside it" : "", "");
}

async function start() {
  const retry = byId<HTMLButtonElement>("retry"), note = byId("list-note");
  retry.disabled = true;
  retry.textContent = "Trying…";
  const slow = setTimeout(() => {
    if (!month) note.textContent = "The city's site is slow today. Still trying…";
  }, 8000);
  let batch: Batch;
  try {
    batch = await loadMonth();
  } catch {
    note.textContent = "The city's site is not answering, and the saved copy did not load. Reload the page to try again.";
    return;
  } finally {
    clearTimeout(slow);
    retry.disabled = false;
    retry.textContent = "Try again";
  }
  month = batch;
  byId("banner").hidden = !batch.savedOn;
  if (batch.savedOn) byId("banner-text").textContent = `Saved copy from ${fullDate(batch.savedOn)}. The city's site is not answering.`;
  for (const m of ["week", "month"]) byId<HTMLButtonElement>(`mode-${m}`).disabled = false;
  byId<HTMLButtonElement>("mode-year").disabled = batch.savedOn !== null;
  renderFilings();
  if (!current) preview();
  if (batch.savedOn) return;

  yearFailed = false;
  yearReady = loadYear().then((b) => (year = b), () => { yearFailed = true; return null; }).then((b) => {
    if (mode === "year") openCity();
    return b;
  });
}

async function pool(): Promise<Pool> {
  const loaded = await yearReady;
  if (loaded) return { buildings: loaded.buildings, note: "" };
  return {
    buildings: month?.buildings ?? [],
    note: month ? "The past year is not loaded, so this only searches the past 30 days." : "The city's filings are not loaded yet.",
  };
}

createFinder(byId<HTMLFormElement>("find"), byId<HTMLInputElement>("address"), byId("answer"),
  pool, () => !year && !yearFailed && !month?.savedOn, open);
arrowKeys(list);
byId("retry").addEventListener("click", () => void start());

const links = [["Source code", REPO], ["Contact", CONTACT]].filter(([, href]) => href);
if (links.length) {
  byId("links").append(...links.flatMap(([text, href], i) => [i ? ", " : "", h("a", { href: href! }, text!)]));
  byId("links").hidden = false;
}
void start();
