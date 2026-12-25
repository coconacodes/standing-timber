import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { city, reaches, rows, useFixture } from "./helpers";

test("first paint has no layout shift", async ({ page }) => {
  await useFixture(page);
  await page.goto("/new-york.html");
  const shift = await page.evaluate(() => new Promise<number>((done) => {
    let total = 0;
    new PerformanceObserver((seen) => {
      for (const e of seen.getEntries() as (PerformanceEntry & { hadRecentInput: boolean; value: number })[]) {
        if (!e.hadRecentInput) total += e.value;
      }
    }).observe({ type: "layout-shift", buffered: true });
    setTimeout(() => done(total), 2000);
  }));
  expect(shift).toBeLessThan(0.05);
});

test("the list skeleton is the same height as the real rows", async ({ page }) => {
  await useFixture(page);
  let answer = () => {};
  const held = new Promise<void>((go) => { answer = go; });
  await page.route("https://data.cityofnewyork.us/**", async (route) => { await held; await route.fallback(); });
  await page.goto("/new-york.html");
  await expect(page.locator(".skeleton-row")).toHaveCount(17);
  await expect(page.locator("#waiting")).toBeVisible();
  await expect(page.locator("#sheet")).toBeHidden();
  const skeleton = (await page.locator(".skeleton-row").first().boundingBox())!;
  answer();
  await rows(page).first().waitFor();
  const real = (await rows(page).first().boundingBox())!;
  expect(Math.abs(skeleton.height - real.height)).toBeLessThan(2);
  expect(Math.abs(skeleton.y - real.y)).toBeLessThan(2);
});

test("the frame at 5.5 seconds has at least 10 trees", async ({ page }) => {
  await useFixture(page);
  await page.goto("/new-york.html");
  await rows(page).first().click();
  await reaches(page, 5.5);
  expect(await page.evaluate(() => window.__st!.visibleTrees)).toBeGreaterThanOrEqual(10);
});

test("the number counts up and lands on 59", async ({ page }) => {
  await useFixture(page);
  await page.goto("/new-york.html");
  await rows(page).first().click();
  const seen = await page.evaluate(() => new Promise<string[]>((done) => {
    const values: string[] = [], el = document.querySelector(".call-sheet .big-number")!;
    const timer = setInterval(() => {
      values.push(el.textContent!);
      if (el.textContent === "59") { clearInterval(timer); done(values); }
    }, 50);
  }));
  expect(seen[0]).not.toBe("59");
  expect(seen.at(-1)).toBe("59");
  const counts = seen.map(Number).filter((n) => n > 0);
  expect(new Set(counts).size).toBeGreaterThan(3);
  expect([...counts].sort((a, b) => a - b)).toEqual(counts);
});

test("every stop on the Tab key has a visible focus ring", async ({ page }) => {
  await useFixture(page);
  await page.goto("/new-york.html");
  await rows(page).first().click();
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  const stops = new Set<string>();
  for (let i = 0; i < 22; i++) {
    await page.keyboard.press("Tab");
    const stop = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement;
      return el === document.body ? null
        : { name: el.id || el.textContent!, width: getComputedStyle(el).outlineWidth, style: getComputedStyle(el).outlineStyle };
    });
    if (!stop) continue;
    stops.add(stop.name);
    expect(stop, stop.name).toMatchObject({ width: "2px", style: "solid" });
  }
  expect(stops.size).toBeGreaterThan(14);
});

test("reduced motion shows the trees, not the animation", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await useFixture(page);
  await page.goto("/new-york.html");
  await rows(page).first().click();
  await page.waitForTimeout(200);
  expect(await page.evaluate(() => window.__st?.t)).toBe(7);
  await expect(page.locator("#big-number")).toHaveText("59");
  await page.click("#view-beams");
  expect(await page.evaluate(() => window.__st?.t)).toBe(2.8);
});

test("an empty week shows the past 30 days, not a blank", async ({ page }) => {
  // The newest filing is a 1955 house, and nothing else that week holds old wood.
  await useFixture(page, city.filings.filter((f) =>
    f.job_filing_number === "S01503552-I1" || f.filing_date < "2026-12-11"));
  await page.goto("/new-york.html");
  await rows(page).first().waitFor();
  await expect(page.locator("#list-title")).toHaveText("No old-wood filings this week");
  await expect(page.locator(".empty-notice")).toContainText("past 30 days");
  await expect(page.locator("#pill")).toHaveText("PAST 30 DAYS");
});

test("with the city down, the banner and the saved copy show, and a retry brings live data back", async ({ page }) => {
  await useFixture(page);
  let down = true;
  await page.route("https://data.cityofnewyork.us/**", (route) => (down ? route.abort() : route.fallback()));
  await page.goto("/new-york.html");
  await expect(page.locator(".banner")).toContainText(/Saved copy from \d+ \w+\. The city's site is not answering\./, { timeout: 15_000 });
  expect(await rows(page).count()).toBeGreaterThan(0);
  await expect(page.locator("#pill")).toBeHidden(); // never LIVE on saved data
  await rows(page).first().click();
  await expect(page.locator(".banner")).toBeVisible();

  down = false;
  await page.click("#retry");
  await expect(page.locator(".banner")).toBeHidden();
  await expect(page.locator("#pill")).toContainText("LIVE");
});

test("with the city and the saved copy both gone, the page says so", async ({ page }) => {
  await useFixture(page);
  await page.route("https://data.cityofnewyork.us/**", (route) => route.abort());
  await page.route("**/saved-copy*", (route) => route.abort());
  await page.goto("/new-york.html");
  await expect(page.locator("#list .notice")).toContainText("the saved copy could not load", { timeout: 15_000 });
  await expect(page.getByRole("button", { name: "Retry" })).toBeVisible();
});

test("the copy toast says Copied and does not stack", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await useFixture(page);
  await page.goto("/new-york.html");
  await rows(page).first().click();
  const copy = page.getByRole("button", { name: "Copy message" });
  await copy.click();
  await copy.click();
  await expect(page.locator(".toast")).toHaveText("Copied");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("1361 1 Avenue");
  await expect(page.locator(".toast")).toHaveText("", { timeout: 4000 });
});

test("Save this view downloads a 1440 by 900 picture", async ({ page }) => {
  await useFixture(page);
  await page.goto("/new-york.html");
  await rows(page).first().click();
  await reaches(page, 7);
  const saved = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save this view" }).click();
  const file = await saved;
  expect(file.suggestedFilename()).toBe("standing-timber-1361-1-avenue.png");
  const png = readFileSync(await file.path());
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1440, 900]);
  if (process.env.SCREENS) await file.saveAs("test-results/saved-view.png");
});

// SCREENS=1 refreshes the pictures in docs/screens that the README shows, from the live city data.
test("the drawing at its main moments", async ({ page }) => {
  if (!process.env.SCREENS) await useFixture(page);
  await page.goto("/new-york.html");
  await rows(page).first().waitFor();
  const known = rows(page).filter({ hasText: "1361 1 Avenue" });
  await (await known.count() ? known : rows(page).first()).click();
  await reaches(page, 7);
  const pictures = new Set<string>();
  for (const t of [0, 2.8, 4.4, 5.5, 7]) {
    await page.locator("#scrub").evaluate((el, at) => {
      (el as HTMLInputElement).value = String(at);
      el.dispatchEvent(new Event("input"));
    }, t);
    await page.waitForTimeout(250);
    const path = process.env.SCREENS ? `docs/screens/t-${t}.png` : undefined;
    pictures.add((await page.screenshot({ path })).toString("base64"));
  }
  expect(pictures.size).toBe(5);
});
