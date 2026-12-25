import { expect, test, type Page } from "@playwright/test";

const headers = { "access-control-allow-origin": "*" };
const LAT = 111_320, at = { lat: 51.5, lon: -0.07 }, k = LAT * Math.cos((at.lat * Math.PI) / 180);
const house = (id: number, x: number, tags = {}) => ({
  type: "way", id, tags: { building: "yes", ...tags },
  geometry: [[0, 0], [5.6, 0], [5.6, 9], [0, 9], [0, 0]].map(([a, b]) => ({ lon: at.lon + (x + a!) / k, lat: at.lat + (b! - 4) / LAT })),
});

// Every outside service is answered here, so the tests never depend on one being up.
async function world(page: Page, { map = "ok", cities = true } = {}) {
  await page.route("https://photon.komoot.io/**", (r) => r.fulfill({ headers, json: { features: r.request().url().includes("/reverse") ? [
    { geometry: { coordinates: [-0.07, 51.52] }, properties: { osm_type: "W", osm_id: "12", osm_value: "carpenter", name: "The Backup Joinery" } }] : [
    { geometry: { coordinates: [at.lon, at.lat] }, properties: { housenumber: "4", street: "High Street", city: "London", country: "United Kingdom", countrycode: "GB" } }] } }));
  const answer = (q: string) => (q.includes("craft")
    ? [{ type: "node", id: 9, lat: 51.51, lon: -0.07, tags: { craft: "joiner", name: "Oak & Sons", website: "https://oak.example" } }]
    : [house(1, -2, { "building:levels": "2" }), house(2, 12, { "building:levels": "12" })]);
  for (const host of ["overpass-api.de", "overpass.private.coffee", "overpass.kumi.systems"])
    await page.route(`https://${host}/**`, (r) => (map === "down" || (map === "busy" && host === "overpass-api.de")
      ? r.fulfill({ status: 504, headers, body: "busy" })
      : r.fulfill({ headers, json: { elements: answer(decodeURIComponent(r.request().postData() ?? "")) } })));
  await page.route("https://tiles.openfreemap.org/**", (r) => r.fulfill({ status: 503, headers, body: "" }));
  await page.route(/data\.(cityofchicago|seattle|austintexas)\.|opendata\.vancouver/, (r) => (cities && r.request().url().includes("seattle")
    ? r.fulfill({ headers, json: [{ permitnum: "7", applieddate: "2026-12-22T00:00:00.000", originaladdress1: "6026 43RD AVE NE", latitude: "51.5", longitude: "-0.07" }] })
    : r.fulfill({ status: 503, headers, body: "" })));
}
const find = async (page: Page) => {
  await page.fill("#address", "4 High Street, London");
  await page.press("#address", "Enter");
  await expect(page.locator("#sheet-title")).toHaveText("4 High Street");
};
const measure = async (page: Page) => {
  await page.fill("#m-wide", "50"); await page.fill("#m-deep", "200"); await page.fill("#m-apart", "400");
};

test("from an address to a measured list, a link and a poster", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const errors: string[] = [], hosts = new Set<string>();
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && !m.text().includes("503") && errors.push(m.text()));
  page.on("request", (r) => r.url().startsWith("http") && hosts.add(new URL(r.url()).host));
  await world(page);
  await page.goto("/");
  await find(page);
  await expect(page.locator("#big-number")).toHaveText(/^up to \d/); // nobody has seen wood yet
  await page.click("#wood-true");
  await expect(page.locator("#big-number")).toHaveText(/^\d+ to \d+$/);
  await measure(page);
  // 2 levels of 22 joists, each 5 m long: worked out by hand in world.test.ts
  await expect(page.locator("#lengths")).toHaveText("5 mup to 44");
  await expect(page.locator("#range")).toContainText("1.8 to 2.2 cubic metres");
  await page.fill("#need", "2.3");
  await expect(page.locator("#fits")).toHaveText("70 to 88 pieces");
  await page.click("text=Find who nearby may want it");
  await expect(page.locator(".takers")).toContainText("Oak & Sons");

  await page.click("#copy-link");
  const link = await page.evaluate(() => navigator.clipboard.readText());
  await expect(page.locator("#message")).toHaveValue(new RegExp("50 mm × 200 mm, set 400 mm apart"));

  await page.click("#make-poster");
  await page.fill("#reach", "555 0100");
  await expect(page.locator("#poster-reach")).toHaveText("Want them? 555 0100");
  await expect(page.locator("#poster-code path")).toHaveCount(1);
  await page.emulateMedia({ media: "print" });
  expect(await page.evaluate(() => getComputedStyle(document.getElementById("poster")!, "::backdrop").display)).toBe("none");
  await page.emulateMedia({ media: "screen" });
  expect(link).not.toContain("555");

  // The link opens the same survey with every outside service down.
  const other = await context.newPage();
  await other.route((u) => u.hostname !== "localhost", (r) => r.abort());
  await other.goto(link);
  await expect(other.locator("#sheet-title")).toHaveText("4 High Street");
  await expect(other.locator("#lengths")).toHaveText("5 mup to 44");
  await expect(other.locator("#sheet-body")).toContainText("Someone shared this survey");
  expect(errors).toEqual([]);
  for (const h of hosts) expect(["localhost:4173", "photon.komoot.io", "overpass-api.de", "tiles.openfreemap.org", "data.cityofchicago.org", "data.seattle.gov", "data.austintexas.gov", "opendata.vancouver.ca"]).toContain(h);
});

