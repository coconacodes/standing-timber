/// <reference types="node" />
import type { Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import type { Filing } from "../src/data/filings";

type City = { filings: Filing[]; property: object[] };
export const city = JSON.parse(readFileSync(new URL("./fixtures/city.json", import.meta.url), "utf8")) as City;

declare global {
  interface Window { __st?: { t: number; visibleTrees: number } }
}

const headers = { "access-control-allow-origin": "*" };

// Answers the city's two data sets from real saved rows, on 20 December 2026 in New York.
export async function useFixture(page: Page, filings = city.filings): Promise<void> {
  await page.clock.setFixedTime(new Date("2026-12-20T15:00:00Z"));
  await page.route("https://data.cityofnewyork.us/**", (route) =>
    route.fulfill({ headers, json: route.request().url().includes("w9ak-ipjd") ? filings : city.property }));
  await page.route("https://geosearch.planninglabs.nyc/**", (route) => route.abort());
}

type Place = [number: string, street: string, borough: string, lon: number, lat: number];
export async function useAddress(page: Page, typed: Record<string, string>, ...places: Place[]): Promise<void> {
  await page.route("https://geosearch.planninglabs.nyc/**", (route) => route.fulfill({
    headers,
    json: {
      geocoding: { query: { parsed_text: typed } },
      features: places.map(([housenumber, street, borough, lon, lat]) => ({
        geometry: { coordinates: [lon, lat] },
        properties: { housenumber, street, borough, postalcode: "10000", label: `${housenumber} ${street}, ${borough}, NY, USA` },
      })),
    },
  }));
}

export const rows = (page: Page) => page.locator("button.row");
export const search = async (page: Page, text: string) => {
  await page.fill("#address", text);
  await page.press("#address", "Enter");
};
export const reaches = (page: Page, t: number, timeout = 10_000) =>
  page.waitForFunction((at) => (window.__st?.t ?? 0) >= at, t, { timeout });
