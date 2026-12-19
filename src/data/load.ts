import { filingsUrl, onePerBuilding, type Filing } from "./filings";
import { propertyUrls, type Property } from "./property";
import { oldWood, type Building } from "../model/wood";

const TIMEOUT = 8000; // milliseconds for one request
const WAITS = [1000, 2000, 4000]; // before the second, third and fourth try

export type Batch = {
  buildings: Building[]; // likely old-wood buildings only
  newest: string; // the latest filing date in the data, YYYY-MM-DD
  savedOn: string | null; // set only when this is the saved copy
  permits: Map<string, string>; // filing number to the date its first permit was issued
};
export type SavedCopy = { savedOn: string; filings: Filing[]; property: Property[] };

// The tests pass their own versions of these.
export type Tools = {
  fetch: (url: string, init?: RequestInit) => Promise<Response>;
  wait: (ms: number) => Promise<void>;
  saved: () => Promise<SavedCopy>;
};
const tools: Tools = {
  fetch: (url, init) => fetch(url, init),
  wait: (ms) => new Promise((done) => setTimeout(done, ms)),
  saved: async () => (await import("./saved-copy.json")).default as SavedCopy,
};

// Dates are plain New York calendar dates, YYYY-MM-DD.
export const today = (now = new Date()): string =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(now);
const DAY = 86_400_000;
export const daysBefore = (date: string, days: number): string =>
  new Date(Date.parse(date) - days * DAY).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string): number =>
  Math.round((Date.parse(to) - Date.parse(from)) / DAY);

// Tries up to four times. Only a network error, a 429 or a 5xx is worth another try.
export async function getJson<T>(url: string, t: Tools = tools): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    let problem: Error, again = true;
    try {
      const reply = await t.fetch(url, { signal: AbortSignal.timeout(TIMEOUT) });
      if (reply.ok) return (await reply.json()) as T;
      problem = new Error(`The server answered ${reply.status}`);
      again = reply.status === 429 || reply.status >= 500;
    } catch (e) {
      problem = e instanceof Error ? e : new Error(String(e));
    }
    const pause = WAITS[attempt];
    if (!again || pause === undefined) throw problem;
    await t.wait(pause);
  }
}

function toBatch(filings: Filing[], property: Property[], savedOn: string | null): Batch {
  const newest = filings.reduce((latest, f) => {
    const day = f.filing_date.slice(0, 10);
    return day > latest ? day : latest;
  }, "");
  const permits = new Map(filings.flatMap((f) =>
    f.first_permit_date ? [[f.job_filing_number, f.first_permit_date.slice(0, 10)] as const] : []));
  return { buildings: oldWood(filings, property), newest, savedOn, permits };
}

async function readCity(days: number, t: Tools): Promise<Batch> {
  const rows = await getJson<Filing[]>(filingsUrl(daysBefore(today(), days)), t);
  const filings = onePerBuilding(rows);
  const parts = await Promise.all(
    propertyUrls(filings.map((f) => f.bbl)).map((u) => getJson<Property[]>(u, t)));
  return toBatch(filings, parts.flat(), null);
}

// Live first. The saved copy is used only when the city's site fails, and always carries its date.
export async function loadMonth(t: Tools = tools): Promise<Batch> {
  try {
    return await readCity(30, t);
  } catch {
    const saved = await t.saved();
    return toBatch(onePerBuilding(saved.filings), saved.property, saved.savedOn);
  }
}

export const loadYear = (t: Tools = tools): Promise<Batch> => readCity(365, t);

// The latest seven days that have filings. The city runs behind, so this does not start from today.
export const weekStart = (newest: string): string => daysBefore(newest, 6);
export const thisWeek = (b: Batch): Building[] =>
  b.newest ? b.buildings.filter((x) => x.filed >= weekStart(b.newest) && x.filed <= b.newest) : [];
