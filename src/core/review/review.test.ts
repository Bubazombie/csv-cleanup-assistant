import { describe, expect, it } from "vitest";

import { DatasetSchema, type CellRef } from "../model/dataset";
import { type Issue, type IssueKind, type Source } from "../model/issue";
import {
  ChangeLogSchema,
  type Decision,
  type ManualEdit,
} from "../model/review";
import { buildDataset, deepFreeze } from "../testing/build-dataset";
import { applyReview, approvedReview } from "./apply-review";
import { findSuggestionConflicts } from "./conflicts";
import { issueStatuses } from "./issue-status";

const dataset = buildDataset(
  ["city", "price", "status"],
  [
    ["Denver ", "$450,000", "Active"],
    ["Boulder", "780000", "active"],
    ["Denver ", "$450,000", "Active"],
    ["Golden", "N/A", "Sold"],
  ],
);

function setCell(
  id: string,
  cell: CellRef,
  from: string,
  to: string,
  options: { kind?: IssueKind; confidence?: number; source?: Source } = {},
): Issue {
  const confidence = options.confidence ?? 1;
  const source = options.source ?? "rule";
  return {
    id,
    kind: options.kind ?? "format",
    detector: id.split(":")[0] ?? id,
    source,
    confidence,
    message: `${id} message`,
    rowIds: [cell.rowId],
    cells: [cell],
    suggestion: {
      id: `${id}/fix`,
      change: { type: "set-cell", cell, from, to },
      rationale: `${id} rationale.`,
      source,
      confidence,
    },
  };
}

function deleteRow(id: string, rowId: `r${number}`, keptLine: number): Issue {
  return {
    id,
    kind: "duplicate",
    detector: "exact-duplicate",
    source: "rule",
    confidence: 1,
    message: "copy",
    rowIds: [rowId, "r0"],
    cells: [],
    suggestion: {
      id: `${id}/fix`,
      change: { type: "delete-row", rowId },
      rationale: `Keeps the first copy, row ${keptLine}, and deletes this one.`,
      source: "rule",
      confidence: 1,
    },
  };
}

function flagOnly(id: string, cell: CellRef): Issue {
  return { ...setCell(id, cell, "", ""), kind: "missing", suggestion: null };
}

const cell = (rowId: `r${number}`, columnId: `c${number}`): CellRef => ({
  rowId,
  columnId,
});
const accept = (issue: Issue): Decision => ({
  suggestionId: `${issue.id}/fix`,
  status: "accepted",
});

const cityFix = setCell(
  "whitespace:r0.c0",
  cell("r0", "c0"),
  "Denver ",
  "Denver",
);
const priceFix = setCell(
  "type-mismatch:r0.c1",
  cell("r0", "c1"),
  "$450,000",
  "450000",
  { confidence: 0.95 },
);
const statusFix = setCell(
  "inconsistent-variant:r1.c2",
  cell("r1", "c2"),
  "active",
  "Active",
  {
    kind: "inconsistent",
    confidence: 0.9,
  },
);
const duplicate = deleteRow("exact-duplicate:r2", "r2", 2);
const duplicateCityFix = setCell(
  "whitespace:r2.c0",
  cell("r2", "c0"),
  "Denver ",
  "Denver",
);
const missingPrice = flagOnly("missing-value:r3.c1", cell("r3", "c1"));

