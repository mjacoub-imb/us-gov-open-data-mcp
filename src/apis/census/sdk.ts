/**
 * Census SDK — typed API client for the U.S. Census Bureau Data API.
 *
 * Standalone — no MCP server required. Usage:
 *
 *   import { queryCensus, searchVariables } from "us-gov-open-data-mcp/sdk/census";
 *
 *   const data = await queryCensus("2025/acs/acs1", "NAME,B01001_001E", "state:*");
 *   console.log(data.headers, data.rows);
 *
 * Requires CENSUS_API_KEY env var. Get one at https://api.census.gov/data/key_signup.html
 */

import { createClient } from "../../shared/client.js";

// ─── Client ──────────────────────────────────────────────────────────

const api = createClient({
  baseUrl: "https://api.census.gov/data",
  name: "census",
  auth: { type: "query", envParams: { key: "CENSUS_API_KEY" } },
  rateLimit: { perSecond: 3, burst: 10 },
  cacheTtlMs: 60 * 60 * 1000, // 1 hour — Census data updates annually
});

// ─── Types ───────────────────────────────────────────────────────────

/** Transformed Census query result: first row becomes headers, rest becomes rows. */
export interface CensusQueryResult {
  headers: string[];
  rows: string[][];
}

/** Census Variable. */
export interface CensusVariable {
  label?: string;
  concept?: string;
  predicateType?: string;
}

/** Census Variable Match. */
export interface CensusVariableMatch {
  id: string;
  label: string;
  concept: string;
}

/** Census Dataset. */
export interface CensusDataset {
  path: string;
  name: string;
  description: string;
}

// ─── Reference Data ──────────────────────────────────────────────────

/** Commonly used Census API variable codes. */
export const commonVariables = {
  NAME: "Geographic area name",
  B01001_001E: "Total population",
  B01002_001E: "Median age",
  B02001_002E: "White alone population",
  B02001_003E: "Black/African American alone",
  B03003_003E: "Hispanic/Latino population",
  B19013_001E: "Median household income",
  B19001_001E: "Household income distribution (total)",
  B19301_001E: "Per capita income",
  B25077_001E: "Median home value (owner-occupied)",
  B25064_001E: "Median gross rent",
  B25003_001E: "Housing tenure (total occupied)",
  B25003_002E: "Owner-occupied housing units",
  B25003_003E: "Renter-occupied housing units",
  B17001_002E: "Population below poverty level",
  B15003_022E: "Bachelor's degree",
  B15003_023E: "Master's degree",
  B15003_025E: "Doctorate degree",
  B23025_002E: "In labor force",
  B23025_005E: "Unemployed",
} as const;

/** Datasets. */
export const datasets: CensusDataset[] = [
  { path: "2025/acs/acs1", name: "ACS 1-Year (2025)", description: "American Community Survey 1-year estimates — areas of 65K+ population. Newer years appear ~each September" },
  { path: "2024/acs/acs5", name: "ACS 5-Year (2020-2024)", description: "American Community Survey 5-year estimates — all geographies down to tract" },
  { path: "2024/acs/acs1", name: "ACS 1-Year (2024)", description: "ACS 1-year 2024" },
  { path: "2020/dec/pl", name: "Decennial 2020 PL", description: "2020 Census redistricting data" },
  { path: "2020/dec/dhc", name: "Decennial 2020 DHC", description: "2020 Census demographic and housing characteristics" },
  { path: "2010/dec/sf1", name: "Decennial 2010 SF1", description: "2010 Census Summary File 1" },
  { path: "2021/pep/population", name: "Population Estimates (2021)", description: "Annual population estimates (variable POP_2021). 2021 is the last PEP vintage on the Data API; later vintages (e.g. 2023/pep/population) return 404, so use ACS 1-year for recent years" },
  { path: "2017/ecnbasic", name: "Economic Census (2017)", description: "Economic Census basic data" },
];

// ─── State codes ─────────────────────────────────────────────────────

/** State/territory FIPS codes keyed by USPS abbreviation. */
export const STATE_FIPS: Record<string, string> = {
  AL: "01", AK: "02", AZ: "04", AR: "05", CA: "06", CO: "08", CT: "09", DE: "10",
  DC: "11", FL: "12", GA: "13", HI: "15", ID: "16", IL: "17", IN: "18", IA: "19",
  KS: "20", KY: "21", LA: "22", ME: "23", MD: "24", MA: "25", MI: "26", MN: "27",
  MS: "28", MO: "29", MT: "30", NE: "31", NV: "32", NH: "33", NJ: "34", NM: "35",
  NY: "36", NC: "37", ND: "38", OH: "39", OK: "40", OR: "41", PA: "42", RI: "44",
  SC: "45", SD: "46", TN: "47", TX: "48", UT: "49", VT: "50", VA: "51", WA: "53",
  WV: "54", WI: "55", WY: "56", AS: "60", GU: "66", MP: "69", PR: "72", VI: "78",
};

