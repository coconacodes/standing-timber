import { loadMonth, loadYear, thisWeek, today, weekStart, type Batch } from "./data/load";
import type { Building } from "./model/wood";
import { DURATION } from "./scene/building";
import { createViewer } from "./scene/viewer";
import { byId, h } from "./ui/dom";
import { createFinder, type Pool } from "./ui/finder";
import { arrowKeys, markCurrent, renderList } from "./ui/list";
import { createPlayer } from "./ui/player";
import { filedAgo, renderSheet } from "./ui/sheet";
import { dateRange, number, shortDate } from "./ui/words";

// Shown at the foot of the list. An empty one is left out.
const REPO = "https://github.com/coconacodes/standing-timber", CONTACT = "";

type Mode = "week" | "month" | "year";
const MODES: Mode[] = ["week", "month", "year"];
let month: Batch | null = null;
let year: Batch | null = null;
let yearFailed = false;
let yearReady: Promise<Batch | null> = Promise.resolve(null);
let mode: Mode = "week";
let current: Building | null = null;

const list = byId("list"), sheet = byId("sheet"), view = byId("view"), tip = byId("tip");
const sure = byId<HTMLDialogElement>("sure"), all = byId<HTMLDialogElement>("all");
const still = matchMedia("(prefers-reduced-motion: reduce)");
const desktop = matchMedia("(min-width: 900px)");
const bySize = (a: Building, b: Building) => b.boardFeet - a.boardFeet;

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
// Read by the browser tests.
Object.defineProperty(window, "__st", { get: () => viewer?.now });

byId("no-3d").hidden = viewer !== null;
const setReplay = () => { byId("replay").hidden = still.matches; };
still.addEventListener("change", setReplay);
setReplay();

// The space for the call sheet and the words is always kept clear, so nothing jumps when they arrive.
new ResizeObserver(() => {
  const phone = innerWidth < 600, sheetWidth = desktop.matches ? 352 : 312;
  viewer?.inset(phone
    ? { top: 44, right: 0, bottom: 44 }
    : { top: 0, right: view.clientWidth - sheetWidth > 280 ? sheetWidth : 0, bottom: 0 });
}).observe(view);

function caption(big: string, small: string) {
  byId("counter").textContent = big;
  byId("counter-note").textContent = small;
}

const permitOf = (b: Building) => year?.permits.get(b.id) ?? month?.permits.get(b.id);