describe("applyReview", () => {
  it("applies accepted suggestions and logs each change", () => {
    const outcome = applyReview(
      dataset,
      [cityFix, priceFix, statusFix],
      [accept(cityFix), accept(statusFix)],
      [],
    );

    expect(outcome.dataset.rows.map((row) => row.values)).toEqual([
      ["Denver", "$450,000", "Active"],
      ["Boulder", "780000", "Active"],
      ["Denver ", "$450,000", "Active"],
      ["Golden", "N/A", "Sold"],
    ]);
    expect(outcome.changeLog).toEqual([
      {
        type: "set-cell",
        rowId: "r0",
        line: 2,
        columnId: "c0",
        columnName: "city",
        before: "Denver ",
        after: "Denver",
        issueKind: "format",
        source: "rule",
        rationale: "whitespace:r0.c0 rationale.",
      },
      expect.objectContaining({
        rowId: "r1",
        columnId: "c2",
        before: "active",
        after: "Active",
        issueKind: "inconsistent",
      }),
    ]);
    expect(outcome.skipped).toEqual([]);
    expect(ChangeLogSchema.parse(outcome.changeLog)).toEqual(outcome.changeLog);
    expect(DatasetSchema.parse(outcome.dataset)).toEqual(outcome.dataset);
  });

  it("ignores rejected and undecided suggestions", () => {
    const outcome = applyReview(
      dataset,
      [cityFix, priceFix],
      [{ suggestionId: `${cityFix.id}/fix`, status: "rejected" }],
      [],
    );

    expect(outcome.changeLog).toEqual([]);
    expect(outcome.dataset.rows).toEqual(dataset.rows);
  });

  it("applies the user's value for an edited suggestion and says so", () => {
    const outcome = applyReview(
      dataset,
      [priceFix],
      [
        {
          suggestionId: `${priceFix.id}/fix`,
          status: "edited",
          value: "455000",
        },
      ],
      [],
    );

    expect(outcome.changeLog).toEqual([
      expect.objectContaining({
        after: "455000",
        rationale:
          "type-mismatch:r0.c1 rationale. The suggested value was edited during review.",
      }),
    ]);
  });

  it("gives a manual edit precedence over an edited suggestion, and that over an accepted one", () => {
    const target = cell("r0", "c1");
    const accepted = setCell("a:r0.c1", target, "$450,000", "450000");
    const edited = setCell("b:r0.c1", target, "$450,000", "450000");
    const decisions: Decision[] = [
      accept(accepted),
      { suggestionId: `${edited.id}/fix`, status: "edited", value: "451000" },
    ];
    const manual: ManualEdit[] = [{ cell: target, value: "452000" }];

    expect(
      applyReview(dataset, [accepted, edited], decisions, []).dataset.rows[0]
        ?.values[1],
    ).toBe("451000");
    const outcome = applyReview(dataset, [accepted, edited], decisions, manual);
    expect(outcome.dataset.rows[0]?.values[1]).toBe("452000");
    expect(outcome.changeLog).toEqual([
      expect.objectContaining({
        after: "452000",
        source: "manual",
        issueKind: "format",
        rationale: "Edited by hand during review.",
      }),
    ]);
    expect(outcome.skipped).toEqual([
      {
        origin: "suggestion",
        suggestionId: "a:r0.c1/fix",
        reason: "overridden",
      },
      {
        origin: "suggestion",
        suggestionId: "b:r0.c1/fix",
        reason: "overridden",
      },
    ]);
  });

  it("settles accepted suggestions on one cell by confidence, then by issue order", () => {
    const target = cell("r1", "c2");
    const lower = setCell("x:r1.c2", target, "active", "ACTIVE", {
      confidence: 0.5,
    });
    const higher = setCell("y:r1.c2", target, "active", "Active", {
      confidence: 0.9,
    });
    const equal = setCell("z:r1.c2", target, "active", "Active.", {
      confidence: 0.9,
    });
    const decisions = [lower, higher, equal].map(accept);

    expect(
      applyReview(dataset, [lower, higher, equal], decisions, []).dataset
        .rows[1]?.values[2],
    ).toBe("Active");
  });

  it("applies the latest manual edit to a cell", () => {
    const target = cell("r3", "c0");
    const outcome = applyReview(
      dataset,
      [],
      [],
      [
        { cell: target, value: "Golden CO" },
        { cell: target, value: "Golden" },
        { cell: target, value: "Lakewood" },
      ],
    );

    expect(outcome.dataset.rows[3]?.values[0]).toBe("Lakewood");
    expect(outcome.changeLog).toEqual([
      expect.objectContaining({ issueKind: null, after: "Lakewood" }),
    ]);
    expect(outcome.skipped).toHaveLength(2);
  });

  it("does not log a change that leaves the value as it was", () => {
    const outcome = applyReview(
      dataset,
      [],
      [],
      [{ cell: cell("r3", "c0"), value: "Golden" }],
    );

    expect(outcome.changeLog).toEqual([]);
  });

  it("resolves a flag-only issue by a manual edit and logs its kind", () => {
    const outcome = applyReview(
      dataset,
      [missingPrice],
      [],
      [{ cell: missingPrice.cells[0] ?? cell("r3", "c1"), value: "" }],
    );

    expect(outcome.changeLog).toEqual([
      expect.objectContaining({
        before: "N/A",
        after: "",
        issueKind: "missing",
        source: "manual",
      }),
    ]);
  });

  it("deletes a row, discards its other changes and logs both facts", () => {
    const manual: ManualEdit[] = [{ cell: cell("r2", "c2"), value: "Sold" }];
    const outcome = applyReview(
      dataset,
      [duplicate, duplicateCityFix, cityFix],
      [accept(duplicate), accept(duplicateCityFix), accept(cityFix)],
      manual,
    );

    expect(outcome.dataset.rows.map((row) => row.id)).toEqual([
      "r0",
      "r1",
      "r3",
    ]);
    expect(outcome.dataset.rows.map((row) => row.line)).toEqual([2, 3, 5]);
    expect(outcome.changeLog).toEqual([
      expect.objectContaining({ rowId: "r0", columnName: "city" }),
      {
        type: "delete-row",
        rowId: "r2",
        line: 4,
        columnId: null,
        columnName: null,
        before: 'Denver ,"$450,000",Active',
        after: "",
        issueKind: "duplicate",
        source: "rule",
        rationale:
          "Keeps the first copy, row 2, and deletes this one. 2 other approved changes to this row were discarded.",
      },
    ]);
    expect(outcome.skipped).toEqual([
      {
        origin: "suggestion",
        suggestionId: "whitespace:r2.c0/fix",
        reason: "row-deleted",
      },
      { origin: "manual-edit", cell: cell("r2", "c2"), reason: "row-deleted" },
    ]);
  });

  it("says change in the singular when one change is discarded", () => {
    const outcome = applyReview(
      dataset,
      [duplicate, duplicateCityFix],
      [accept(duplicate), accept(duplicateCityFix)],
      [],
    );

    expect(outcome.changeLog[0]?.rationale).toBe(
      "Keeps the first copy, row 2, and deletes this one. 1 other approved change to this row was discarded.",
    );
  });

  it("deletes a row once when two suggestions delete it", () => {
    const again = {
      ...deleteRow("ai-duplicate:r2", "r2", 2),
      source: "ai" as const,
    };
    const outcome = applyReview(
      dataset,
      [duplicate, again],
      [accept(duplicate), accept(again)],
      [],
    );

    expect(outcome.changeLog).toHaveLength(1);
    expect(outcome.skipped).toEqual([
      {
        origin: "suggestion",
        suggestionId: "ai-duplicate:r2/fix",
        reason: "overridden",
      },
    ]);
  });

  it("skips an edited deletion, which has no value to apply", () => {
    const outcome = applyReview(
      dataset,
      [duplicate],
      [{ suggestionId: `${duplicate.id}/fix`, status: "edited", value: "x" }],
      [],
    );

    expect(outcome.dataset.rows).toHaveLength(4);
    expect(outcome.skipped).toEqual([
      {
        origin: "suggestion",
        suggestionId: "exact-duplicate:r2/fix",
        reason: "invalid-edit",
      },
    ]);
  });

  it("skips changes that target rows or columns the dataset does not have", () => {
    const ghostCell = setCell("w:r9.c0", cell("r9", "c0"), "", "x");
    const ghostRow = deleteRow("d:r9", "r9", 2);
    const outcome = applyReview(
      dataset,
      [ghostCell, ghostRow],
      [accept(ghostCell), accept(ghostRow)],
      [{ cell: cell("r0", "c9"), value: "x" }],
    );

    expect(outcome.changeLog).toEqual([]);
    expect(outcome.skipped.map((skip) => skip.reason)).toEqual([
      "unknown-target",
      "unknown-target",
      "unknown-target",
    ]);
  });

  it("uses the last decision recorded for a suggestion", () => {
    const decisions: Decision[] = [
      accept(cityFix),
      { suggestionId: `${cityFix.id}/fix`, status: "rejected" },
    ];

    expect(applyReview(dataset, [cityFix], decisions, []).changeLog).toEqual(
      [],
    );
  });

  it("never modifies the original dataset, issues, decisions or edits", () => {
    const issues = [
      duplicate,
      duplicateCityFix,
      cityFix,
      priceFix,
      statusFix,
      missingPrice,
    ];
    const decisions = [
      accept(duplicate),
      accept(cityFix),
      {
        suggestionId: `${priceFix.id}/fix`,
        status: "edited" as const,
        value: "1",
      },
    ];
    const manual: ManualEdit[] = [
      { cell: cell("r1", "c0"), value: "Boulder CO" },
    ];
    const snapshot = structuredClone({ dataset, issues, decisions, manual });

    const outcome = applyReview(
      deepFreeze(dataset),
      deepFreeze(issues),
      deepFreeze(decisions),
      deepFreeze(manual),
    );

    expect({ dataset, issues, decisions, manual }).toEqual(snapshot);
    expect(outcome.dataset).not.toBe(dataset);
    expect(outcome.dataset.rows[0]).not.toBe(dataset.rows[0]);
    expect(outcome.changeLog).toHaveLength(4);
  });
});

