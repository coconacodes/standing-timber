// Writes src/data/saved-copy.json, shown only when the city's site does not answer.
import { writeFile } from "node:fs/promises";
import { withModules } from "./modules.mjs";

await withModules(async (load) => {
  const { filingsUrl, onePerBuilding } = await load("/src/data/filings.ts");
  const { propertyUrls } = await load("/src/data/property.ts");
  const { getJson, today, daysBefore } = await load("/src/data/load.ts");

  const savedOn = today();
  const filings = onePerBuilding(await getJson(filingsUrl(daysBefore(savedOn, 30))));
  if (filings.length === 0) throw new Error("The city returned no filings, so the old copy was kept.");
  const property = (await Promise.all(
    propertyUrls(filings.map((f) => f.bbl)).map((u) => getJson(u)))).flat();

  const row = (r) => "  " + JSON.stringify(r);
  await writeFile(new URL("../src/data/saved-copy.json", import.meta.url),
    `{\n "savedOn": "${savedOn}",\n "filings": [\n${filings.map(row).join(",\n")}\n ],\n "property": [\n${property.map(row).join(",\n")}\n ]\n}\n`);
  console.log(`Saved ${filings.length} filings and ${property.length} property records, dated ${savedOn}.`);
});
