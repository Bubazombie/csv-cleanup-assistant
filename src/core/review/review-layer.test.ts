import { describe, expect, it } from "vitest";

import { type CellRef } from "../model/dataset";
import { type Issue } from "../model/issue";
import {
  EMPTY_REVIEW,
  bulkAcceptable,
  issueResolutions,
  reopenIssue,
  resolveIssue,
  type ReviewAction,
  type ReviewLayer,
} from "./review-layer";
import { findSuggestionConflicts } from "./conflicts";
import { issueStatuses } from "./issue-status";

const cell = (rowId: `r${number}`, columnId: `c${number}`): CellRef => ({
  rowId,
  columnId,
});

function fix(id: string, target: CellRef, to: string): Issue {
  return {
    id,
    kind: "format",
    detector: id.split(":")[0] ?? id,
    source: "rule",
    confidence: 1,
    message: `${id} message`,
    rowIds: [target.rowId],
    cells: [target],
    suggestion: {
      id: `${id}/fix`,
      change: { type: "set-cell", cell: target, from: "x", to },
      rationale: "Because.",
      source: "rule",
      confidence: 1,
    },
  };
}

function flag(id: string, cells: CellRef[]): Issue {
  return {
    id,
    kind: "missing",
    detector: "missing-value",
    source: "rule",
    confidence: 1,
    message: "Empty.",
    rowIds: ["r0"],
    cells,
    suggestion: null,
  };
}

const removal: Issue = {
  id: "exact-duplicate:r2",
  kind: "duplicate",
  detector: "exact-duplicate",
  source: "rule",
  confidence: 1,
  message: "Copy.",
  rowIds: ["r2", "r0"],
  cells: [],
  suggestion: {
    id: "exact-duplicate:r2/fix",
    change: { type: "delete-row", rowId: "r2" },
    rationale: "Keeps row 2.",
    source: "rule",
    confidence: 1,
  },
};

const price = fix("type-mismatch:r0.c1", cell("r0", "c1"), "450000");
const ruleStatus = fix("variant:r1.c2", cell("r1", "c2"), "Active");
const aiStatus = {
  ...fix("ai-consistency:r1.c2", cell("r1", "c2"), "Sold"),
  source: "ai" as const,
};
const sameStatus = fix("other:r1.c2", cell("r1", "c2"), "Active");
const missing = flag("missing-value:r3.c0", [cell("r3", "c0")]);
const shortRow = flag("short-row:r4", [cell("r4", "c1"), cell("r4", "c2")]);
const issues = [price, ruleStatus, aiStatus, removal, missing, shortRow];

function act(
  review: ReviewLayer,
  issueId: string,
  action: ReviewAction,
  within: readonly Issue[] = issues,
) {
  const result = resolveIssue(within, review, issueId, action);
  if (!result.ok) throw new Error(result.error);
  return result.value;
}

describe("resolveIssue", () => {
  it("records accepted, rejected and edited decisions on suggestions", () => {
    expect(act(EMPTY_REVIEW, price.id, { type: "accept" })).toEqual({
      review: {
        ...EMPTY_REVIEW,
        decisions: [{ suggestionId: `${price.id}/fix`, status: "accepted" }],
      },
      issueIds: [price.id],
    });
    expect(
      act(EMPTY_REVIEW, removal.id, { type: "reject" }).review.decisions,
    ).toEqual([{ suggestionId: `${removal.id}/fix`, status: "rejected" }]);
    expect(
      act(EMPTY_REVIEW, price.id, { type: "edit", value: "451000" }).review
        .decisions,
    ).toEqual([
      { suggestionId: `${price.id}/fix`, status: "edited", value: "451000" },
    ]);
  });

  it("replaces an earlier decision on the same suggestion", () => {
    const accepted = act(EMPTY_REVIEW, price.id, { type: "accept" }).review;

    expect(
      act(accepted, price.id, { type: "reject" }).review.decisions,
    ).toEqual([{ suggestionId: `${price.id}/fix`, status: "rejected" }]);
  });

  it("rejects the undecided alternatives when one value for a cell is chosen", () => {
    const chosen = act(EMPTY_REVIEW, ruleStatus.id, { type: "accept" });

    expect(chosen.issueIds).toEqual([ruleStatus.id, aiStatus.id]);
    expect(chosen.review.decisions).toEqual([
      { suggestionId: `${ruleStatus.id}/fix`, status: "accepted" },
      { suggestionId: `${aiStatus.id}/fix`, status: "rejected" },
    ]);
    const edited = act(EMPTY_REVIEW, aiStatus.id, {
      type: "edit",
      value: "Pending",
    });
    expect(edited.issueIds).toEqual([aiStatus.id, ruleStatus.id]);
  });

  it("leaves alternatives alone on a rejection and keeps decided ones", () => {
    expect(
      act(EMPTY_REVIEW, ruleStatus.id, { type: "reject" }).issueIds,
    ).toEqual([ruleStatus.id]);
    const rejected = act(EMPTY_REVIEW, aiStatus.id, { type: "reject" }).review;
    const accepted = act(rejected, ruleStatus.id, { type: "accept" });
    expect(accepted.issueIds).toEqual([ruleStatus.id]);
  });

  it("does not settle suggestions that agree on the value", () => {
    const agreeing = [ruleStatus, sameStatus];

    expect(
      act(EMPTY_REVIEW, ruleStatus.id, { type: "accept" }, agreeing).issueIds,
    ).toEqual([ruleStatus.id]);
  });

  it("edits the single cell of a flag-only issue by hand", () => {
    expect(
      act(EMPTY_REVIEW, missing.id, { type: "edit", value: "Denver" }).review,
    ).toEqual({
      ...EMPTY_REVIEW,
      manualEdits: [{ cell: cell("r3", "c0"), value: "Denver" }],
    });
  });

  it("marks a flag-only issue as reviewed once", () => {
    const marked = act(EMPTY_REVIEW, missing.id, { type: "mark-reviewed" });

    expect(
      act(marked.review, missing.id, { type: "mark-reviewed" }).review
        .reviewMarks,
    ).toEqual([{ issueId: missing.id }]);
  });

  it("refuses actions that do not fit the issue", () => {
    const attempt = (id: string, action: ReviewAction) =>
      resolveIssue(issues, EMPTY_REVIEW, id, action);

    expect(attempt(price.id, { type: "mark-reviewed" })).toEqual({
      ok: false,
      error: "has-suggestion",
    });
    expect(attempt(missing.id, { type: "accept" })).toEqual({
      ok: false,
      error: "no-suggestion",
    });
    expect(attempt(shortRow.id, { type: "edit", value: "x" })).toEqual({
      ok: false,
      error: "not-editable",
    });
    expect(attempt(removal.id, { type: "edit", value: "x" })).toEqual({
      ok: false,
      error: "not-editable",
    });
    expect(attempt("nope", { type: "accept" })).toEqual({
      ok: false,
      error: "unknown-issue",
    });
  });
});

