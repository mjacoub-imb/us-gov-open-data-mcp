/**
 * Pure-logic regressions for three problems the deal team hit in live use of
 * the deployed server (2026-12):
 *
 * 1. `census_population(state: "MI")` failed with a bare "Unexpected end of
 *    JSON input": Census answers an unknown geography with an empty 2xx body,
 *    and the shared client fed that straight to `JSON.parse`. Fixed twice
 *    over: state codes/names are converted to FIPS, and the shared client now
 *    explains empty/non-JSON bodies for every module (`parseJsonBody`).
 * 2. `census_population` defaulted to the 2023 ACS vintage while 2025 was out.
 *    The default is now derived from the clock (`newestPossibleAcs1Year`)
 *    with a 404 step-back, instead of a hardcoded year.
 * 3. `congress_search_bills` keyword search came back empty for ordinary
 *    topics: it scanned only 100 bills and OR-matched words, so results were
 *    both sparse and noisy. `filterBillsByQuery` now requires every term.
 */

import { describe, it, expect } from "vitest";
import { parseJsonBody } from "../src/shared/client.js";
import { toStateFips, normalizeGeo, newestPossibleAcs1Year } from "../src/apis/census/sdk.js";
import { filterBillsByQuery, scanForMatches } from "../src/apis/congress/sdk.js";

describe("parseJsonBody", () => {
  it("parses a normal JSON body", () => {
    expect(parseJsonBody("x", 200, '[["NAME"],["Michigan"]]')).toEqual([["NAME"], ["Michigan"]]);
  });

  it("explains an empty body instead of 'Unexpected end of JSON input'", () => {
    expect(() => parseJsonBody("census", 204, "")).toThrow(/census: upstream returned an empty response \(HTTP 204\)/);
    expect(() => parseJsonBody("census", 200, "  \n")).toThrow(/nothing matched the query/);
  });

  it("names a non-JSON body and includes a truncated excerpt", () => {
    expect(() => parseJsonBody("x", 200, "<html>error: unknown variable</html>")).toThrow(
      /x: upstream returned a non-JSON response \(HTTP 200\): <html>error: unknown variable/,
    );
  });
});

describe("toStateFips", () => {
  it.each([
    ["26", "26"],
    ["6", "06"],
    ["MI", "26"],
    ["mi", "26"],
    ["Michigan", "26"],
    ["new york", "36"],
    ["DC", "11"],
    ["Puerto Rico", "72"],
    ["*", "*"],
  ])("%s -> %s", (input, expected) => {
    expect(toStateFips(input)).toBe(expected);
  });

  it("passes unknown values through so the API reports them", () => {
    expect(toStateFips("Atlantis")).toBe("Atlantis");
  });
});

describe("normalizeGeo", () => {
  it("rewrites state clauses and leaves other levels alone", () => {
    expect(normalizeGeo("state:MI")).toBe("state:26");
    expect(normalizeGeo("state:MI,OH")).toBe("state:26,39");
    expect(normalizeGeo("state:MI county:*")).toBe("state:26 county:*");
    expect(normalizeGeo("state:mi+county:163")).toBe("state:26+county:163");
    expect(normalizeGeo("county:*")).toBe("county:*");
    expect(normalizeGeo("state:*")).toBe("state:*");
    expect(normalizeGeo("state:06")).toBe("state:06");
  });
});

describe("newestPossibleAcs1Year", () => {
  it("is always last calendar year", () => {
    expect(newestPossibleAcs1Year(new Date("2026-12-15T00:00:00Z"))).toBe(2025);
    expect(newestPossibleAcs1Year(new Date("2027-01-02T00:00:00Z"))).toBe(2026);
  });
});

describe("filterBillsByQuery", () => {
  const bills = [
    { title: "Pipeline Safety Act of 2025" },
    { title: "Highway Safety Improvement Act" },
    { title: "PIPELINE Permitting Reform" },
    { title: "Safety of pipeline workers and pipeline operators" },
  ];

  it("requires every word (AND), case-insensitive", () => {
    expect(filterBillsByQuery(bills, "pipeline safety").map(b => b.title)).toEqual([
      "Pipeline Safety Act of 2025",
      "Safety of pipeline workers and pipeline operators",
    ]);
  });

  it("treats a quoted phrase as one term", () => {
    expect(filterBillsByQuery(bills, '"pipeline safety"').map(b => b.title)).toEqual([
      "Pipeline Safety Act of 2025",
    ]);
  });

  it("returns everything for a blank query and tolerates missing titles", () => {
    expect(filterBillsByQuery(bills, "   ")).toHaveLength(4);
    expect(filterBillsByQuery([{}, { title: "Pipeline" }], "pipeline")).toEqual([{ title: "Pipeline" }]);
  });
});

describe("scanForMatches", () => {
  // 600 bills; every 10th title mentions "grid".
  const listing = Array.from({ length: 600 }, (_, i) => ({ id: i, title: i % 10 === 0 ? `Grid bill ${i}` : `Other ${i}` }));
  const fetchPage = async (offset: number, size: number) => listing.slice(offset, offset + size);

  it("stops at limit mid-page and reports the offset of the next unchecked bill", async () => {
    const r = await scanForMatches(fetchPage, "grid", { limit: 3, scanLimit: 1000 });
    expect(r.matches.map(b => b.id)).toEqual([0, 10, 20]);
    expect(r.stoppedBy).toBe("limit_reached");
    expect(r.nextOffset).toBe(21);
  });

  it("continuing from nextOffset yields the next matches with no gaps or repeats", async () => {
    const first = await scanForMatches(fetchPage, "grid", { limit: 3, scanLimit: 1000 });
    const second = await scanForMatches(fetchPage, "grid", { limit: 3, scanLimit: 1000, startOffset: first.nextOffset });
    expect(second.matches.map(b => b.id)).toEqual([30, 40, 50]);
  });

  it("distinguishes hitting the scan cap from exhausting the listing", async () => {
    const capped = await scanForMatches(fetchPage, "nomatch", { limit: 5, scanLimit: 300 });
    expect(capped).toMatchObject({ stoppedBy: "scan_cap", scanned: 300, nextOffset: 300, exhausted: false });
    const all = await scanForMatches(fetchPage, "nomatch", { limit: 5, scanLimit: 2500 });
    expect(all).toMatchObject({ stoppedBy: "exhausted", scanned: 600, exhausted: true });
  });
});
