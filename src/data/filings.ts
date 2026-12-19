export const CITY = "https://data.cityofnewyork.us/resource";

// Only these 13 columns are requested, so no name, email or free text reaches the page.
const COLUMNS = [
  "job_filing_number", "filing_date", "house_no", "street_name", "borough",
  "bin", "bbl", "existing_stories", "total_construction_floor_area",
  "first_permit_date", "signoff_date", "latitude", "longitude",
];

// The city leaves empty columns out of a row, so everything except the first two is optional.
export type Filing = { job_filing_number: string; filing_date: string } & {
  [k in "house_no" | "street_name" | "borough" | "bin" | "bbl" | "existing_stories"
    | "total_construction_floor_area" | "first_permit_date" | "signoff_date"
    | "latitude" | "longitude"]?: string;
};

const has = (field: string, words: string[]) =>
  words.map((w) => `upper(${field}) like '%${w}%'`).join(" OR ");
const garage = has("job_description", ["GARAGE", "SHED", "ACCESSORY", "CARPORT"]);
const home = has("job_description", ["HOUSE", "DWELLING", "BUILDING AND", "RESIDENCE"]);

// from and to are YYYY-MM-DD; to is exclusive and optional.
export function filingsUrl(from: string, to?: string): string {
  return `${CITY}/w9ak-ipjd.json?` + new URLSearchParams({
    $select: COLUMNS.join(","),
    $where: [
      "job_type='Full Demolition'",
      "job_filing_number like '%-I1'", // first filings only
      "filing_status != 'Filing Withdrawn'",
      `filing_date >= '${from}T00:00:00'`,
      ...(to ? [`filing_date < '${to}T00:00:00'`] : []),
      // The city's server drops garages and sheds, so their descriptions are never downloaded.
      `NOT (${has("house_no", ["GAR", "SHED"])})`,
      `(job_description is null OR NOT (${garage}) OR ${home})`,
    ].join(" AND "),
    $order: "filing_date DESC",
    $limit: "5000",
  });
}

// One filing per building, the newest. Rows arrive newest first.
export function onePerBuilding(rows: Filing[]): Filing[] {
  const seen = new Set<string>();
  return rows.filter((r) => {
    const real = r.bin && !r.bin.endsWith("000000"); // a BIN ending in 000000 is a placeholder
    const key = real ? r.bin! : `${r.house_no}|${r.street_name}|${r.bbl}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
