import type { Building } from "../model/wood";
import { h } from "./dom";
import { number, shortDate } from "./words";

export function renderList(
  list: HTMLElement, buildings: Building[], today: string, currentId: string | undefined, pick: (b: Building) => void,
): void {
  const sorted = [...buildings].sort((a, b) => b.boardFeet - a.boardFeet);
  list.replaceChildren(...sorted.map((b) => h("li", {},
    h("button", { type: "button", class: "row", "data-id": b.id, "aria-current": b.id === currentId ? "true" : undefined, click: () => pick(b) },
      h("span", { class: "where" }, b.address, h("small", {}, ` · ${b.borough}`)),
      h("span", { class: "count" }, `about ${number(b.trees)} trees`),
      h("span", { class: "when" }, `filed ${shortDate(b.filed, today)}`),
      h("span", { class: "might" }, `a crew might save ${b.treesLow} to ${b.treesHigh}`),
      h("span", { class: "chevron", role: "img", "aria-label": "shown on the notice" }, "›")))));
}

export function markCurrent(list: HTMLElement, id: string | undefined): void {
  for (const row of list.querySelectorAll<HTMLElement>(".row")) {
    if (row.dataset.id === id) row.setAttribute("aria-current", "true");
    else row.removeAttribute("aria-current");
  }
}

// Up, Down, Home and End move between rows. Tab works too.
export function arrowKeys(list: HTMLElement): void {
  list.addEventListener("keydown", (e) => {
    const rows = [...list.querySelectorAll<HTMLElement>(".row")];
    const at = rows.indexOf(document.activeElement as HTMLElement);
    const to = { ArrowDown: at + 1, ArrowRight: at + 1, ArrowUp: at - 1, ArrowLeft: at - 1, Home: 0, End: rows.length - 1 }[e.key];
    if (to === undefined || at < 0) return;
    e.preventDefault();
    rows[Math.min(rows.length - 1, Math.max(0, to))]?.focus();
  });
}
