import { describe, expect, it } from "vitest";

import { ANALYSIS_CONFIG } from "../config";
import { detect, detectInColumn, fixes } from "../testing/detect";
import { missingValues } from "./missing-values";

describe("missingValues", () => {
  it("flags empty and whitespace-only cells without a suggestion", () => {
    const issues = detectInColumn(missingValues, "price_per_sqft", [
      "",
      "  ",
      "312",
    ]);

    expect(issues.map((issue) => issue.message)).toEqual([
      "Row 2, price_per_sqft: the value is empty.",
      "Row 3, price_per_sqft: the value is only whitespace.",
    ]);
    expect(
      issues.every(
        (issue) => issue.kind === "missing" && issue.confidence === 1,
      ),
    ).toBe(true);
    expect(fixes(issues)).toEqual([null, null]);
  });

  it("suggests clearing placeholder tokens in any case, never filling a value", () => {
    const issues = detectInColumn(missingValues, "sqft", [
      "N/A",
      " null ",
      "None",
      "-",
      "?",
      "1800",
    ]);

    expect(fixes(issues)).toEqual(["", "", "", "", ""]);
    expect(issues[0]).toMatchObject({
      id: "missing-value:r0.c0",
      confidence: ANALYSIS_CONFIG.missing.placeholderConfidence,
      message: 'Row 2, sqft: "N/A" is a placeholder for a missing value.',
      suggestion: {
        change: { type: "set-cell", from: "N/A", to: "" },
        rationale:
          "Clears the placeholder so the cell is plainly empty. No value is filled in.",
      },
    });
  });

  it("checks every column of every row", () => {
    const issues = detect(
      missingValues,
      ["a", "b"],
      [
        ["", "x"],
        ["y", "n/a"],
      ],
    );

    expect(issues.map((issue) => issue.id)).toEqual([
      "missing-value:r0.c0",
      "missing-value:r1.c1",
    ]);
  });

  it("uses the configured placeholder tokens", () => {
    const config = {
      ...ANALYSIS_CONFIG,
      missing: { ...ANALYSIS_CONFIG.missing, placeholderTokens: ["tbd"] },
    };

    expect(
      fixes(detectInColumn(missingValues, "a", ["TBD", "N/A"], config)),
    ).toEqual([""]);
  });

  it("leaves values such as 0, unknown and single letters alone", () => {
    expect(detectInColumn(missingValues, "a", ["0", "unknown", "x"])).toEqual(
      [],
    );
  });
});
