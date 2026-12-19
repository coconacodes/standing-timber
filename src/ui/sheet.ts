import { daysBetween } from "../data/load";
import type { Building } from "../model/wood";
import { byId, h } from "./dom";
import { draft, mailLink } from "./message";
import { aboutFeet, floors, kind, number, shortDate } from "./words";

const MEDIAN = 202; // days from filing to permit

export type SheetFacts = { today: string; checkedOn: string; permit: string | undefined };

const waited = (b: Building, today: string) => Math.max(0, daysBetween(b.filed, today));
const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;
export const filedAgo = (b: Building, today: string) => {
  const n = waited(b, today);
  return n === 0 ? "Filed today." : `Filed ${days(n)} ago.`;
};

export function clock(b: Building, { today, permit }: SheetFacts): string {
  if (!b.open) {
    return permit
      ? `The city issued a demolition permit on ${shortDate(permit, today)}. This building may come down soon.`
      : "The city has already signed this demolition off. The building may be gone.";
  }
  return waited(b, today) > MEDIAN
    ? `${filedAgo(b, today)} More than half of all buildings have their permit by now, so call soon.`
    : `${filedAgo(b, today)} Half of all buildings wait more than ${MEDIAN} days for a permit.`;
}

// Days since filing beside the median. The sentence above it says the same thing in words.
function track(b: Building, today: string): HTMLElement {
  const n = waited(b, today), end = Math.max(n, MEDIAN);
  const at = (el: HTMLElement, day: number) => {
    const share = day / end;
    el.style.marginLeft = `${share * 100}%`;
    el.style.transform = `translateX(${-share * 100}%)`; // stays inside the track at both ends
    return el;
  };
  return h("div", { class: n > MEDIAN ? "track late" : "track", "aria-hidden": "true" },
    at(h("span", { class: "so-far" }, days(n)), n),
    h("div", { class: "line" }, at(h("i", { class: "filed" }), n), at(h("i", { class: "median" }), MEDIAN)),
    at(h("span", { class: "half" }, `${MEDIAN} days`), MEDIAN));
}

// One toast at a time. Pressing again while it shows changes nothing.
let toasting = false;
function toast(text: string) {
  if (toasting) return;
  toasting = true;
  const el = byId("toast");
  el.textContent = text;
  el.classList.add("up");
  setTimeout(() => el.classList.remove("up"), 2200); // 200 ms in, then 2 seconds
  setTimeout(() => { el.textContent = ""; toasting = false; }, 2600);
}

export function renderSheet(
  b: Building, facts: SheetFacts, on: { sure(): void; save: (() => Promise<void>) | null },
): void {
  const text = h("textarea", { id: "message", rows: 6, spellcheck: "false" });
  text.value = draft(b, facts.checkedOn);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text.value);
      toast("Copied");
    } catch {
      text.select();
      toast("Press Ctrl+C or ⌘C to copy");
    }
  };
  const mail = h("a", { class: "button main", href: mailLink(text.value) }, "Open in mail");
  text.addEventListener("input", () => { mail.href = mailLink(text.value); });

  const body = byId("sheet-body");
  body.replaceChildren(
    h("h2", { id: "sheet-title" }, b.address),
    h("p", { class: "facts" }, [
      b.borough, b.floors ? `${floors(b)}, ${kind(b)}` : kind(b), `built ${b.year}`, `${number(b.area)} sq ft`,
    ].join(" · ")),
    b.open ? h("p", { class: "pill open" }, "Open: no permit yet") : "",
    h("p", { class: "amount" },
      h("span", { class: "label" }, "About "),
      h("span", { class: "big-number", id: "big-number" }, number(b.trees)),
      h("span", { class: "label" }, " trees")),
    h("p", { class: "range" }, `A crew might save ${b.treesLow} to ${b.treesHigh} trees' worth.`),
    h("p", {}, `That is likely about ${aboutFeet(b.boardFeet)} board feet of old wood inside.`),
    b.oneFamily ? h("p", {}, "If this house is wooden, it could hold much more. The city's factors leave out walls.") : "",
    h("p", { class: "clock" }, clock(b, facts)),
    b.open ? track(b, facts.today) : "",
    h("label", { for: "message" }, "A message you can send"),
    text,
    h("div", { class: "actions" },
      h("button", { type: "button", class: "button main", click: () => void copy() }, "Copy message"), mail,
      on.save && h("button", { type: "button", class: "button", click: () => void on.save!() }, "Save this view"),
      h("button", { type: "button", class: "button sure", click: on.sure }, "How sure is this?")),
    h("p", { class: "source" }, `Filing ${b.id}, from the `,
      h("a", { href: "https://data.cityofnewyork.us/d/w9ak-ipjd", target: "_blank", rel: "noreferrer" }, "city's demolition filings"), "."),
  );
  byId("sheet").hidden = false;
  body.scrollTop = 0;
}