test("saying the floors are not wood takes every number away, and yes brings them back", async ({ page }) => {
  await world(page);
  await page.goto("/");
  await find(page);
  await page.click("#wood-false");
  await expect(page.locator("#range")).toContainText("No joists to save");
  await expect(page.locator("#m-wide")).toBeHidden();
  await page.click("#wood-true");
  await expect(page.locator("#m-wide")).toBeVisible();
  await expect(page.locator("#big-number")).toHaveText(/\d+ to \d+/);
});

test("tapping another outline switches to it, and a tall one gets a warning", async ({ page }) => {
  await world(page);
  await page.goto("/");
  await find(page);
  await page.locator(".plan path").nth(1).press("Enter");
  await expect(page.locator("#sheet-title")).toHaveText("Building near 4 High Street");
  await expect(page.locator(".warn")).toContainText("12 floors");
});

test("a size outside the limits is refused in plain words, and changes nothing", async ({ page }) => {
  await world(page);
  await page.goto("/");
  await find(page);
  await measure(page);
  const before = await page.locator("#range").textContent();
  await page.fill("#m-deep", "9000");
  await expect(page.locator("#tape-problem")).toHaveText("Depth should be between 50 mm and 600 mm.");
  await expect(page.locator("#range")).toHaveText(before!);
});

test("a busy map is asked elsewhere, and a dead one still leaves a way through", async ({ page }) => {
  await world(page, { map: "busy" });
  await page.goto("/");
  await find(page);
  await page.unrouteAll();
  await world(page, { map: "down", cities: false });
  await page.fill("#address", "4 High Street"); await page.press("#address", "Enter");
  await expect(page.locator("#answer")).toContainText("The map is busy");
  await page.click("text=Type its size instead");
  await page.fill("#size-name", "The old mill"); await page.fill("#size-long", "9"); await page.fill("#size-wide", "5.6");
  await page.click("text=Draw it");
  await expect(page.locator("#sheet-title")).toHaveText("The old mill");
});

test("carpenters are still found when the big map is down, and one address is never listed twice", async ({ page }) => {
  await world(page, { map: "down" });
  await page.goto("/");
  await page.click("text=Find who nearby may want it");
  await expect(page.locator("#takers li")).toContainText("The Backup Joinery");
  await expect(page.locator("#message")).toHaveValue(/^Subject: Old beams at Example: 94-96 Commercial Street/); // nobody measured the example
  await page.click("#make-poster"); await expect(page.locator("#poster-where")).toContainText("Example: 94-96"); await page.click("#poster >> text=Close");
  await expect(page.locator("#takers a")).toHaveAttribute("href", "https://www.openstreetmap.org/way/12");
  const flat = (city: string, lat: number, name?: string) => ({ geometry: { coordinates: [at.lon, lat] }, properties: { housenumber: "25", street: "Long Street", city, ...(name ? { name } : {}) } });
  await page.route("https://photon.komoot.io/api/**", (r) => r.fulfill({ headers, json: { features: [flat("Bath", 51.4), flat("Bath", 51.4001, "A shop"), flat("York", 54)] } }));
  await page.fill("#address", "25 Long Street"); await page.press("#address", "Enter");
  await expect(page.locator("#answer .choice")).toHaveText(["25 Long StreetBath", "25 Long StreetYork"]);
});

test("a demolition permit opens its building, and a missing city is named", async ({ page }) => {
  await world(page);
  await page.goto("/");
  await expect(page.locator("#list-note")).toContainText("No answer from Chicago, Austin, Vancouver");
  await page.locator("#list .row").first().click();
  await expect(page.locator("#sheet-title")).toHaveText("6026 43rd Ave NE");
  await expect(page.locator("#sheet-body")).toContainText("Someone applied to demolish it on 22 December 2026");
  await expect(page.locator("#m-wide")).toBeVisible();
  await expect(page.locator('label[for="m-wide"]')).toHaveText("Width (in)"); // an American address
});

