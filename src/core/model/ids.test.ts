import { describe, expect, it } from "vitest";

import {
  COLUMN_ID_PATTERN,
  ROW_ID_PATTERN,
  cellKey,
  columnIdAt,
  issueIdFor,
  rowIdAt,
  suggestionIdFor,
} from "./ids";

describe("ids", () => {
  it("derives row and column IDs from positions", () => {
    expect(columnIdAt(0)).toBe("c0");
    expect(rowIdAt(9_999)).toBe("r9999");
  });

  it("accepts only canonical position IDs", () => {
    expect(COLUMN_ID_PATTERN.test("c12")).toBe(true);
    expect(COLUMN_ID_PATTERN.test("c012")).toBe(false);
    expect(ROW_ID_PATTERN.test("r0")).toBe(true);
    expect(ROW_ID_PATTERN.test("row1")).toBe(false);
  });

  it("derives issue and suggestion IDs from the detector and its targets", () => {
    const cell = { rowId: rowIdAt(4), columnId: columnIdAt(2) };
    const issueId = issueIdFor("whitespace", [cellKey(cell)]);

    expect(issueId).toBe("whitespace:r4.c2");
    expect(issueIdFor("whitespace", [cellKey(cell)])).toBe(issueId);
    expect(suggestionIdFor(issueId)).toBe("whitespace:r4.c2/fix");
  });
});