const STATE_NAMES: Record<string, string> = {
  alabama: "AL", alaska: "AK", arizona: "AZ", arkansas: "AR", california: "CA",
  colorado: "CO", connecticut: "CT", delaware: "DE", "district of columbia": "DC",
  florida: "FL", georgia: "GA", hawaii: "HI", idaho: "ID", illinois: "IL",
  indiana: "IN", iowa: "IA", kansas: "KS", kentucky: "KY", louisiana: "LA",
  maine: "ME", maryland: "MD", massachusetts: "MA", michigan: "MI", minnesota: "MN",
  mississippi: "MS", missouri: "MO", montana: "MT", nebraska: "NE", nevada: "NV",
  "new hampshire": "NH", "new jersey": "NJ", "new mexico": "NM", "new york": "NY",
  "north carolina": "NC", "north dakota": "ND", ohio: "OH", oklahoma: "OK",
  oregon: "OR", pennsylvania: "PA", "rhode island": "RI", "south carolina": "SC",
  "south dakota": "SD", tennessee: "TN", texas: "TX", utah: "UT", vermont: "VT",
  virginia: "VA", washington: "WA", "west virginia": "WV", wisconsin: "WI",
  wyoming: "WY", "american samoa": "AS", guam: "GU", "northern mariana islands": "MP",
  "puerto rico": "PR", "u.s. virgin islands": "VI", "virgin islands": "VI",
};

/**
 * Normalize a state given as FIPS ("26", "6"), USPS code ("MI", "mi") or name
 * ("Michigan") to the two-digit FIPS code the Census API requires. `*` and
 * anything unrecognized pass through unchanged, so the API's own error (now a
 * readable one, see `parseJsonBody`) still reaches the caller.
 */
export function toStateFips(input: string): string {
  const v = input.trim();
  if (v === "*" || v === "") return v;
  if (/^\d{1,2}$/.test(v)) return v.padStart(2, "0");
  const upper = v.toUpperCase();
  if (STATE_FIPS[upper]) return STATE_FIPS[upper];
  const abbr = STATE_NAMES[v.toLowerCase()];
  return abbr ? STATE_FIPS[abbr] : v;
}

/**
 * Rewrite `state:<x>` clauses in a Census `for`/`in` geography string so that
 * USPS codes and names become FIPS codes, e.g. `state:MI` → `state:26`,
 * `state:MI county:*` → `state:26 county:*`. Comma lists are handled
 * (`state:MI,OH`). Other geography levels are left untouched. Multi-word
 * names (`state:New York`) are not split-safe here; use the code or FIPS.
 */
export function normalizeGeo(geo: string): string {
  return geo
    .split(/(\s+|\+)/)
    .map(tok =>
      /^state:/i.test(tok)
        ? `state:${tok.slice(6).split(",").map(toStateFips).join(",")}`
        : tok,
    )
    .join("");
}

// ─── Vintages ────────────────────────────────────────────────────────

/**
 * Most recent ACS 1-year vintage worth trying first. ACS 1-year data for year
 * Y is published around September of Y+1, so the newest possible vintage is
 * always last calendar year; `queryLatestAcs1` falls back a year at a time
 * until one exists. Computed, not hardcoded, so the default never goes stale.
 */
export function newestPossibleAcs1Year(now: Date = new Date()): number {
  return now.getUTCFullYear() - 1;
}

// ─── Public API ──────────────────────────────────────────────────────

/**
 * Query the Census Bureau Data API.
 * The raw API returns a 2D string array; this transforms it into { headers, rows }.
 */
export async function queryCensus(
  dataset: string,
  variables: string,
  forGeo: string,
  inGeo?: string,
  extra?: Record<string, string>,
): Promise<CensusQueryResult> {
  const norm = dataset.startsWith("/") ? dataset : `/${dataset}`;
  const params: Record<string, string> = { get: variables, for: normalizeGeo(forGeo) };
  if (inGeo) params.in = normalizeGeo(inGeo);
  if (extra) Object.assign(params, extra);

  const raw = await api.get<string[][]>(norm, params);
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new Error("census: empty response — no data returned");
  }
  return { headers: raw[0], rows: raw.slice(1) };
}

/**
 * Run an ACS 1-year query against the newest published vintage. Tries last
 * calendar year first and steps back (at most 3 years) while the dataset
 * doesn't exist yet (HTTP 404), so the result tracks Census release timing
 * without a code change each September.
 */
export async function queryLatestAcs1(
  variables: string,
  forGeo: string,
  inGeo?: string,
): Promise<CensusQueryResult & { year: number }> {
  const start = newestPossibleAcs1Year();
  let lastErr: unknown;
  for (let y = start; y > start - 3; y--) {
    try {
      const data = await queryCensus(`${y}/acs/acs1`, variables, forGeo, inGeo);
      return { ...data, year: y };
    } catch (err) {
      lastErr = err;
      if (!/HTTP 404/.test(String((err as Error)?.message ?? err))) throw err;
    }
  }
  throw lastErr;
}

/**
 * Search for Census variable names/codes by keyword within a dataset.
 * Fetches the dataset's variables.json and filters locally.
 */
export async function searchVariables(
  dataset: string,
  keyword: string,
  maxResults = 20,
): Promise<CensusVariableMatch[]> {
  const norm = dataset.startsWith("/") ? dataset : `/${dataset}`;
  const data = await api.get<{ variables: Record<string, CensusVariable> }>(`${norm}/variables.json`);

  const kw = keyword.toLowerCase();
  const matches: CensusVariableMatch[] = [];
  for (const [id, info] of Object.entries(data.variables)) {
    const label = info.label || "";
    const concept = info.concept || "";
    if (
      label.toLowerCase().includes(kw) ||
      concept.toLowerCase().includes(kw) ||
      id.toLowerCase().includes(kw)
    ) {
      matches.push({ id, label, concept });
      if (matches.length >= maxResults) break;
    }
  }
  return matches;
}

/** Clear cached responses. */
export function clearCache(): void {
  api.clearCache();
}