test("our own model reads the example photo on the device, and the big one waits until asked", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (r) => { if (/huggingface|hf\.co|look\.worker/.test(r.url())) asked.push(r.url()); });
  await world(page);
  await page.goto("/");
  await page.click("#open-photo"); await page.click("#photo-sample");
  await expect(page.locator("#photo-found")).toContainText("joists marked", { timeout: 20_000 });
  expect(await page.locator(".joist-mark").count()).toBeGreaterThanOrEqual(4);
  await expect(page.locator("#photo-out")).toHaveText(/^Gap about \d+ mm/);
  await expect(page.locator(".depth")).toBeHidden();
  await page.click("text=AI view");
  await expect(page.locator(".depth")).toBeVisible();
  expect(asked).toEqual([]);
});

test("on a phone the photo screen fits, down to its main button", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await world(page);
  await page.goto("/");
  await page.click("#open-photo"); await page.click("#photo-sample");
  await expect(page.locator("#photo-found")).toContainText("joists marked", { timeout: 20_000 });
  for (const way of ["ai", "hand"]) {
    if (way === "hand") await page.click("#photo-hand");
    await expect(page.locator("#photo-use")).toBeInViewport({ ratio: 1 });
    for (const id of ["#photo-card", "#photo-use", "#photo-again"]) { const b = (await page.locator(id).boundingBox())!; expect(b.x + b.width).toBeLessThanOrEqual(378); }
  }
});

test("a photo can be marked by hand, with no model at all", async ({ page }) => {
  await world(page);
  await page.route("**/joists.worker*", (r) => r.fulfill({ contentType: "text/javascript", body: "self.onmessage = () => {};" })); // a model that never arrives
  await page.goto("/");
  await find(page);
  await page.click("#open-photo");
  const png = await page.evaluate(() => { const c = document.createElement("canvas"); c.width = 600; c.height = 400; c.getContext("2d")!.fillRect(0, 0, 600, 400); return c.toDataURL(); });
  await page.setInputFiles("#photo-file", { name: "ceiling.png", mimeType: "image/png", buffer: Buffer.from(png.split(",")[1]!, "base64") });
  await page.click("#photo-skip");
  await expect(page.locator("#photo-use")).toBeDisabled();
  await page.fill("#photo-known", "120"); // white starts at 72 pixels and gold at 240, so the gap is 400 mm once both are set
  const nudge = async (which: string) => { await page.locator(which).focus(); await page.keyboard.press("ArrowRight"); await page.keyboard.press("ArrowLeft"); };
  await expect(page.locator("#photo-out")).toHaveText("First drag the white ends into place.");
  await nudge(".known-end:not(.wide) >> nth=0");
  await expect(page.locator("#photo-out")).toHaveText("Now drag the gold ends into place.");
  await expect(page.locator("#photo-use")).toBeDisabled();
  await nudge(".known-end.wide >> nth=0");
  await expect(page.locator("#photo-out")).toHaveText(/^Gap about 400 mm/);
  const grip = page.locator(".known-end.wide").nth(1);
  await grip.focus(); await page.keyboard.press("Shift+ArrowRight"); await page.keyboard.press("Shift+ArrowRight"); await page.keyboard.press("Shift+ArrowRight");
  await expect(page.locator("#photo-out")).toHaveText(/^Gap about 450 mm/);
  await page.click("#photo-use");
  await expect(page.locator("#m-apart")).toHaveValue("450");
  await page.fill("#m-wide", "50"); await page.fill("#m-deep", "200");
  await expect(page.locator("#message")).toHaveValue(/marked by hand on a photo/);
});

