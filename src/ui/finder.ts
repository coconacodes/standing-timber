import { addressUrl, decide, plain, type Match, type Reply } from "../data/address";
import { getJson } from "../data/load";
import type { Building } from "../model/wood";
import { h } from "./dom";
import { distance } from "./words";

const NEAR = 500; // metres

// Great-circle distance in metres.
export function metres(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const rad = Math.PI / 180;
  const a = Math.sin(((lat2 - lat1) * rad) / 2) ** 2
    + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lon2 - lon1) * rad) / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(a));
}

export function nearestOpen(buildings: Building[], lat: number, lon: number): { b: Building; away: number } | null {
  let best: { b: Building; away: number } | null = null;
  for (const b of buildings) {
    if (!b.open || b.lat === null || b.lon === null) continue;
    const away = metres(lat, lon, b.lat, b.lon);
    if (!best || away < best.away) best = { b, away };
  }
  return best;
}

// Used only when the address service is down: the same street, nearest house numbers first.
export function onThisPage(buildings: Building[], text: string): Building[] {
  const typed = plain(text.split(",")[0]);
  const [, house = "", street = typed] = /^(\d[\w-]*)\s+(.+)$/.exec(typed) ?? [];
  if (!street) return [];
  const gap = (b: Building) => Math.abs(parseInt(b.address) - parseInt(house)) || 0;
  return buildings
    .filter((b) => b.open && ` ${plain(b.address)} `.includes(` ${street} `))
    .sort((a, b) => gap(a) - gap(b)).slice(0, 3);
}

const name = ({ properties: m }: Match) => {
  const words = m.housenumber && m.street ? `${m.housenumber} ${m.street}` : m.label.split(",")[0]!;
  const title = words.toLowerCase().replace(/\s+/g, " ").replace(/(^|[\s-])([a-z])/g, (_, a, b) => a + b.toUpperCase());
  return [title, m.borough, m.postalcode].filter(Boolean).join(", ");
};

export type Pool = { buildings: Building[]; note: string };

export function createFinder(
  form: HTMLFormElement, input: HTMLInputElement, answer: HTMLElement,
  on: { pool(): Promise<Pool>; waiting(): boolean; open(b: Building): void; some(): Building[] },
) {
  const { pool, waiting, open } = on;
  const say = (text: string, ...buttons: HTMLElement[]) =>
    answer.replaceChildren(h("p", {}, text), ...buttons);
  const button = (label: string, act: () => void) =>
    h("button", { type: "button", class: "choice", click: act }, label);
  // The field rests and shows a moving line while the search runs.
  const busy = (yes: boolean) => {
    form.classList.toggle("busy", yes);
    input.disabled = yes;
    if (!yes && document.activeElement === document.body) input.focus();
  };

  let latest = 0;
  async function near(match: Match, id: number) {
    if (waiting()) say("Loading the past year…");
    const { buildings, note } = await pool();
    if (id !== latest) return;
    const [lon, lat] = match.geometry.coordinates;
    const hit = nearestOpen(buildings, lat, lon);
    const end = note && ` ${note}`;
    if (!hit) return say(`No likely old-wood building found.${end}`);
    const { b, away } = hit;
    if (away > NEAR) {
      return say(`No likely old-wood building within ${NEAR} metres. The nearest is ${b.address}, ${distance(away, false)} away.${end}`,
        button(`Show ${b.address}`, () => open(b)));
    }
    const same = plain(b.address) === plain(`${match.properties.housenumber} ${match.properties.street}`);
    say((same ? `${b.address} is a likely old-wood building.`
      : `The nearest likely old-wood building is ${b.address}, ${distance(away, true)} away.`) + end);
    open(b);
  }

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    if (input.disabled) return;
    busy(true);
    void search().finally(() => busy(false));
  });

  async function search() {
    const text = input.value.trim(), id = ++latest;
    if (!text) return say("Type a house number and street.");
    say("Looking up the address…");
    let reply: Reply;
    try {
      reply = await getJson<Reply>(addressUrl(text));
    } catch {
      const { buildings } = await pool();
      if (id !== latest) return;
      const found = onThisPage(buildings, text);
      return say("Address search is not answering, so this only searches the buildings on this page."
        + (found.length ? "" : " None of them is on that street."),
        ...found.map((b) => button(`${b.address}, ${b.borough}`, () => open(b))));
    }
    if (id !== latest) return;
    const decision = decide(reply);
    if ("open" in decision) return near(decision.open, id);
    if (!decision.ask.length) {
      say("We couldn't find that address in New York City. Check the house number and street, or pick a building from the list.",
        ...on.some().map((b) => button(`${b.address}, ${b.borough}`, () => open(b))));
      answer.firstElementChild!.classList.add("notice");
      return;
    }
    say("We couldn't find that exact address. Did you mean one of these?",
      ...decision.ask.map((m) => button(name(m), () => {
        const next = ++latest;
        input.value = name(m);
        void near(m, next);
      })));
  }
}
