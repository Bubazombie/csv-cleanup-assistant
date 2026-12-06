import { describe, expect, it } from "vitest";

import { ANALYSIS_CONFIG } from "../config";
import { profileColumns } from "../profile/profile-columns";
import { buildDataset, rowAt } from "../testing/build-dataset";
import { DatasetSchema, cellValue } from "./dataset";
import { IssueSchema, type Issue } from "./issue";
import {
  ChangeLogEntrySchema,
  DecisionSchema,
  ManualEditSchema,
} from "./review";
import { SessionSchema } from "./session";

const dataset = buildDataset(
  ["city", "price"],
  [
    ["Denver", "450000"],
    ["Boulder", "780000"],
  ],
);

const flagOnlyIssue: Issue = {
  id: "missing-values:r0.c1",
  kind: "missing",
  detector: "missing-values",
  source: "rule",
  confidence: 1,
  message: "Row 2: price is empty.",
  rowIds: ["r0"],
  cells: [{ rowId: "r0", columnId: "c1" }],
  suggestion: null,
};

describe("DatasetSchema", () => {
  it("accepts a well-formed dataset", () => {
    expect(DatasetSchema.safeParse(dataset).success).toBe(true);
  });

  it("accepts row ID gaps left by deleted rows", () => {
    const [first, second] = dataset.rows;
    const withGap = {
      ...dataset,
      rows: [first, { ...second, id: "r5", index: 5 }],
    };

    expect(DatasetSchema.safeParse(withGap).success).toBe(true);
  });

  it("rejects rows out of order", () => {
    const reversed = { ...dataset, rows: [...dataset.rows].reverse() };

    expect(DatasetSchema.safeParse(reversed).success).toBe(false);
  });

  it("rejects a row ID that does not match its index", () => {
    const [first, second] = dataset.rows;
    const mismatched = { ...dataset, rows: [first, { ...second, id: "r7" }] };

    expect(DatasetSchema.safeParse(mismatched).success).toBe(false);
  });

  it("rejects column IDs that do not follow positions", () => {
    const [first, second] = dataset.columns;
    const swapped = { ...dataset, columns: [second, first] };

    expect(DatasetSchema.safeParse(swapped).success).toBe(false);
  });

  it("rejects duplicate column names", () => {
    const duplicated = buildDataset(["city", "city"], [["a", "b"]]);

    expect(DatasetSchema.safeParse(duplicated).success).toBe(false);
  });

  it("rejects a row without one value per column", () => {
    const short = {
      ...dataset,
      rows: [{ ...dataset.rows[0], values: ["Denver"] }],
    };

    expect(DatasetSchema.safeParse(short).success).toBe(false);
  });

  it("rejects malformed IDs", () => {
    const badColumn = {
      ...dataset,
      columns: [{ ...dataset.columns[0], id: "col0" }, dataset.columns[1]],
    };

    expect(DatasetSchema.safeParse(badColumn).success).toBe(false);
  });
});

describe("cellValue", () => {
  it("reads a cell by column index", () => {
    expect(cellValue(rowAt(dataset, 1), 1)).toBe("780000");
  });

  it("throws when the dataset invariant is broken", () => {
    const row = { id: "r0" as const, index: 0, line: 2, values: [] };

    expect(() => cellValue(row, 0)).toThrow(RangeError);
  });
});

describe("IssueSchema", () => {
  it("accepts a flag-only issue", () => {
    expect(IssueSchema.parse(flagOnlyIssue)).toEqual(flagOnlyIssue);
  });

  it("accepts an issue with a delete-row suggestion", () => {
    const issue = {
      ...flagOnlyIssue,
      kind: "duplicate",
      suggestion: {
        id: "x/fix",
        change: { type: "delete-row", rowId: "r1" },
        rationale: "Exact copy of row 2.",
        source: "rule",
        confidence: 1,
      },
    };

    expect(IssueSchema.safeParse(issue).success).toBe(true);
  });

  it("rejects confidence outside 0 to 1, unknown kinds and issues without rows", () => {
    expect(
      IssueSchema.safeParse({ ...flagOnlyIssue, confidence: 1.2 }).success,
    ).toBe(false);
    expect(
      IssueSchema.safeParse({ ...flagOnlyIssue, kind: "typo" }).success,
    ).toBe(false);
    expect(
      IssueSchema.safeParse({ ...flagOnlyIssue, rowIds: [] }).success,
    ).toBe(false);
  });
});

describe("review schemas", () => {
  it("requires a value only on edited decisions", () => {
    expect(
      DecisionSchema.safeParse({ suggestionId: "s", status: "accepted" })
        .success,
    ).toBe(true);
    expect(
      DecisionSchema.safeParse({ suggestionId: "s", status: "edited" }).success,
    ).toBe(false);
    expect(
      DecisionSchema.safeParse({
        suggestionId: "s",
        status: "edited",
        value: "x",
      }).success,
    ).toBe(true);
  });

  it("validates manual edits and change log entries", () => {
    expect(
      ManualEditSchema.safeParse({
        cell: { rowId: "r0", columnId: "c1" },
        value: "",
      }).success,
    ).toBe(true);
    expect(
      ChangeLogEntrySchema.safeParse({
        type: "delete-row",
        rowId: "r1",
        line: 3,
        columnId: null,
        columnName: null,
        before: "Boulder,780000",
        after: "",
        issueKind: "duplicate",
        source: "rule",
        rationale: "Exact copy of row 2.",
      }).success,
    ).toBe(true);
  });
});

describe("SessionSchema", () => {
  const session = {
    version: 2,
    fileName: "listings.csv",
    fileBytes: 1200,
    dataset,
    profiles: profileColumns(dataset, ANALYSIS_CONFIG),
    issues: [flagOnlyIssue],
    checks: {
      consistency: { status: "done", found: 0 },
      duplicates: { status: "running" },
      derivations: { status: "failed", message: "Try again." },
      validations: { status: "done", found: 3 },
    },
    decisions: [],
    manualEdits: [],
    reviewMarks: [{ issueId: flagOnlyIssue.id }],
    history: [[flagOnlyIssue.id]],
  };

  it("restores a valid stored session", () => {
    expect(SessionSchema.parse(session)).toEqual(session);
  });

  it("rejects a stored session from another version", () => {
    expect(SessionSchema.safeParse({ ...session, version: 1 }).success).toBe(
      false,
    );
  });

  it("needs the state of every model check and no empty history steps", () => {
    const three = Object.fromEntries(
      Object.entries(session.checks).filter(([task]) => task !== "validations"),
    );
    expect(SessionSchema.safeParse({ ...session, checks: three }).success).toBe(
      false,
    );
    expect(SessionSchema.safeParse({ ...session, history: [[]] }).success).toBe(
      false,
    );
  });
});
