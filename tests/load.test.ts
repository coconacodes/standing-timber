import { describe, expect, it, vi } from "vitest";
import city from "./fixtures/city.json";
import { daysBefore, getJson, loadMonth, thisWeek, today, weekStart, type SavedCopy, type Tools } from "../src/data/load";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const tools = (answer: (url: string) => Response | Promise<Response>) => ({
  fetch: vi.fn(async (url: string) => answer(url)),
  wait: vi.fn(async (_ms: number) => {}),
  saved: vi.fn(async () => ({ savedOn: "2026-12-20", ...city }) as SavedCopy),
}) satisfies Tools;
const live = (url: string) => json(url.includes("w9ak-ipjd") ? city.filings : city.property);

describe("dates", () => {
  it("uses the New York calendar day", () => {
    expect(today(new Date("2026-12-20T03:00:00Z"))).toBe("2026-12-19");
    expect(today(new Date("2026-12-20T06:00:00Z"))).toBe("2026-12-20");
  });
  it("counts days across a clock change", () => expect(daysBefore("2026-11-03", 7)).toBe("2026-10-27"));
});

describe("the month", () => {
  it("runs the week from the newest filing back six days", async () => {
    const month = await loadMonth(tools(live));
    expect(month.newest).toBe("2026-12-17");
    expect(weekStart(month.newest)).toBe("2026-12-11");
    expect(month.savedOn).toBeNull();
    expect(thisWeek(month).map((b) => b.address)).toEqual(["1361 1 Avenue", "151 14 Street", "130 East 30 Street"]);
  });
  it("retries a 503 three times, then shows the saved copy with its date", async () => {
    const t = tools(() => json({}, 503));
    const month = await loadMonth(t);
    expect(t.fetch).toHaveBeenCalledTimes(4);
    expect(t.wait.mock.calls.map(([ms]) => ms)).toEqual([1000, 2000, 4000]);
    expect(month.savedOn).toBe("2026-12-20");
    expect(month.buildings).toHaveLength(5);
  });
  it("does not touch the saved copy when the city answers on a later try", async () => {
    let calls = 0;
    const t = tools((url) => (++calls <= 2 ? json({}, 503) : live(url)));
    expect((await loadMonth(t)).savedOn).toBeNull();
    expect(t.saved).not.toHaveBeenCalled();
  });
});

describe("one request", () => {
  it("does not retry a 400", async () => {
    const t = tools(() => json({}, 400));
    await expect(getJson("x", t)).rejects.toThrow("400");
    expect(t.fetch).toHaveBeenCalledTimes(1);
  });
  it("retries a 429 and a network error", async () => {
    const answers = [() => json({}, 429), () => { throw new TypeError("offline"); }, () => json([1])];
    const t = tools(() => answers.shift()!());
    expect(await getJson("x", t)).toEqual([1]);
    expect(t.wait).toHaveBeenCalledTimes(2);
  });
});
