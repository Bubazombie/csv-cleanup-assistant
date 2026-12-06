import { describe, expect, it } from "vitest";

import { detectInColumn, fixes } from "../testing/detect";
import {
  listInWords,
  normalizeWhitespace,
  whitespaceProblems,
} from "../values/text";
import { whitespace } from "./whitespace";

describe("whitespace", () => {
  it("suggests the cleaned value and names each problem", () => {
    const issues = detectInColumn(whitespace, "address", [
      " 1234 Maple St",
      "88 Oak Ave ",
      "5  Pine   Ct",
      "9 Ash Dr",
      "\tElm Way\t",
      "12 Birch Ln",
    ]);

    expect(fixes(issues)).toEqual([
      "1234 Maple St",
      "88 Oak Ave",
      "5 Pine Ct",
      "9 Ash Dr",
      "Elm Way",
    ]);
    expect(issues.map((issue) => issue.message)).toEqual([
      "Row 2, address: the value has leading whitespace.",
      "Row 3, address: the value has trailing whitespace.",
      "Row 4, address: the value has repeated spaces.",
      "Row 5, address: the value has non-breaking spaces.",
      "Row 6, address: the value has leading whitespace, trailing whitespace and tabs.",
    ]);
    expect(issues[0]).toMatchObject({
      id: "whitespace:r0.c0",
      kind: "format",
      confidence: 1,
      suggestion: {
        rationale:
          "Removes the extra whitespace and keeps the text itself unchanged.",
      },
    });
  });

  it("leaves whitespace-only and placeholder cells to the missing-value rule", () => {
    expect(detectInColumn(whitespace, "a", ["   ", " N/A ", ""])).toEqual([]);
  });

  it("keeps line breaks inside a value", () => {
    expect(
      fixes(detectInColumn(whitespace, "a", ["Unit 4\n12  Elm St "])),
    ).toEqual(["Unit 4\n12 Elm St"]);
  });
});

describe("text helpers", () => {
  it("normalizes horizontal whitespace", () => {
    expect(normalizeWhitespace(" a \t b ")).toBe("a b");
  });

  it("does not report a single internal space", () => {
    expect(whitespaceProblems("a b")).toEqual([]);
  });

  it("lists words in plain English", () => {
    expect(listInWords([])).toBe("");
    expect(listInWords(["a"])).toBe("a");
    expect(listInWords(["a", "b"])).toBe("a and b");
    expect(listInWords(["a", "b", "c"])).toBe("a, b and c");
  });
});