describe("findSuggestionConflicts", () => {
  it("reports cells whose suggestions propose different values", () => {
    const target = cell("r0", "c1");
    const first = setCell("a:r0.c1", target, "$450,000", "450000");
    const second = setCell("b:r0.c1", target, "$450,000", "$450000");
    const agreeing = setCell("c:r0.c0", cell("r0", "c0"), "Denver ", "Denver");
    const agreeingToo = setCell(
      "d:r0.c0",
      cell("r0", "c0"),
      "Denver ",
      "Denver",
    );

    expect(
      findSuggestionConflicts([
        first,
        agreeing,
        second,
        agreeingToo,
        duplicate,
        missingPrice,
      ]),
    ).toEqual([
      { cell: target, suggestionIds: ["a:r0.c1/fix", "b:r0.c1/fix"] },
    ]);
  });
});

describe("issueStatuses", () => {
  it("tells open issues from decided, edited and reviewed ones", () => {
    const flagged = flagOnly("missing-value:r3.c0", cell("r3", "c0"));
    const statuses = issueStatuses(
      [cityFix, priceFix, statusFix, missingPrice, flagged],
      {
        decisions: [accept(cityFix)],
        manualEdits: [
          { cell: cell("r1", "c2"), value: "Active" },
          { cell: cell("r3", "c1"), value: "450000" },
        ],
        reviewMarks: [{ issueId: flagged.id }, { issueId: priceFix.id }],
      },
    );

    expect(Object.fromEntries(statuses)).toEqual({
      "whitespace:r0.c0": "decided",
      "type-mismatch:r0.c1": "open",
      "inconsistent-variant:r1.c2": "edited",
      "missing-value:r3.c1": "edited",
      "missing-value:r3.c0": "reviewed",
    });
  });
});

