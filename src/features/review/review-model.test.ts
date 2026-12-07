import { describe, expect, it } from "vitest";

import { issueStatuses } from "@/core/review/issue-status";
import { EMPTY_REVIEW } from "@/core/review/review-layer";
import {
  aiStatus,
  dataset,
  extraFields,
  lowPrice,
  missingPrice,
  priceFix,
  removal,
  ruleIssues,
  ruleStatus,
} from "@/features/testing/review-fixture";

import {
  countByKind,
  indexForTable,
  issueColumn,
  issueLine,
  keptLine,
  openByColumn,
  originalValue,
  rowById,
} from "./review-model";

describe("review model", () => {
  it("finds rows by ID, also after rows were removed", () => {
    const gapped = { ...dataset, rows: dataset.rows.slice(1) };

    expect(rowById(dataset, "r3")?.line).toBe(5);
    expect(rowById(gapped, "r3")?.line).toBe(5);
    expect(rowById(gapped, "r0")).toBeUndefined();
  });

  it("says where an issue is and what it would keep", () => {
    expect(issueLine(dataset, removal)).toBe(4);
    expect(issueLine(dataset, { ...removal, rowIds: [] })).toBeNull();
    expect(issueLine(dataset, { ...removal, rowIds: ["r99"] })).toBeNull();
    expect(issueColumn(dataset, priceFix)?.name).toBe("price");
    expect(issueColumn(dataset, missingPrice)?.name).toBe("price");
    expect(issueColumn(dataset, extraFields)).toBeNull();
    expect(keptLine(dataset, removal)).toBe(2);
    expect(keptLine(dataset, priceFix)).toBeNull();
    expect(keptLine(dataset, { ...removal, rowIds: ["r2"] })).toBeNull();
  });

  it("reads the value an issue is about", () => {
    expect(originalValue(dataset, priceFix)).toBe("$450,000");
    expect(originalValue(dataset, lowPrice)).toBe("1");
    expect(originalValue(dataset, extraFields)).toBe("");
    expect(
      originalValue(dataset, {
        ...lowPrice,
        cells: [{ rowId: "r99", columnId: "c0" }],
      }),
    ).toBe("");
  });

  it("indexes issues by row, cell and removal for the table", () => {
    const index = indexForTable(dataset, [...ruleIssues, aiStatus]);

    expect(index.rows.map((row) => row.line)).toEqual([2, 3, 4, 5]);
    expect(index.byCell.get("r3.c1")?.map((issue) => issue.id)).toEqual([
      ruleStatus.id,
      aiStatus.id,
    ]);
    expect(index.removals.get("r2")).toEqual([removal]);
    expect(index.byRow.get("r3")?.length).toBe(4);
  });

  it("counts open issues per column and issues per kind", () => {
    const statuses = issueStatuses(ruleIssues, EMPTY_REVIEW);

    expect(Object.fromEntries(openByColumn(ruleIssues, statuses))).toEqual({
      c1: 2,
      c2: 3,
    });
    expect(countByKind(ruleIssues)).toEqual({
      all: 7,
      duplicate: 1,
      inconsistent: 2,
      missing: 1,
      suspicious: 1,
      format: 2,
    });
  });
});
