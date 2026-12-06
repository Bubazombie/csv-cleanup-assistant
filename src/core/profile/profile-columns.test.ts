import { describe, expect, it } from "vitest";

import { ANALYSIS_CONFIG } from "../config";
import { buildDataset } from "../testing/build-dataset";
import { ColumnProfileSchema, type ColumnProfile } from "./column-profile";
import {
  headerHint,
  profileColumns,
  settleDateOrder,
  valueMatchesType,
} from "./profile-columns";
import { countOccurrences, quantile, summarize } from "./statistics";

function profileOf(header: string, values: readonly string[]): ColumnProfile {
  const [profile] = profileColumns(
    buildDataset(
      [header],
      values.map((value) => [value]),
    ),
    ANALYSIS_CONFIG,
  );
  if (profile === undefined) throw new Error("Expected one profile");
  return profile;
}

describe("statistics", () => {
  it("summarises with linear-interpolation quartiles", () => {
    expect(summarize([4, 1, 3, 2])).toEqual({
      min: 1,
      q1: 1.75,
      median: 2.5,
      q3: 3.25,
      max: 4,
    });
    expect(summarize([7])).toEqual({ min: 7, q1: 7, median: 7, q3: 7, max: 7 });
    expect(summarize([])).toBeNull();
  });

  it("refuses to read outside the values", () => {
    expect(() => quantile([], 0.5)).toThrow(RangeError);
  });

  it("orders counts by frequency, then by first appearance", () => {
    expect(countOccurrences(["b", "a", "b", "c", "a", "d"])).toEqual([
      { value: "b", count: 2 },
      { value: "a", count: 2 },
      { value: "c", count: 1 },
      { value: "d", count: 1 },
    ]);
  });
});

describe("headerHint", () => {
  it.each([
    ["agent_phone", "phone"],
    ["Tel", "phone"],
    ["hotel", null],
    ["zip", "postal-code"],
    ["Postal Code", "postal-code"],
    ["listing_id", "identifier"],
    ["mls_number", "identifier"],
    ["phone_number", "phone"],
    ["bedrooms", null],
    ["video", null],
  ])("reads %j as %j", (name, hint) => {
    expect(headerHint(name, ANALYSIS_CONFIG)).toBe(hint);
  });
});

describe("valueMatchesType", () => {
  it("lets integers match decimal columns and text match textual columns", () => {
    expect(valueMatchesType("integer", "decimal")).toBe(true);
    expect(valueMatchesType("decimal", "integer")).toBe(false);
    expect(valueMatchesType("text", "categorical")).toBe(true);
    expect(valueMatchesType("text", "text")).toBe(true);
    expect(valueMatchesType("text", "integer")).toBe(false);
  });
});

describe("settleDateOrder", () => {
  it("settles the order only when the unambiguous dates agree", () => {
    expect(settleDateOrder(["03/15/2025", "04/05/2025"])).toBe("month-first");
    expect(settleDateOrder(["15/03/2025", "04/05/2025"])).toBe("day-first");
    expect(settleDateOrder(["03/15/2025", "15/03/2025"])).toBeNull();
    expect(settleDateOrder(["04/05/2025", "2025-01-01", "text"])).toBeNull();
  });
});

