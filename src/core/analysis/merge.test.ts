import { describe, expect, it } from "vitest";

import { type CellRef } from "../model/dataset";
import { type Issue, type Suggestion } from "../model/issue";
import { withoutRedundant } from "./merge";

const cell = { rowId: "r1" as const, columnId: "c2" as const };

function issue(overrides: Partial<Issue>): Issue {
  return {
    id: "x",
    kind: "suspicious",
    detector: "outlier",
    source: "rule",
    confidence: 1,
    message: "m",
    rowIds: ["r1"],
    cells: [cell],
    suggestion: null,
    ...overrides,
  };
}

function setCell(id: string, to: string, target: CellRef = cell): Suggestion {
  return {
    id: `${id}/fix`,
    change: { type: "set-cell", cell: target, from: "", to },
    rationale: "r",
    source: "rule",
    confidence: 1,
  };
}

const ruleFlag = issue({ id: "outlier:r1.c2" });
const ruleFix = issue({
  id: "missing-value:r1.c3",
  cells: [{ rowId: "r1", columnId: "c3" }],
  suggestion: setCell("missing-value:r1.c3", "", {
    rowId: "r1",
    columnId: "c3",
  }),
});
const ruleDelete = issue({
  id: "exact-duplicate:r4",
  kind: "duplicate",
  rowIds: ["r4", "r0"],
  cells: [],
  suggestion: {
    id: "exact-duplicate:r4/fix",
    change: { type: "delete-row", rowId: "r4" },
    rationale: "r",
    source: "rule",
    confidence: 1,
  },
});
const rules = [ruleFlag, ruleFix, ruleDelete];

describe("withoutRedundant", () => {
  it("counts a model flag on a cell a rule already covers as redundant", () => {
    const flag = issue({ id: "ai-validation:r1.c2", source: "ai" });
    expect(withoutRedundant(rules, [flag])).toEqual({
      issues: [],
      redundant: 1,
    });
  });

  it("counts a multi-cell flag as redundant when any of its cells is covered", () => {
    const flag = issue({
      id: "ai-validation:r1.c0:r1.c2",
      source: "ai",
      cells: [{ rowId: "r1", columnId: "c0" }, cell],
    });
    expect(withoutRedundant(rules, [flag]).redundant).toBe(1);
  });

  it("keeps a model suggestion for a cell that a rule only flags", () => {
    const fix = issue({
      id: "ai-derivation:r1.c2",
      source: "ai",
      suggestion: setCell("ai-derivation:r1.c2", "357"),
    });
    expect(withoutRedundant(rules, [fix])).toEqual({
      issues: [fix],
      redundant: 0,
    });
  });

  it("counts the same change as redundant and keeps a different value as a choice", () => {
    const sameChange = issue({
      id: "ai-consistency:r1.c3",
      source: "ai",
      cells: [{ rowId: "r1", columnId: "c3" }],
      suggestion: setCell("ai-consistency:r1.c3", "", {
        rowId: "r1",
        columnId: "c3",
      }),
    });
    const otherValue = issue({
      ...sameChange,
      id: "ai-derivation:r1.c3",
      suggestion: setCell("ai-derivation:r1.c3", "357", {
        rowId: "r1",
        columnId: "c3",
      }),
    });
    expect(withoutRedundant(rules, [sameChange, otherValue])).toEqual({
      issues: [otherValue],
      redundant: 1,
    });
  });

  it("counts a deletion of a row that a rule already deletes as redundant", () => {
    const deletion = issue({
      ...ruleDelete,
      id: "ai-duplicate:r4",
      source: "ai",
    });
    const other = issue({
      ...ruleDelete,
      id: "ai-duplicate:r5",
      source: "ai",
      suggestion: {
        id: "ai-duplicate:r5/fix",
        change: { type: "delete-row", rowId: "r5" },
        rationale: "r",
        source: "ai",
        confidence: 1,
      },
    });
    expect(withoutRedundant(rules, [deletion, other])).toEqual({
      issues: [other],
      redundant: 1,
    });
  });

  it("keeps the first of two model Issues with the same ID", () => {
    const first = issue({
      id: "ai-validation:r9.c0",
      cells: [{ rowId: "r9", columnId: "c0" }],
    });
    const second = issue({ ...first, message: "another rule" });
    expect(withoutRedundant([], [first, second])).toEqual({
      issues: [first],
      redundant: 1,
    });
  });
});