describe("reopenIssue", () => {
  it("removes the decision, manual edit or mark that resolved the issue", () => {
    let review = act(EMPTY_REVIEW, price.id, { type: "accept" }).review;
    review = act(review, missing.id, { type: "edit", value: "x" }).review;
    review = act(review, shortRow.id, { type: "mark-reviewed" }).review;

    const reopened = [price.id, missing.id, shortRow.id].reduce(
      (current, id) => reopenIssue(issues, current, id),
      review,
    );

    expect(reopened).toEqual(EMPTY_REVIEW);
    expect(reopenIssue(issues, review, "nope")).toBe(review);
  });

  it("opens the issue again without touching other issues", () => {
    let review = act(EMPTY_REVIEW, price.id, { type: "accept" }).review;
    review = act(review, removal.id, { type: "accept" }).review;
    const statuses = issueStatuses(
      issues,
      reopenIssue(issues, review, price.id),
    );

    expect(statuses.get(price.id)).toBe("open");
    expect(statuses.get(removal.id)).toBe("decided");
  });
});

describe("bulkAcceptable", () => {
  const all = issues.map((issue) => issue.id);

  it("lists open suggestions and leaves out flags and competing suggestions", () => {
    expect(bulkAcceptable(issues, EMPTY_REVIEW, all)).toEqual([
      price.id,
      removal.id,
    ]);
  });

  it("includes the one competing suggestion left open and skips decided ones", () => {
    const rejected = act(EMPTY_REVIEW, aiStatus.id, { type: "reject" }).review;
    const decided = act(rejected, price.id, { type: "accept" }).review;

    expect(bulkAcceptable(issues, decided, all)).toEqual([
      ruleStatus.id,
      removal.id,
    ]);
  });

  it("considers only the issues shown", () => {
    expect(bulkAcceptable(issues, EMPTY_REVIEW, [removal.id, "nope"])).toEqual([
      removal.id,
    ]);
  });
});

describe("issueResolutions", () => {
  it("says how each issue was resolved", () => {
    let review = act(EMPTY_REVIEW, price.id, {
      type: "edit",
      value: "1",
    }).review;
    review = act(review, ruleStatus.id, { type: "accept" }).review;
    review = act(review, removal.id, { type: "reject" }).review;
    review = act(review, missing.id, { type: "edit", value: "Golden" }).review;
    review = act(review, shortRow.id, { type: "mark-reviewed" }).review;

    expect(Object.fromEntries(issueResolutions(issues, review))).toEqual({
      [price.id]: { kind: "edited", value: "1" },
      [ruleStatus.id]: { kind: "accepted" },
      [aiStatus.id]: { kind: "superseded" },
      [removal.id]: { kind: "rejected" },
      [missing.id]: { kind: "edited", value: "Golden" },
      [shortRow.id]: { kind: "reviewed" },
    });
  });

  it("returns null for open issues", () => {
    expect(issueResolutions([price], EMPTY_REVIEW).get(price.id)).toBeNull();
  });
});

describe("precomputed statuses", () => {
  it("give the same answers as statuses computed inside", () => {
    const review = act(EMPTY_REVIEW, price.id, { type: "accept" }).review;
    const statuses = issueStatuses(issues, review);
    const all = issues.map((issue) => issue.id);

    expect(
      bulkAcceptable(
        issues,
        review,
        all,
        statuses,
        findSuggestionConflicts(issues),
      ),
    ).toEqual(bulkAcceptable(issues, review, all));
    expect(issueResolutions(issues, review, statuses)).toEqual(
      issueResolutions(issues, review),
    );
  });
});
