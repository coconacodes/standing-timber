import { layOut } from "../model/beams";
import type { Building } from "../model/wood";
import { DURATION } from "../scene/building";
import { byId } from "./dom";
import { aboutBeams, number, shortDate } from "./words";

export const VIEWS = [["Building", 0], ["Beams", 2.8], ["Trees", DURATION]] as const;

// The tree count runs for 900 milliseconds, easing out, once the first trees stand.
const COUNT_FROM = 5.33, COUNT_FOR = 0.9;
export const counted = (trees: number, t: number) =>
  Math.round(trees * (1 - (1 - Math.min(1, Math.max(0, (t - COUNT_FROM) / COUNT_FOR))) ** 3));

const between = (t: number, from: number, to: number) => Math.min(1, Math.max(0, (t - from) / (to - from)));

// The words over the drawing at the moment t. The beams are a typical layout, never the estimate.
export function caption(b: Building, beams: number, t: number): [string, string] {
  if (t >= COUNT_FROM) {
    return [`about ${number(counted(b.trees, t))} trees`, `a crew might save ${b.treesLow} to ${b.treesHigh} trees' worth`];
  }
  if (t >= 0.7) return [`about ${aboutBeams(beams * between(t, 0.7, 2.8))} beams`, "a typical layout for a building this size"];
  return [b.address, `filed ${shortDate(b.filed, b.filed)}, built in ${b.year}`];
}

export function createPlayer(on: { show(t: number): void; replay(): void }) {
  let building: Building | null = null, beams = 0, counting = false;
  const show = (t: number) => {
    if (building && counting) byId("big-number").textContent = number(building.trees);
    counting = false;
    on.show(t);
  };
  const slider = byId<HTMLInputElement>("scrub");
  const buttons = VIEWS.map(([name, at]) => {
    const button = byId<HTMLButtonElement>(`view-${name.toLowerCase()}`);
    button.addEventListener("click", () => show(at));
    return { button, at, name };
  });
  slider.addEventListener("input", () => show(Number(slider.value)));
  byId("replay").addEventListener("click", on.replay);

  return {
    // The notice counts up only while the drawing first plays. After that it always shows the estimate.
    set(b: Building, playing: boolean) {
      counting = playing;
      building = b;
      beams = layOut(b.area, b.front, b.floors).beams;
      byId("player").hidden = false;
    },
    time(t: number) {
      if (!building) return;
      const big = document.getElementById("big-number");
      if (counting && big) {
        const n = counted(building.trees, t);
        big.textContent = t < COUNT_FROM ? "–" : number(n);
        if (n === building.trees) counting = false;
      }
      slider.value = String(t);
      const near = [...buttons].reverse().find((v) => t >= v.at - 0.01)!;
      slider.setAttribute("aria-valuetext", near.name);
      for (const v of buttons) v.button.setAttribute("aria-pressed", String(Math.abs(v.at - t) < 0.01));
      const [line, under] = caption(building, beams, t);
      byId("counter").textContent = line;
      byId("counter-note").textContent = under;
    },
  };
}
