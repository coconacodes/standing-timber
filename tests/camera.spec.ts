import { expect, test } from "@playwright/test";

// Chrome's own pretend camera: a green screen with a moving circle, and no joists.
test.use({ launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] }, permissions: ["camera"] });

test("the camera runs live, takes a photo, and is switched off when the screen closes", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => {
    const ask = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (c) => ((window as unknown as { cam: MediaStream }).cam = await ask(c));
  });
  const on = () => page.evaluate(() => (window as unknown as { cam: MediaStream }).cam.getTracks().some((t) => t.readyState === "live"));
  await page.click("#open-photo"); await page.click("#photo-camera");
  await expect(page.locator("#photo-live")).toHaveText("Point it straight up at the joists.", { timeout: 20_000 }); // the model has looked and found none
  expect(await on()).toBe(true);
  await page.click("#photo-take");
  await expect(page.locator("#photo-found")).toContainText("No even row of joists found");
  expect(await on()).toBe(false);
  await page.click("#photo-again"); await page.click("#photo-camera");
  await expect(page.locator(".photo-stage video")).toBeVisible();
  await page.click("#photo-close");
  await expect.poll(on, { timeout: 2_000 }).toBe(false);
});
