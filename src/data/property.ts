import { CITY } from "./filings";

export type Property = {
  bbl: string; address?: string; yearbuilt?: string; bldgclass?: string;
  numfloors?: string; bldgarea?: string; bldgfront?: string; bldgdepth?: string;
};

export const lot = (bbl?: string): number => Math.trunc(Number(bbl ?? 0)) || 0;

// One request per 150 lots. Lot numbers come back as "1014480023.00000000".
export function propertyUrls(bbls: (string | undefined)[]): string[] {
  const lots = [...new Set(bbls.map(lot).filter(Boolean))];
  const urls: string[] = [];
  for (let i = 0; i < lots.length; i += 150) {
    urls.push(`${CITY}/64uk-42ks.json?` + new URLSearchParams({
      $select: "bbl,address,yearbuilt,bldgclass,numfloors,bldgarea,bldgfront,bldgdepth",
      $where: `bbl in (${lots.slice(i, i + 150).join(",")})`,
      $limit: "500",
    }));
  }
  return urls;
}
