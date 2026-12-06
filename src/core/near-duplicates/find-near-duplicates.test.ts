import { describe, expect, it } from "vitest";

import { ANALYSIS_CONFIG } from "../config";
import { LIMITS } from "../limits";
import { buildDataset } from "../testing/build-dataset";
import {
  NearDuplicatePairSchema,
  diceCoefficient,
  findNearDuplicates,
} from "./find-near-duplicates";

const headers = [
  "listing_id",
  "address",
  "city",
  "list_price",
  "sqft",
  "agent_email",
  "status",
];

const rows = [
  [
    "CO-1001",
    "1234 Maple St",
    "Denver",
    "450000",
    "1800",
    "jane@example.com",
    "Active",
  ],
  [
    "CO-1002",
    "88 Oak Ave",
    "Boulder",
    "780000",
    "2400",
    "bob@example.com",
    "Sold",
  ],
  [
    "CO-1003",
    "5 Pine Ct",
    "Denver",
    "525000",
    "2100",
    "kim@example.com",
    "Active",
  ],
  [
    "CO-1044",
    "1234 Maple Street",
    "Denver",
    "$450,000",
    "1800",
    "jane@example.com",
    "Active",
  ],
  [
    "CO-1002",
    "88 Oak Ave",
    "Boulder",
    "780000",
    "2400",
    "bob@example.com",
    "Sold",
  ],
  [
    "CO-1005",
    "17 Elm Way",
    "Denver",
    "610000",
    "1950",
    "lee@example.com",
    "Active",
  ],
];

describe("findNearDuplicates", () => {
  const pairs = findNearDuplicates(buildDataset(headers, rows));

  it("finds rows that differ only in how a value is written", () => {
    expect(pairs).toEqual([
      {
        rowIds: ["r0", "r3"],
        score: 0.932,
        matchingColumnIds: ["c2", "c3", "c4", "c5", "c6"],
      },
    ]);
    pairs.forEach((pair) =>
      expect(NearDuplicatePairSchema.parse(pair)).toEqual(pair),
    );
  });

  it("leaves exact duplicates to the rules", () => {
    expect(pairs.some((pair) => pair.rowIds.includes("r4"))).toBe(false);
  });

  it("does not pair rows that share only low-cardinality values", () => {
    expect(pairs.some((pair) => pair.rowIds.includes("r5"))).toBe(false);
  });

  it("skips blocks above the size limit", () => {
    const config = {
      ...ANALYSIS_CONFIG,
      nearDuplicates: { ...ANALYSIS_CONFIG.nearDuplicates, maxBlockSize: 1 },
    };
    expect(findNearDuplicates(buildDataset(headers, rows), config)).toEqual([]);
  });

  it("orders pairs by score and keeps the configured number", () => {
    const similar = buildDataset(
      ["id", "name", "email"],
      [
        ["1", "Ana Ruiz", "ana@example.com"],
        ["2", "Ana Ruis", "ana@example.com"],
        ["3", "Ben Ode", "ben@example.com"],
        ["4", "Ben Odee", "ben@example.com"],
        ["5", "Cy Lu", "cy@example.com"],
        ["6", "Cy Lu", "cy@example.com"],
      ],
    );
    const config = {
      ...ANALYSIS_CONFIG,
      nearDuplicates: {
        ...ANALYSIS_CONFIG.nearDuplicates,
        minScore: 0.5,
        maxPairs: 2,
      },
    };

    expect(
      findNearDuplicates(similar, config).map((pair) => pair.rowIds),
    ).toEqual([
      ["r4", "r5"],
      ["r2", "r3"],
    ]);
  });

  it("ignores missing values when both rows lack them", () => {
    const dataset = buildDataset(
      ["email", "note", "phone"],
      [
        ["ana@example.com", "", "N/A"],
        ["ana@example.com", "", "3035550101"],
      ],
    );

    expect(
      findNearDuplicates(dataset, {
        ...ANALYSIS_CONFIG,
        nearDuplicates: { ...ANALYSIS_CONFIG.nearDuplicates, minScore: 0 },
      }),
    ).toEqual([
      { rowIds: ["r0", "r1"], score: 0.5, matchingColumnIds: ["c0"] },
    ]);
  });

  it("stays fast at the row limit", () => {
    let seed = 7;
    const next = () => {
      seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
      return seed;
    };
    const cities = ["Denver", "Boulder", "Aurora", "Golden", "Lakewood"];
    const large = buildDataset(
      [
        ...headers,
        ...Array.from({ length: 9 }, (_, index) => `extra_${index}`),
      ],
      Array.from({ length: LIMITS.maxDataRows }, (_, index) => [
        `CO-${index}`,
        `${next() % 9000} Street ${next() % 400}`,
        cities[index % cities.length] ?? "Denver",
        String(200_000 + (next() % 800) * 1000),
        String(800 + (next() % 3000)),
        `agent${next() % 500}@example.com`,
        index % 2 === 0 ? "Active" : "Sold",
        ...Array.from({ length: 9 }, () => String(next() % 50)),
      ]),
    );

    const started = performance.now();
    const result = findNearDuplicates(large);
    const elapsed = performance.now() - started;

    expect(result.length).toBeLessThanOrEqual(
      ANALYSIS_CONFIG.nearDuplicates.maxPairs,
    );
    expect(elapsed).toBeLessThan(10_000);
  });
});

describe("diceCoefficient", () => {
  it("measures shared character pairs", () => {
    expect(diceCoefficient("night", "nacht")).toBe(0.25);
    expect(diceCoefficient("abc", "abc")).toBe(1);
    expect(
      diceCoefficient("1234 maple st", "1234 maple street"),
    ).toBeGreaterThan(0.8);
  });

  it("compares single characters by equality", () => {
    expect(diceCoefficient("a", "a")).toBe(1);
    expect(diceCoefficient("a", "b")).toBe(0);
    expect(diceCoefficient("", "ab")).toBe(0);
  });

  it("counts repeated pairs only as often as both strings have them", () => {
    expect(diceCoefficient("aaaa", "aa")).toBe(0.5);
  });
});