test("a photo fills in the gap only when the person says so", async ({ page }) => {
  await world(page);
  // Stands in for the model: a ceiling with joists 60 pixels apart in a picture 518 wide.
  await page.route("**/joists.worker*", (r) => r.fulfill({ contentType: "text/javascript", body: `self.onmessage = ({ data }) => {
    const joists = [0, 1, 2, 3, 4, 5, 6].map((n) => ({ ends: [[79 + 60 * n, 0], [79 + 60 * n, 350]], wide: 20, n }));
    self.postMessage({ type: "seen", id: data.id, found: { joists, place: [1 / 60, 0, -79 / 60, 0, 0] }, map: new Float32Array(518 * 350), width: 518, height: 350, ms: 1 }); };` }));
  await page.goto("/");
  await find(page);
  await page.click("#open-photo");
  const png = await page.evaluate(() => { const c = document.createElement("canvas"); c.width = 518; c.height = 350; c.getContext("2d")!.fillRect(0, 0, 518, 350); return c.toDataURL(); });
  await page.setInputFiles("#photo-file", { name: "ceiling.png", mimeType: "image/png", buffer: Buffer.from(png.split(",")[1]!, "base64") });
  await expect(page.locator(".joist-mark").first()).toBeVisible();
  await expect(page.locator("#photo-use")).toBeDisabled(); // no size given yet
  await page.fill("#photo-known", "130");
  await expect(page.locator("#photo-out")).toHaveText("First drag the white ends into place."); // where it starts is only a guess
  await expect(page.locator("#photo-use")).toBeDisabled();
  await page.locator(".known-end").first().focus(); await page.keyboard.press("ArrowRight"); await page.keyboard.press("ArrowLeft");
  // the line lies over one 20-pixel joist, so 60 pixels is about 390 mm
  await expect(page.locator("#photo-out")).toHaveText(/^Gap about (3[6-9]0|4[0-2]0) mm/);
  await expect(page.locator("#m-apart")).toHaveValue("");
  // Pulling one end out makes the known length longer in the picture, so the gap gets smaller. Its grip must move that end only.
  const grip = (await page.locator(".known-end circle.ring:not(.under)").nth(1).boundingBox())!, x = grip.x + grip.width / 2, y = grip.y + grip.height / 2;
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + 30, y, { steps: 5 }); await expect(page.locator(".close-up")).toBeVisible();
  await expect(page.locator("#photo-out")).toHaveText(/^Gap about (1[5-9]0|2\d0) mm/);
  await page.mouse.move(x, y, { steps: 5 }); await page.mouse.up();
  await expect(page.locator("#photo-out")).toHaveText(/^Gap about (3[6-9]0|4[0-2]0) mm/);
  await page.click("#photo-use");
  await expect(page.locator("#m-apart")).toHaveValue(/^(3[6-9]0|4[0-2]0)$/);
  await expect(page.locator("#wood-true")).toHaveAttribute("aria-pressed", "true");
  await page.fill("#m-wide", "50"); await page.fill("#m-deep", "200");
  await expect(page.locator("#band-note")).toContainText("came from a photo");
  await expect(page.locator("#message")).toHaveValue(/read from a photo by an AI model/);
  await page.fill("#m-apart", "400"); // a tape beats a photo
  await expect(page.locator("#band-note")).toContainText("Measured.");
});

test("a damaged link says so and shows the example", async ({ page }) => {
  await world(page);
  await page.goto("/#b=AAAA");
  await expect(page.locator("#answer")).toContainText("damaged or cut short");
  await expect(page.locator("#sheet-title")).toHaveText("94-96 Commercial Street");
});

for (const [name, width, height] of [["phone", 390, 800], ["tablet", 768, 1024]] as const)
  test(`nothing runs off the side on a ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await world(page);
    await page.goto("/");
    await find(page);
    await page.fill("#m-wide", "50");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });

test("the two calipers never lie on top of each other when marking by hand", async ({ page }) => {
  await world(page);
  await page.goto("/");
  await page.click("#open-photo"); await page.click("#photo-sample");
  await expect(page.locator("#photo-found")).toContainText("joists marked", { timeout: 20_000 });
  await page.click("#photo-hand"); await page.fill("#photo-known", "140");
  const rings = await page.locator(".known-end circle.ring:not(.under)").evaluateAll((all) => all.map((c) => { const b = c.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2, b.width] as const; }));
  expect(rings).toHaveLength(4);
  rings.forEach(([x, y, wide], i) => rings.slice(0, i).forEach(([a, b]) => expect(Math.hypot(x - a, y - b)).toBeGreaterThan(wide * 1.1)));
  for (const kind of [".wide", ":not(.wide)"]) { // each can be picked up by its ring
    const b = (await page.locator(`.known-end${kind} circle.ring:not(.under)`).first().boundingBox())!, x = b.x + b.width / 2, y = b.y + b.height / 2;
    await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + 4, y - 9, { steps: 3 }); await page.mouse.move(x, y, { steps: 3 }); await page.mouse.up();
  }
  await expect(page.locator("#photo-out")).toHaveText(/^Gap about \d+ mm/);
});

test("a download that stands still is asked for again", async ({ page }) => {
  await world(page);
  let asked = 0;
  await page.route("**/*.onnx", (r) => (++asked === 1 ? undefined : r.continue())); // the first one never answers
  await page.goto("/");
  await page.click("#open-photo"); await page.click("#photo-sample");
  await expect(page.locator("#photo-busy")).toContainText(/Loading the AI, \d+%/);
  await expect(page.locator("#photo-found")).toContainText("joists marked", { timeout: 20_000 });
  expect(asked).toBe(2);
});

test("if the model can't load, the photo is still there to mark by hand", async ({ page }) => {
  await world(page);
  await page.route("**/*.onnx", (r) => r.fulfill({ status: 503, body: "" }));
  await page.goto("/");
  await page.click("#open-photo"); await page.click("#photo-sample");
  await expect(page.locator("#hand-note")).toContainText("mark this one yourself");
  await expect(page.locator(".known-end.wide").first()).toBeVisible();
});
