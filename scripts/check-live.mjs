// Compares the live city data with the run of 20 December 2026. The city edits its records, so 3% is allowed.
import { withModules } from "./modules.mjs";

const EXPECTED = { "rows": 1247, "likely old-wood buildings": 309, "board feet": 2030213, "trees": 5801 };
const ALLOWED = 0.03;

const passed = await withModules(async (load) => {
  const { filingsUrl, onePerBuilding } = await load("/src/data/filings.ts");
  const { propertyUrls } = await load("/src/data/property.ts");
  const { oldWood } = await load("/src/model/wood.ts");
  const { getJson } = await load("/src/data/load.ts");

  const rows = await getJson(filingsUrl("2025-12-18", "2026-12-18"));
  const filings = onePerBuilding(rows);
  const property = (await Promise.all(
    propertyUrls(filings.map((f) => f.bbl)).map((u) => getJson(u)))).flat();
  const found = oldWood(filings, property);
  const feet = found.reduce((sum, b) => sum + b.boardFeet, 0);
  const live = {
    "rows": rows.length, "likely old-wood buildings": found.length,
    "board feet": Math.round(feet), "trees": Math.round(feet / 350),
  };
  let ok = true;
  for (const [name, expected] of Object.entries(EXPECTED)) {
    const off = live[name] / expected - 1, fine = Math.abs(off) <= ALLOWED;
    ok &&= fine;
    console.log(`${fine ? "pass" : "FAIL"}  ${name}: ${live[name]} live, ${expected} expected, ${(off * 100).toFixed(2)}% off`);
  }
  console.log(`info  still open: ${found.filter((b) => b.open).length} (199 on 20 December 2026, not tested)`);
  return ok;
});
process.exitCode = passed ? 0 : 1;
