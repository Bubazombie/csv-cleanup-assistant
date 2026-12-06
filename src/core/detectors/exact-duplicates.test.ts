import { describe, expect, it } from "vitest";

import { ANALYSIS_CONFIG } from "../config";
import { IssueSchema } from "../model/issue";
import { buildDataset } from "../testing/build-dataset";
import { detect } from "../testing/detect";
import { cellIssue, profiledColumns, quoted } from "./detector";
import { exactDuplicates } from "./exact-duplicates";

describe("exactDuplicates", () => {
  it("suggests deleting every later copy and keeping the first", () => {
    const issues = detect(
      exactDuplicates,
      ["city", "price"],
      [
        ["Denver", "450000"],
        ["Boulder", "780000"],
        ["Denver", "450000"],
        ["Denver", "450000"],
      ],
    );

    expect(issues).toEqual([
      {
        id: "exact-duplicate:r2",
        kind: "duplicate",
        detector: "exact-duplicate",
        source: "rule",
        confidence: 1,
        message: "Row 4 is an exact copy of row 2.",
        rowIds: ["r2", "r0"],
        cells: [],
        suggestion: {
          id: "exact-duplicate:r2/fix",
          change: { type: "delete-row", rowId: "r2" },
          rationale: "Keeps the first copy, row 2, and deletes this one.",
          source: "rule",
          confidence: 1,
        },
      },
      expect.objectContaining({
        id: "exact-duplicate:r3",
        rowIds: ["r3", "r0"],
      }),
    ]);
    issues.forEach((issue) => expect(IssueSchema.parse(issue)).toEqual(issue));
  });

  it("treats values that differ only by case or spacing as different rows", () => {
    expect(
      detect(exactDuplicates, ["city"], [["Denver"], ["denver"], ["Denver "]]),
    ).toEqual([]);
  });

  it("does not confuse rows whose joined values would collide", () => {
    expect(
      detect(
        exactDuplicates,
        ["a", "b"],
        [
          ["x,y", "z"],
          ["x", "y,z"],
        ],
      ),
    ).toEqual([]);
  });

  it("finds nothing in a single row", () => {
    expect(detect(exactDuplicates, ["a"], [["1"]])).toEqual([]);
  });
});

describe("detector helpers", () => {
  const dataset = buildDataset(["city"], [["Denver "]]);

  it("builds a cell issue with a set-cell suggestion", () => {
    const [row] = dataset.rows;
    const [column] = dataset.columns;
    if (row === undefined || column === undefined) throw new Error("fixture");

    expect(
      cellIssue({
        detector: "whitespace",
        kind: "format",
        confidence: 1,
        row,
        column,
        from: "Denver ",
        message: "the value has trailing whitespace.",
        fix: { to: "Denver", rationale: "Removes the extra whitespace." },
      }),
    ).toMatchObject({
      id: "whitespace:r0.c0",
      message: "Row 2, city: the value has trailing whitespace.",
      cells: [{ rowId: "r0", columnId: "c0" }],
      suggestion: {
        id: "whitespace:r0.c0/fix",
        change: {
          type: "set-cell",
          cell: { rowId: "r0", columnId: "c0" },
          from: "Denver ",
          to: "Denver",
        },
      },
    });
  });

  it("skips columns without a profile", () => {
    expect(
      profiledColumns({ dataset, profiles: [], config: ANALYSIS_CONFIG }),
    ).toEqual([]);
  });

  it("quotes values with tabs and line breaks escaped", () => {
    expect(quoted("a\tb\n")).toBe(String.raw`"a\tb\n"`);
  });
});
