import { daysBetween } from "../data/load";
import type { Building } from "../model/wood";
import { h } from "./dom";
import { draft, mailLink } from "./message";
import { aboutFeet, floors, kind, number, shortDate } from "./words";

const MEDIAN = 202; // days from filing to permit

export type SheetFacts = { today: string; checkedOn: string; permit: string | undefined };

export function clock(b: Building, { today, permit }: SheetFacts): string {
  if (!b.open) {
    return permit
      ? `The city issued a demolition permit on ${shortDate(permit, today)}. This building may come down soon.`
      : "The city has already signed this demolition off. The building may be gone.";
  }
  const days = Math.max(0, daysBetween(b.filed, today));
  const filed = days === 0 ? "Filed today." : `Filed ${days} ${days === 1 ? "day" : "days"} ago.`;
  return days > MEDIAN
    ? `${filed} More than half of all buildings have their permit by now, so call soon.`
    : `${filed} Half of all buildings wait more than ${MEDIAN} days for a permit.`;
}

export function renderSheet(sheet: HTMLElement, b: Building, facts: SheetFacts, showSure: () => void): void {
  const text = h("textarea", { id: "message", rows: 9, spellcheck: "false" });
  text.value = draft(b, facts.checkedOn);
  const said = h("span", { class: "said", role: "status" });
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text.value);
      said.textContent = "Copied.";
    } catch {
      text.select();
      said.textContent = "Press Ctrl+C or ⌘C to copy.";
    }
  };
  const mail = h("a", { class: "button", href: mailLink(text.value) }, "Open in mail");
  text.addEventListener("input", () => { mail.href = mailLink(text.value); said.textContent = ""; });

  sheet.replaceChildren(
    h("h2", { id: "sheet-title", tabindex: -1 }, b.address),
    h("p", { class: "facts" },
      `${b.borough}. ${kind(b).replace(/^./, (c) => c.toUpperCase())}, built in ${b.year}, ` +
      `${b.floors ? floors(b) + ", " : ""}${number(b.area)} square feet.`),
    h("p", { class: "trees" }, h("strong", {}, `About ${number(b.trees)} trees`)),
    h("p", { class: "range" }, `A crew might save ${b.treesLow} to ${b.treesHigh} trees' worth.`),
    h("p", { class: "feet" }, `The wood inside is likely about ${aboutFeet(b.boardFeet)} board feet. `,
      h("button", { type: "button", class: "link", click: showSure }, "How sure is this?")),
    b.oneFamily ? h("p", {}, "If this house is wooden, it could hold much more. The city's factors leave out walls.") : "",
    h("p", { class: "clock" }, clock(b, facts)),
    h("label", { for: "message" }, "A message you can send"),
    text,
    h("div", { class: "actions" }, h("button", { type: "button", class: "button", click: copy }, "Copy message"), mail, said),
    h("p", { class: "source" }, `Filing ${b.id}, from the `,
      h("a", { href: "https://data.cityofnewyork.us/d/w9ak-ipjd", target: "_blank", rel: "noreferrer" }, "city's demolition filings"), "."),
  );
  sheet.hidden = false;
  sheet.scrollTop = 0;
}
