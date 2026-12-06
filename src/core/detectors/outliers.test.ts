import { describe, expect, it } from "vitest";

import { ANALYSIS_CONFIG } from "../config";
import { detectInColumn } from "../testing/detect";
import { outliers } from "./outliers";

const messages = (header: string, values: readonly string[]) =>
  detectInColumn(outliers, header, values).map((issue) => issue.message);

describe("outliers", () => {
  it("flags values beyond the far-out Tukey fences without a suggestion", () => {
    const issues = detectInColumn(outliers, "bedrooms", [
      "3",
      "4",
      "2",
      "3",
      "4",
      "3",
      "5",
      "2",
      "3",
      "45",
    ]);

    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({
      id: "outlier:r9.c0",
      kind: "suspicious",
      confidence: ANALYSIS_CONFIG.outliers.confidence,
      message:
        'Row 11, bedrooms: "45" is far outside the typical range: the middle half of this column lies between 3 and 4.',
      suggestion: null,
    });
  });

  it("flags a value orders of magnitude below the rest, which the fences miss on skewed data", () => {
    expect(
      messages("list_price", [
        "450000",
        "525000",
        "380000",
        "610000",
        "499000",
        "720000",
        "415000",
        "1",
      ]),
    ).toEqual([
      'Row 9, list_price: "1" is more than 10 times smaller than most values: the middle half of this column lies between 406250 and 546250.',
    ]);
  });

  it("flags a value orders of magnitude above the rest when the spread is zero", () => {
    expect(
      messages("units", ["2", "2", "2", "2", "2", "2", "2", "2", "30"]),
    ).toEqual([
      'Row 10, units: "30" is more than 10 times larger than most values: the middle half of this column lies between 2 and 2.',
    ]);
  });

  it("flags zero or negative values in a column of positive numbers", () => {
    const sqft = Array.from({ length: 19 }, (_, index) =>
      String(1500 + index * 50),
    );

    expect(messages("sqft", [...sqft, "0"])).toEqual([
      'Row 21, sqft: "0" is zero or negative, while almost every other value in this column is positive.',
    ]);
  });

  it("leaves zeros alone where they are common", () => {
    expect(
      messages("garage", ["0", "1", "2", "0", "1", "2", "0", "1", "2", "1"]),
    ).toEqual([]);
  });

  it("does not flag every other value when most values are equal", () => {
    expect(
      messages("floors", ["1", "1", "1", "1", "1", "1", "1", "2", "3"]),
    ).toEqual([]);
  });

  it("reads numbers in any format and keeps the cell text in the message", () => {
    expect(
      messages("price", [
        "$450,000",
        "525000",
        "380000",
        "610000",
        "499000",
        "720000",
        "415000",
        "$1",
      ]),
    ).toEqual([
      'Row 9, price: "$1" is more than 10 times smaller than most values: the middle half of this column lies between 406250 and 546250.',
    ]);
  });

  it("needs a minimum sample", () => {
    expect(messages("bedrooms", ["3", "4", "2", "3", "4", "3", "45"])).toEqual(
      [],
    );
  });

  it("checks only numeric columns", () => {
    expect(
      messages("status", [
        "Active",
        "Sold",
        "Active",
        "Sold",
        "Active",
        "Sold",
        "Active",
        "Sold",
      ]),
    ).toEqual([]);
  });
});