describe("profileColumns", () => {
  it("profiles a numeric column with mixed formats and missing values", () => {
    const profile = profileOf("list_price", [
      "450000",
      "$525,000",
      "600000",
      "N/A",
      "",
      "380,000",
      "450000",
      "TBD",
    ]);

    expect(profile).toEqual({
      columnId: "c0",
      inferredType: "integer",
      matchShare: 4 / 6,
      valueCount: 6,
      missingCount: 2,
      distinctCount: 5,
      topValues: [
        { value: "450000", count: 2 },
        { value: "$525,000", count: 1 },
        { value: "600000", count: 1 },
        { value: "380,000", count: 1 },
        { value: "TBD", count: 1 },
      ],
      numericSummary: {
        min: 380_000,
        q1: 450_000,
        median: 450_000,
        q3: 525_000,
        max: 600_000,
      },
      dateSummary: null,
      formats: [
        { format: "0", count: 3, example: "450000" },
        { format: "#,##0", count: 1, example: "380,000" },
      ],
      dominantFormat: "0",
      dateOrder: null,
    });
    expect(ColumnProfileSchema.parse(profile)).toEqual(profile);
  });

  it("prefers decimal when integers and decimals mix", () => {
    const profile = profileOf("bathrooms", ["2", "2.5", "1", "3", "1.5"]);

    expect(profile.inferredType).toBe("decimal");
    expect(profile.matchShare).toBe(1);
  });

  it("prefers the more specific type on a tie", () => {
    expect(profileOf("bedrooms", ["3", "4", "2"]).inferredType).toBe("integer");
  });

  it("profiles a date column with its formats, order and quartiles", () => {
    const profile = profileOf("list_date", [
      "2025-03-04",
      "2025-03-20",
      "03/15/2025",
      "04/02/2025",
      "2025-05-01",
    ]);

    expect(profile.inferredType).toBe("date");
    expect(profile.dateOrder).toBe("month-first");
    expect(profile.formats).toEqual([
      { format: "YYYY-MM-DD", count: 3, example: "2025-03-04" },
      { format: "MM/DD/YYYY", count: 2, example: "03/15/2025" },
    ]);
    expect(profile.dateSummary).toEqual({
      min: "2025-03-04",
      q1: "2025-03-15",
      median: "2025-03-20",
      q3: "2025-04-02",
      max: "2025-05-01",
    });
    expect(profile.numericSummary).toBeNull();
  });

  it("uses the header to read digit strings as postal codes, phones or identifiers", () => {
    expect(profileOf("zip", ["80202", "80301", "80903"]).inferredType).toBe(
      "postal-code",
    );
    expect(
      profileOf("agent_phone", ["3035550142", "(303) 555-0143"]).inferredType,
    ).toBe("phone");
    expect(profileOf("mls_number", ["00481234", "481235"]).inferredType).toBe(
      "identifier",
    );
  });

  it("tells categorical columns from free text by their distinct values", () => {
    const statuses = ["Active", "Pending", "Sold", "Active", "Active", "Sold"];
    const addresses = ["12 Elm St", "40 Oak Ave", "7 Pine Ct", "9 Ash Dr"];

    expect(profileOf("status", statuses)).toMatchObject({
      inferredType: "categorical",
      matchShare: 1,
      distinctCount: 3,
      formats: [],
      dominantFormat: null,
    });
    expect(profileOf("address", addresses).inferredType).toBe("text");
  });

  it("falls back to text when no type reaches the minimum share", () => {
    const profile = profileOf("notes", [
      "1",
      "two",
      "3",
      "four",
      "five",
      "six",
    ]);

    expect(profile.inferredType).toBe("text");
    expect(profile.matchShare).toBe(4 / 6);
  });

  it("profiles a column with only missing values", () => {
    expect(profileOf("empty", ["", " ", "n/a"])).toMatchObject({
      inferredType: "text",
      matchShare: 0,
      valueCount: 0,
      missingCount: 3,
      distinctCount: 0,
      topValues: [],
      numericSummary: null,
      dateSummary: null,
    });
  });

  it("keeps a date column without resolvable dates summary-free", () => {
    const profile = profileOf("when", ["03/04/2025", "05/06/2025"]);

    expect(profile.inferredType).toBe("date");
    expect(profile.dateSummary).toBeNull();
    expect(profile.dateOrder).toBeNull();
  });

  it("is deterministic and profiles every column in order", () => {
    const dataset = buildDataset(
      ["a", "b"],
      [
        ["1", "x"],
        ["2", "y"],
      ],
    );

    const profiles = profileColumns(dataset, ANALYSIS_CONFIG);
    expect(profiles.map((profile) => profile.columnId)).toEqual(["c0", "c1"]);
    expect(profileColumns(dataset, ANALYSIS_CONFIG)).toEqual(profiles);
  });
});