describe("approvedReview", () => {
  it("settles each cell as applyReview does and names how it was approved", () => {
    const target = cell("r0", "c1");
    const accepted = setCell("a:r0.c1", target, "$450,000", "450000");
    const ai = setCell("b:r1.c2", cell("r1", "c2"), "active", "Active", {
      source: "ai",
    });
    const review = approvedReview(
      [accepted, ai, duplicate, cityFix],
      [
        accept(accepted),
        { suggestionId: `${ai.id}/fix`, status: "edited", value: "Sold" },
        accept(duplicate),
        { suggestionId: `${cityFix.id}/fix`, status: "rejected" },
      ],
      [{ cell: cell("r3", "c0"), value: "Lakewood" }],
    );

    expect(Object.fromEntries(review.cells)).toEqual({
      "r0.c1": { value: "450000", origin: "accepted", source: "rule" },
      "r1.c2": { value: "Sold", origin: "edited", source: "ai" },
      "r3.c0": { value: "Lakewood", origin: "manual", source: "manual" },
    });
    expect([...review.deletedRows]).toEqual(["r2"]);
  });

  it("lets a manual edit win over an accepted suggestion on the same cell", () => {
    const review = approvedReview(
      [cityFix],
      [accept(cityFix)],
      [{ cell: cell("r0", "c0"), value: "Aurora" }],
    );

    expect(review.cells.get("r0.c0")).toEqual({
      value: "Aurora",
      origin: "manual",
      source: "manual",
    });
  });
});
