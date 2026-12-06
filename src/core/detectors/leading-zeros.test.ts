import { describe, expect, it } from "vitest";

import { detectInColumn, fixes } from "../testing/detect";
import { leadingZeros } from "./leading-zeros";

const mlsNumbers = [
  "00481234",
  "00481235",
  "481236",
  "00513001",
  "00498877",
  "00477120",
  "00491002",
  " 5130",
  "00488888",
  "N/A",
  "00470001",
];

describe("leadingZeros", () => {
  it("pads short digit codes to the column's length when leading zeros are evident", () => {
    const issues = detectInColumn(leadingZeros, "mls_number", mlsNumbers);

    expect(fixes(issues)).toEqual(["00481236", "00005130"]);
    expect(issues[0]).toMatchObject({
      id: "lost-leading-zeros:r2.c0",
      kind: "format",
      confidence: 0.9,
      message:
        'Row 4, mls_number: "481236" has 6 digits while most values have 8, some starting with 0, so leading zeros were probably lost.',
      suggestion: {
        change: { from: "481236", to: "00481236" },
        rationale:
          "Adds back 2 leading zeros to match the column's 8-digit values.",
      },
    });
  });

  it("says zero in the singular for one missing digit", () => {
    const issues = detectInColumn(leadingZeros, "code", [
      "0123",
      "0456",
      "0789",
      "0111",
      "222",
    ]);

    expect(issues[0]?.suggestion?.rationale).toBe(
      "Adds back 1 leading zero to match the column's 4-digit values.",
    );
  });

  it("leaves codes alone when no full-length value starts with 0", () => {
    expect(
      detectInColumn(leadingZeros, "zip", [
        "80202",
        "80301",
        "80903",
        "80020",
        "8020",
      ]),
    ).toEqual([]);
  });

  it("needs a dominant length", () => {
    expect(
      detectInColumn(leadingZeros, "code", [
        "0123",
        "01234",
        "0456",
        "04567",
        "12",
      ]),
    ).toEqual([]);
  });

  it("needs a column made almost entirely of digit strings", () => {
    expect(
      detectInColumn(leadingZeros, "code", [
        "0123",
        "0456",
        "A-789",
        "B-111",
        "22",
      ]),
    ).toEqual([]);
  });

  it("ignores columns without values", () => {
    expect(detectInColumn(leadingZeros, "code", ["", "N/A"])).toEqual([]);
  });
});