async function savePicture(b: Building) {
  const png = await viewer!.picture(1440, 900, [
    `${b.address}, ${b.borough}`,
    `Likely about ${b.trees} trees inside. A crew might save ${b.treesLow} to ${b.treesHigh} trees' worth.`,
  ]);
  if (!png) return;
  const url = URL.createObjectURL(png);
  h("a", { href: url, download: `standing-timber-${b.address.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.png` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function open(b: Building) {
  current = b;
  all.close();
  markCurrent(list, b.id);
  document.body.classList.remove("city");
  byId("waiting").hidden = true;
  const now = today(), play = viewer !== null && !still.matches;
  renderSheet(b, { today: now, checkedOn: month?.savedOn ?? now, permit: permitOf(b) },
    { sure: () => sure.showModal(), save: viewer && (() => savePicture(b)) });
  if (viewer) {
    player.set(b, play);
    viewer.open(b, play ? 0 : DURATION);
    if (play) viewer.play();
  }
  byId("live").textContent = `About ${b.trees} trees inside ${b.address}. `
    + `A crew might save ${b.treesLow} to ${b.treesHigh} trees' worth. ${filedAgo(b, now)}`;
}

// From the address box: also bring the building's row into view, and light it up for a moment.
function openFound(b: Building) {
  const find = () => [...list.querySelectorAll<HTMLElement>(".row")].find((r) => r.dataset.id === b.id);
  if (!find()) {
    mode = month?.buildings.some((x) => x.id === b.id) ? "month" : "year";
    renderFilings();
  }
  open(b);
  const row = find();
  row?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: still.matches ? "auto" : "smooth" });
  row?.classList.add("found");
  setTimeout(() => row?.classList.remove("found"), 1200);
}

function pill(text: string, live: boolean) {
  const el = byId("pill");
  el.textContent = text;
  el.classList.toggle("open", live);
  el.style.visibility = text ? "visible" : "hidden"; // keeps its space, so nothing below it moves
}

function renderFilings() {
  for (const m of MODES) byId(`mode-${m}`).setAttribute("aria-pressed", String(m === mode));
  if (!month) return;
  const title = byId("list-title"), note = byId("list-note"), week = thisWeek(month);
  const count = (n: number) => `${number(n)} ${n === 1 ? "building" : "buildings"}`;
  const likely = (n: number) => `${count(n)} likely ${n === 1 ? "holds" : "hold"} old wood.`;
  let shown = month.buildings, status = "", live = true;
  if (mode === "year") {
    title.textContent = "Filed in the past year, no permit yet";
    shown = year?.buildings.filter((b) => b.open) ?? [];
    status = year ? likely(shown.length) : yearFailed ? "The past year did not load." : "Loading the past year…";
    live = year !== null;
  } else if (mode === "month") {
    title.textContent = "Filed for demolition in the past 30 days";
    status = likely(shown.length);
  } else if (week.length) {
    title.textContent = "Filed for demolition this week";
    shown = week;
    status = `${likely(shown.length)} Filed ${dateRange(weekStart(month.newest), month.newest)}.`;
  } else {
    title.textContent = "No old-wood filings this week";
    status = `Showing the past 30 days instead. ${likely(shown.length)}`;
  }
  const empty = mode === "week" && !week.length;
  note.textContent = status;
  note.classList.toggle("empty-notice", empty);
  if (empty) pill("PAST 30 DAYS", false);
  else pill(live && !month.savedOn ? `LIVE · ${count(shown.length)}` : "", true);
  renderList(list, shown, today(), current?.id, open);
}

function openCity() {
  mode = "year";
  current = null;
  sheet.hidden = true;
  byId("player").hidden = true;
  document.body.classList.add("city");
  all.close();
  renderFilings();
  list.scrollTo(0, 0);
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

for (const m of MODES) {
  byId(`mode-${m}`).addEventListener("click", () => {
    if (m === "year") return openCity();
    mode = m;
    renderFilings();
    list.scrollTo(0, 0);
    if (document.body.classList.contains("city")) preview();
  });
}

// Before anyone picks, the building with the most timber stands there as plain brick.
function preview() {
  document.body.classList.remove("city");
  const week = month ? thisWeek(month) : [];
  const first = [...(week.length ? week : month?.buildings ?? [])].sort(bySize)[0];
  if (first) viewer?.open(first, 0);
  caption(first ? "Pick a building" : "", first ? "to see the forest inside it" : "");
}

async function start() {
  const retry = byId<HTMLButtonElement>("retry"), note = byId("list-note"), again = month !== null;
  retry.disabled = true;
  retry.textContent = "Trying…";
  const slow = setTimeout(() => {
    if (!month) note.textContent = "The city's site is slow today. Still trying…";
  }, 8000);
  try {
    month = await loadMonth();
  } catch {
    if (month) return; // the saved copy and its banner stay
    byId("list-title").textContent = "No filings to show";
    note.textContent = "";
    byId("waiting").hidden = true;
    list.replaceChildren(h("li", { class: "notice" },
      h("p", {}, "The city's server is not answering and the saved copy could not load. Try again in a minute."),
      h("button", { type: "button", class: "button", click: () => location.reload() }, "Retry")));
    return;
  } finally {
    clearTimeout(slow);
    retry.disabled = false;
    retry.textContent = "Try again";
  }
  const { savedOn } = month;
  byId("banner").hidden = !savedOn;
  if (savedOn) byId("banner-text").textContent = `Saved copy from ${shortDate(savedOn, today())}. The city's site is not answering.`;
  for (const m of MODES) byId<HTMLButtonElement>(`mode-${m}`).disabled = m === "year" && savedOn !== null;
  byId("waiting").hidden = true;
  renderFilings();
  if (again && !still.matches) list.animate([{ opacity: 0 }, { opacity: 1 }], 200);
  if (!current) preview();
  if (savedOn) return;

  yearFailed = false;
  yearReady = loadYear().then((b) => (year = b), () => { yearFailed = true; return null; }).then((b) => {
    if (document.body.classList.contains("city")) openCity();
    else if (mode === "year") renderFilings();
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

createFinder(byId<HTMLFormElement>("find"), byId<HTMLInputElement>("address"), byId("answer"), {
  pool, open: openFound,
  waiting: () => !year && !yearFailed && !month?.savedOn,
  some: () => (month?.buildings ?? []).filter((b) => b.open).sort(bySize).slice(0, 3),
});
arrowKeys(list);
byId("retry").addEventListener("click", () => void start());

// On a phone, the List button lifts the whole list up from the bottom. Closing puts it back.
byId("menu").addEventListener("click", () => {
  all.append(byId("title"), byId("browse"));
  all.showModal();
});
all.addEventListener("close", () => {
  byId("banner").after(byId("title"));
  byId("find").after(byId("browse"));
});
desktop.addEventListener("change", () => all.close());

// On small screens, Escape puts the call sheet away.
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape" || desktop.matches || sheet.hidden || document.querySelector("dialog[open]")) return;
  sheet.hidden = true;
  list.querySelector<HTMLElement>("[aria-current]")?.focus();
});

const links = [["Source code", REPO], ["Contact", CONTACT]].filter(([, href]) => href);
if (links.length) {
  byId("links").append(...links.flatMap(([text, href], i) => [i ? ", " : "", h("a", { href: href! }, text!)]));
  byId("links").hidden = false;
}
void start();
