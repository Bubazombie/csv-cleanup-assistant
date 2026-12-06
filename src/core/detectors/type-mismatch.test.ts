import { describe, expect, it } from "vitest";

import { type Issue } from "../model/issue";
import { detectInColumn, fixes } from "../testing/detect";
import { typeMismatch } from "./type-mismatch";

function summary(issues: readonly Issue[]) {
  return issues.map((issue) => ({
    row: issue.rowIds[0],
    kind: issue.kind,
    to:
      issue.suggestion?.change.type === "set-cell"
        ? issue.suggestion.change.to
        : null,
  }));
}

describe("typeMismatch on numbers", () => {
  it("rewrites numbers in other formats to the column's format and flags non-numbers", () => {
    const issues = detectInColumn(typeMismatch, "list_price", [
      "450000",
      "525000",
      "$600,000",
      "380,000",
      "412000",
      "499000",
      "TBD",
      "$1,200,000.00",
      "N/A",
    ]);

    expect(summary(issues)).toEqual([
      { row: "r2", kind: "format", to: "600000" },
      { row: "r3", kind: "format", to: "380000" },
      { row: "r6", kind: "suspicious", to: null },
      { row: "r7", kind: "format", to: "1200000" },
    ]);
    expect(issues[0]).toMatchObject({
      id: "type-mismatch:r2.c0",
      confidence: 0.95,
      message:
        'Row 4, list_price: "$600,000" is written differently from most numbers in this column, such as "450000".',
      suggestion: {
        rationale:
          'Writes the number like most values in this column, for example "450000".',
      },
    });
    expect(issues[2]).toMatchObject({
      confidence: 0.8,
      message:
        'Row 8, list_price: "TBD" is not a number, unlike most values in this column.',
      suggestion: null,
    });
  });

  it("adds the currency symbol and grouping when the column uses them", () => {
    expect(
      fixes(
        detectInColumn(typeMismatch, "price", [
          "$450,000",
          "$525,000",
          "$380,000",
          "412000",
        ]),
      ),
    ).toEqual(["$412,000"]);
  });

  it("keeps fractions in a decimal column and drops zero fractions in a whole-number column", () => {
    expect(
      fixes(detectInColumn(typeMismatch, "baths", ["2.5", "1", "3", "$1.50"])),
    ).toEqual(["1.50"]);
    expect(
      fixes(detectInColumn(typeMismatch, "beds", ["3", "4", "2", "$3.00"])),
    ).toEqual(["3"]);
  });

  it("treats a column with any plain decimal as decimal, so 2.5 is valid among whole numbers", () => {
    expect(
      detectInColumn(typeMismatch, "baths", ["3", "4", "2", "2.5", "3.0"]),
    ).toEqual([]);
  });

  it("flags what cannot be rewritten with certainty", () => {
    const messages = (header: string, values: readonly string[]) =>
      detectInColumn(typeMismatch, header, values).map((issue) => [
        issue.kind,
        issue.message,
        issue.suggestion,
      ]);

    expect(messages("rate", ["5%", "6%", "4.5%", "0.05"])).toEqual([
      [
        "format",
        'Row 5, rate: "0.05" has no percent sign, so it could be a percentage or a fraction.',
        null,
      ],
    ]);
    expect(messages("count", ["5", "6", "7", "8%"])).toEqual([
      [
        "format",
        'Row 5, count: "8%" is a percentage in a column of plain numbers.',
        null,
      ],
    ]);
    expect(messages("fee", ["$5", "$6", "$7", "€8"])).toEqual([
      ["format", 'Row 5, fee: "€8" uses € while the column uses $.', null],
    ]);
    expect(messages("beds", ["3", "4", "2", "$2.50"])).toEqual([
      [
        "suspicious",
        'Row 5, beds: "$2.50" has a fractional part in a column of whole numbers.',
        null,
      ],
    ]);
  });

  it("leaves values that differ only by whitespace or leading zeros", () => {
    expect(
      detectInColumn(typeMismatch, "n", ["7", "8", "9", " 10 ", "007"]),
    ).toEqual([]);
  });

  it("skips columns whose dominant type covers too few values", () => {
    expect(detectInColumn(typeMismatch, "n", ["1", "2", "a", "b"])).toEqual([]);
  });

  it("skips columns that are neither numeric nor dates", () => {
    expect(
      detectInColumn(typeMismatch, "status", [
        "Active",
        "Sold",
        "Active",
        "Sold",
        "x",
      ]),
    ).toEqual([]);
  });
});

describe("typeMismatch on dates", () => {
  it("rewrites dates to the column's format and flags invalid dates", () => {
    const issues = detectInColumn(typeMismatch, "list_date", [
      "2025-03-04",
      "2025-03-20",
      "2025-04-01",
      "03/15/2025",
      "4/2/2025",
      "2025/05/01",
      "2025-02-30",
      "2025-05-09",
    ]);

    expect(summary(issues)).toEqual([
      { row: "r3", kind: "format", to: "2025-03-15" },
      { row: "r4", kind: "format", to: "2025-04-02" },
      { row: "r5", kind: "format", to: "2025-05-01" },
      { row: "r6", kind: "suspicious", to: null },
    ]);
    expect(issues[0]?.suggestion?.rationale).toBe(
      'Writes the date like most dates in this column, for example "2025-03-04".',
    );
    expect(issues[1]?.suggestion?.rationale).toBe(
      'Writes the date like most dates in this column, for example "2025-03-04". The column\'s unambiguous dates are month-first, so this one is read the same way.',
    );
    expect(issues[3]?.message).toBe(
      'Row 8, list_date: "2025-02-30" is not a valid date, unlike most values in this column.',
    );
  });

  it("flags a numeric date when the column does not settle day or month first", () => {
    const issues = detectInColumn(typeMismatch, "list_date", [
      "2025-03-04",
      "2025-03-05",
      "2025-03-06",
      "03/04/2025",
    ]);

    expect(
      issues.map((issue) => [issue.kind, issue.message, issue.suggestion]),
    ).toEqual([
      [
        "format",
        'Row 5, list_date: "03/04/2025" could be 2025-03-04 or 2025-04-03, and the column\'s other dates do not settle which.',
        null,
      ],
    ]);
  });

  it("flags dates it cannot rewrite into the column's format", () => {
    const issues = detectInColumn(typeMismatch, "list_date", [
      "Mar 4, 2025",
      "Mar 5, 2025",
      "Apr 1, 2025",
      "2025-03-04",
    ]);

    expect(
      issues.map((issue) => [issue.kind, issue.message, issue.suggestion]),
    ).toEqual([
      [
        "format",
        'Row 5, list_date: "2025-03-04" is written differently from most dates in this column, such as "Mar 4, 2025".',
        null,
      ],
    ]);
  });

  it("leaves dates that differ only by whitespace or zero padding", () => {
    expect(
      detectInColumn(typeMismatch, "d", [
        "2025-03-04",
        "2025-03-05",
        " 2025-03-06",
        "2025-3-7",
      ]),
    ).toEqual([]);
  });
});
