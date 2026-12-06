import { describe, expect, it } from "vitest";

import { type Issue } from "../model/issue";
import { orderByPosition } from "./order";

function issue(id: string, rowIds: `r${number}`[], columns: `c${number}`[]) {
  return {
    id,
    kind: "format",
    detector: id,
    source: "rule",
    confidence: 1,
    message: id,
    rowIds,
    cells: columns.map((columnId) => ({ rowId: rowIds[0] ?? "r0", columnId })),
    suggestion: null,
  } satisfies Issue;
}

describe("orderByPosition", () => {
  it("orders by row, then column with row-level issues first, then given order", () => {
    const issues = [
      issue("late", ["r10"], ["c0"]),
      issue("rule", ["r2"], ["c3"]),
      issue("row", ["r2", "r0"], []),
      issue("model", ["r2"], ["c3"]),
      issue("early", ["r2"], ["c1"]),
    ];

    expect(orderByPosition(issues).map(({ id }) => id)).toEqual([
      "row",
      "early",
      "rule",
      "model",
      "late",
    ]);
  });

  it("puts an issue that names no row first", () => {
    const issues = [issue("cell", ["r0"], ["c0"]), issue("none", [], [])];

    expect(orderByPosition(issues).map(({ id }) => id)).toEqual([
      "none",
      "cell",
    ]);
  });

  it("returns a new array and handles no issues", () => {
    const issues = [issue("a", ["r0"], [])];

    expect(orderByPosition(issues)).not.toBe(issues);
    expect(orderByPosition([])).toEqual([]);
  });
});
