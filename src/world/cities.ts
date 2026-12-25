import type { Place } from "./map";

// Cities that publish demolition permits openly, with a position and no key.
// Only the number, date, address and position are asked for. Never an owner, applicant, contractor or description.
export type Notice = Place & { id: string; date: string };
type Record_ = Record<string, string | number | { lat: number; lon: number } | null | undefined>;
export type City = { name: string; country: string; says: string; source: string; url: string; read(r: Record_): Notice | null };

const COUNT = 25;
const tidy = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase().replace(/(^|[\s-])([a-z])/g, (_, a, b) => a + b.toUpperCase())
  .replace(/\b(Ne|Nw|Se|Sw)\b/g, (d) => d.toUpperCase());
const socrata = (host: string, set: string, columns: string, where: string, date: string) =>
  `https://${host}/resource/${set}.json?${new URLSearchParams({ $select: columns, $where: `${where} AND latitude IS NOT NULL AND ${date} IS NOT NULL`, $order: `${date} DESC`, $limit: String(COUNT) })}`;

function notice(city: string, country: string, id: unknown, date: unknown, address: string, lat: unknown, lon: unknown): Notice | null {
  const y = Number(lat), x = Number(lon), day = String(date ?? "").slice(0, 10);
  if (!address || !y || !x || !/^\d{4}-\d\d-\d\d$/.test(day)) return null;
  return { id: String(id), date: day, name: tidy(address), under: city, country, lat: y, lon: x };
}

export const CITIES: City[] = [
  {
    name: "Chicago", country: "US", says: "permit issued", source: "https://data.cityofchicago.org/d/ydr8-5enu",
    url: socrata("data.cityofchicago.org", "ydr8-5enu", "permit_,issue_date,street_number,street_direction,street_name,latitude,longitude", "permit_type='PERMIT - WRECKING/DEMOLITION'", "issue_date"),
    read: (r) => notice("Chicago", "US", r.permit_, r.issue_date, [r.street_number, r.street_direction, r.street_name].filter(Boolean).join(" "), r.latitude, r.longitude),
  },
  {
    name: "Seattle", country: "US", says: "applied", source: "https://data.seattle.gov/d/76t5-zqzr",
    url: socrata("data.seattle.gov", "76t5-zqzr", "permitnum,applieddate,originaladdress1,latitude,longitude", "permittypedesc='Demolition'", "applieddate"),
    read: (r) => notice("Seattle", "US", r.permitnum, r.applieddate, String(r.originaladdress1 ?? ""), r.latitude, r.longitude),
  },
  {
    name: "Austin", country: "US", says: "applied", source: "https://data.austintexas.gov/d/3syk-w9eu",
    url: socrata("data.austintexas.gov", "3syk-w9eu", "permit_number,applieddate,original_address1,latitude,longitude", "work_class='Demolition'", "applieddate"),
    read: (r) => notice("Austin", "US", r.permit_number, r.applieddate, String(r.original_address1 ?? ""), r.latitude, r.longitude),
  },
  {
    name: "Vancouver", country: "CA", says: "permit issued", source: "https://opendata.vancouver.ca/explore/dataset/issued-building-permits/",
    url: `https://opendata.vancouver.ca/api/explore/v2.1/catalog/datasets/issued-building-permits/records?${new URLSearchParams({ select: "permitnumber,issuedate,address,geo_point_2d", where: 'typeofwork like "Demolition"', order_by: "issuedate desc", limit: String(COUNT) })}`,
    read: (r) => {
      const p = r.geo_point_2d as { lat: number; lon: number } | null;
      return notice("Vancouver", "CA", r.permitnumber, r.issuedate, String(r.address ?? "").split(",")[0]!, p?.lat, p?.lon);
    },
  },
];

export async function notices(city: City): Promise<Notice[]> {
  const reply = await fetch(city.url, { signal: AbortSignal.timeout(15_000) });
  if (!reply.ok) throw new Error(`The server answered ${reply.status}`);
  const data = (await reply.json()) as Record_[] | { results: Record_[] };
  const seen = new Set<string>();
  return (Array.isArray(data) ? data : data.results).map(city.read)
    .filter((n): n is Notice => n !== null && !seen.has(n.name) && !!seen.add(n.name));
}
