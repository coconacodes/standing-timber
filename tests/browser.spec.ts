import { expect, test } from "@playwright/test";
import { city, reaches, rows, search, useAddress, useFixture } from "./helpers";

test("the first row shows its trees within 10 seconds, with no errors and no other host", async ({ page }) => {
  const errors: string[] = [], urls: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("request", (r) => urls.push(r.url()));
  await useFixture(page);
  await page.goto("/new-york.html");
  await rows(page).first().click();
  await reaches(page, 7, 10_000);
  await expect(page.locator("#counter")).toHaveText("about 59 trees");
  await expect(page.locator("#live")).toContainText("About 59 trees inside 1361 1 Avenue. A crew might save 41 to 124 trees' worth.");
  expect(errors).toEqual([]);

  const hosts = new Set(urls.filter((u) => u.startsWith("http")).map((u) => new URL(u).host));
  expect([...hosts].sort()).toEqual(["data.cityofnewyork.us", "localhost:4173"]);
  const asked = urls.filter((u) => u.includes("w9ak-ipjd")).map((u) => new URL(u).searchParams.get("$select")!);
  expect(asked.length).toBeGreaterThan(0);
  for (const columns of asked) {
    expect(columns.split(",")).toHaveLength(13);
    expect(columns).not.toMatch(/owner|applicant|representative|description|email|phone/i);
  }
});

test("a misspelled address opens nothing and offers suggestions", async ({ page }) => {
  await useFixture(page);
  await useAddress(page, { housenumber: "1361", street: "Frist Avnue" }, ["1361", "ZEREGA AVENUE", "Bronx", -73.84, 40.84]);
  await page.goto("/new-york.html");
  await rows(page).first().waitFor();
  await search(page, "1361 Frist Avnue");
  await expect(page.locator("#answer")).toContainText("We couldn't find that exact address. Did you mean one of these?");
  await expect(page.locator("#answer .choice")).toHaveText(["1361 Zerega Avenue, Bronx, 10000"]);
  await expect(page.locator("#sheet")).toBeHidden();
});

test("an address near an open building opens it", async ({ page }) => {
  await useFixture(page);
  await useAddress(page, { housenumber: "120", street: "East 30 St" }, ["120", "EAST 30 STREET", "Manhattan", -73.9822, 40.7442]);
  await page.goto("/new-york.html");
  await search(page, "120 East 30 St");
  await expect(page.locator("#answer")).toContainText(/The nearest likely old-wood building is 130 East 30 Street, \d+ metres away\./);
  await expect(page.locator("#sheet-title")).toHaveText("130 East 30 Street");
  await expect(page.locator("button.row[aria-current]")).toContainText("130 East 30 Street");
});

test("an address far from any open building waits for a click", async ({ page }) => {
  await useFixture(page);
  await useAddress(page, { housenumber: "20", street: "West 34 St" }, ["20", "WEST 34 STREET", "Manhattan", -73.9857, 40.7484]);
  await page.goto("/new-york.html");
  await search(page, "20 West 34 St");
  await expect(page.locator("#answer")).toContainText("No likely old-wood building within 500 metres. The nearest is 130 East 30 Street, about 600 metres away.");
  await expect(page.locator("#sheet")).toBeHidden();
  await page.getByRole("button", { name: "Show 130 East 30 Street" }).click();
  await expect(page.locator("#sheet-title")).toHaveText("130 East 30 Street");
});

test("an address the city does not know gets a plain answer and three buildings", async ({ page }) => {
  await useFixture(page);
  await useAddress(page, {});
  await page.goto("/new-york.html");
  await rows(page).first().waitFor();
  await search(page, "qqqq zzzz");
  await expect(page.locator("#answer .notice")).toContainText("We couldn't find that address in New York City.");
  await expect(page.locator("#answer .choice")).toHaveCount(3);
});

test("with the address service down, the page searches its own buildings", async ({ page }) => {
  await useFixture(page);
  await page.goto("/new-york.html");
  await search(page, "1350 First Ave");
  await expect(page.locator("#answer")).toContainText(
    "Address search is not answering, so this only searches the buildings on this page.", { timeout: 15_000 });
  await expect(page.locator("#answer .choice")).toHaveText(["1361 1 Avenue, Manhattan"]);
});

test("a building with a permit is never called open", async ({ page }) => {
  await useFixture(page, city.filings.map((f) =>
    f.job_filing_number === "M01483495-I1" ? { ...f, first_permit_date: "2026-12-18T00:00:00.000" } : f));
  await page.goto("/new-york.html");
  await rows(page).first().click();
  const sheet = page.locator("#sheet-body");
  await expect(sheet).toContainText("The city issued a demolition permit on 18 December. This building may come down soon.");
  await expect(sheet).not.toContainText(/open:/i);
  expect(await page.inputValue("#message")).not.toContain("had not issued the permit");
});

test("the page works by keyboard alone", async ({ page }) => {
  await useFixture(page);
  await page.goto("/new-york.html");
  await rows(page).first().waitFor();
  await page.focus("#address");
  await page.keyboard.press("Tab"); // Find
  await page.keyboard.press("Tab"); // the first row
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(page.locator("#sheet-title")).toHaveText("130 East 30 Street");
  await page.focus(".sure");
  await page.keyboard.press("Enter");
  await expect(page.locator("#sure")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#sure")).toBeHidden();
  await expect(page.locator(".sure")).toBeFocused();
});

test("the city view totals the open buildings and goes back to one", async ({ page }) => {
  await useFixture(page);
  await page.goto("/new-york.html");
  await rows(page).first().waitFor();
  await page.click("#mode-year");
  await expect(page.locator("#counter")).toHaveText("5 buildings, about 193 trees, no permit yet"); // rounded once, not 59 + 57 + 35 + 27 + 14
  await expect(page.locator("#sheet")).toBeHidden();
  await rows(page).first().click();
  await expect(page.locator("#sheet-title")).toHaveText("1361 1 Avenue");
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test("everything fits one screen, and the list opens from the bottom", async ({ page }) => {
    await useFixture(page);
    await page.goto("/new-york.html");
    await rows(page).first().waitFor();
    const before = await page.locator("#view canvas").boundingBox();
    await page.click("#menu");
    await expect(page.locator("#all")).toBeVisible();
    await page.locator("#all button.row").nth(1).click();
    await expect(page.locator("#all")).toBeHidden();
    await expect(page.locator("#sheet-title")).toBeInViewport();
    expect(await page.locator("#view canvas").boundingBox()).toEqual(before);
    const { wide, tall } = await page.evaluate(() => ({
      wide: document.documentElement.scrollWidth, tall: document.documentElement.scrollHeight }));
    expect(wide).toBe(390);
    expect(tall).toBe(844);
    await page.keyboard.press("Escape");
    await expect(page.locator("#sheet")).toBeHidden();
  });
});

test("without WebGL the numbers still show", async ({ page }) => {
  await page.addInitScript(() => { HTMLCanvasElement.prototype.getContext = () => null; });
  await useFixture(page);
  await page.goto("/new-york.html");
  await rows(page).first().click();
  await expect(page.locator("#no-3d")).toBeVisible();
  await expect(page.locator("#big-number")).toHaveText("59");
});
