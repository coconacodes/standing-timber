import { layOut } from "../model/beams";
import type { Building } from "../model/wood";
import { DURATION } from "../scene/building";
import { byId } from "./dom";
import { aboutBeams, number } from "./words";

export const VIEWS = [["Building", 0], ["Beams", 2.8], ["Trees", DURATION]] as const;

const between = (t: number, from: number, to: number) => Math.min(1, Math.max(0, (t - from) / (to - from)));

// The words over the drawing at the moment t. The beams are a typical layout, never the estimate.
export function caption(b: Building, beams: number, t: number): [string, string] {
  if (t >= 4.9) {
    return [`about ${number(b.trees * between(t, 4.9, 6.9))} trees`, `a crew might save ${b.treesLow} to ${b.treesHigh} trees' worth`];
  }
  if (t >= 0.7) return [`about ${aboutBeams(beams * between(t, 0.7, 2.8))} beams`, "a typical layout for a building this size"];
  return [b.address, `built in ${b.year}`];
}

export function createPlayer(on: { show(t: number): void; replay(): void }) {
  const slider = byId<HTMLInputElement>("scrub");
  const buttons = VIEWS.map(([name, at]) => {
    const button = byId<HTMLButtonElement>(`view-${name.toLowerCase()}`);
    button.addEventListener("click", () => on.show(at));
    return { button, at, name };
  });
  slider.addEventListener("input", () => on.show(Number(slider.value)));
  byId("replay").addEventListener("click", on.replay);
  let building: Building | null = null, beams = 0;

  return {
    set(b: Building) {
      building = b;
      beams = layOut(b.area, b.front, b.floors).beams;
      byId("player").hidden = false;
    },
    time(t: number) {
      if (!building) return;
      slider.value = String(t);
      const near = [...buttons].reverse().find((v) => t >= v.at - 0.01)!;
      slider.setAttribute("aria-valuetext", near.name);
      for (const v of buttons) v.button.setAttribute("aria-pressed", String(Math.abs(v.at - t) < 0.01));
      const [big, small] = caption(building, beams, t);
      byId("counter").textContent = big;
      byId("counter-note").textContent = small;
    },
  };
}
