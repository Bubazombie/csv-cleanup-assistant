import { describe, expect, it } from "vitest";

import { type Session } from "@/core/model/session";
import {
  aiStatus,
  extraFields,
  lowPrice,
  missingPrice,
  openedFile,
  priceFix,
  removal,
  ruleStatus,
  statusFix,
} from "@/features/testing/review-fixture";

import {
  freshReview,
  restoredReview,
  reviewReducer,
  shownIssues,
  toSession,
  type ReviewEvent,
  type ReviewState,
} from "./review-state";

const run = (state: ReviewState, ...events: ReviewEvent[]) =>
  events.reduce(reviewReducer, state);
const fresh = freshReview(openedFile);
const accept = (issueId: string): ReviewEvent => ({
  type: "resolve",
  issueId,
  action: { type: "accept" },
});

describe("freshReview", () => {
  it("starts with every check running and the first open issue selected", () => {
    expect(fresh.selectedId).toBe(statusFix.id);
    expect(Object.values(fresh.checks)).toEqual(
      Array.from({ length: 4 }, () => ({ status: "running" })),
    );
    expect(fresh.issues.map((issue) => issue.id)).toEqual(
      openedFile.ruleIssues.map((issue) => issue.id),
    );
  });
});

describe("reviewReducer", () => {
  it("accepts a change, records it for undo, says so and moves to the next open issue", () => {
    const state = run(fresh, accept(statusFix.id));

    expect(state.review.decisions).toEqual([
      { suggestionId: `${statusFix.id}/fix`, status: "accepted" },
    ]);
    expect(state.history).toEqual([[statusFix.id]]);
    expect(state.selectedId).toBe(priceFix.id);
    expect(state.focus).toEqual({ issueId: priceFix.id, serial: 1 });
    expect(state.message?.text).toBe("Line 2, status: change accepted.");
  });

  it("says what each kind of decision did", () => {
    const said = (event: ReviewEvent) => run(fresh, event).message?.text;

    expect(said(accept(removal.id))).toBe("Line 4: row removed.");
    expect(
      said({
        type: "resolve",
        issueId: removal.id,
        action: { type: "reject" },
      }),
    ).toBe("Line 4: both rows kept.");
    expect(
      said({
        type: "resolve",
        issueId: priceFix.id,
        action: { type: "reject" },
      }),
    ).toBe("Line 2, price: original value kept.");
    expect(
      said({
        type: "resolve",
        issueId: missingPrice.id,
        action: { type: "mark-reviewed" },
      }),
    ).toBe("Line 3, price: marked as correct.");
    expect(
      said({
        type: "resolve",
        issueId: missingPrice.id,
        action: { type: "edit", value: "" },
      }),
    ).toBe("Line 3, price: changed to an empty value.");
  });

  it("ignores an action that does not fit the issue", () => {
    expect(run(fresh, accept(missingPrice.id))).toBe(fresh);
  });

  it("skips to the next open issue without deciding, wrapping around", () => {
    const state = run(
      fresh,
      { type: "select", issueId: lowPrice.id },
      {
        type: "skip",
        issueId: lowPrice.id,
      },
    );

    expect(state.selectedId).toBe(statusFix.id);
    expect(state.review.reviewMarks).toEqual([]);
  });

  it("stays on the issue when nothing else is open", () => {
    const decided = run(
      fresh,
      accept(statusFix.id),
      accept(priceFix.id),
      accept(removal.id),
      accept(ruleStatus.id),
      {
        type: "resolve",
        issueId: extraFields.id,
        action: { type: "mark-reviewed" },
      },
      {
        type: "resolve",
        issueId: lowPrice.id,
        action: { type: "mark-reviewed" },
      },
    );

    expect(decided.selectedId).toBe(missingPrice.id);
    expect(
      run(decided, { type: "skip", issueId: missingPrice.id }).selectedId,
    ).toBe(missingPrice.id);
  });

  it("undoes one issue's decision from its item, and the last action from the header", () => {
    const decided = run(fresh, accept(statusFix.id), accept(priceFix.id));
    const one = run(decided, { type: "reopen", issueId: statusFix.id });

    expect(one.review.decisions).toEqual([
      { suggestionId: `${priceFix.id}/fix`, status: "accepted" },
    ]);
    expect(one.history).toEqual([[priceFix.id]]);
    expect(one.selectedId).toBe(statusFix.id);
    expect(one.message?.text).toBe("Line 2, status: decision undone.");

    const last = run(decided, { type: "undo-last" });
    expect(last.history).toEqual([[statusFix.id]]);
    expect(last.selectedId).toBe(priceFix.id);
    expect(run(fresh, { type: "undo-last" })).toBe(fresh);
  });

  it("accepts every acceptable change shown as one undoable step", () => {
    const state = run(
      fresh,
      { type: "filter", filter: "format" },
      {
        type: "accept-shown",
      },
    );

    expect(state.review.decisions).toEqual([
      { suggestionId: `${priceFix.id}/fix`, status: "accepted" },
    ]);
    expect(state.message?.text).toBe("1 change accepted.");

    const all = run(fresh, { type: "accept-shown" });
    expect(all.history).toEqual([
      [statusFix.id, priceFix.id, removal.id, ruleStatus.id],
    ]);
    expect(all.message?.text).toBe("4 changes accepted.");
    expect(run(all, { type: "undo-last" }).message?.text).toBe(
      "4 decisions undone.",
    );
    expect(run(all, { type: "accept-shown" })).toBe(all);
  });

  it("lets competing suggestions wait for the user in a bulk accept", () => {
    const withAi = run(fresh, {
      type: "check-ended",
      task: "consistency",
      state: { status: "done", found: 1 },
      issues: [aiStatus],
    });
    const state = run(withAi, { type: "accept-shown" });

    expect(state.history).toEqual([[statusFix.id, priceFix.id, removal.id]]);
    const chosen = run(state, accept(aiStatus.id));
    expect(chosen.history.at(-1)).toEqual([aiStatus.id, ruleStatus.id]);
  });

  it("opens and closes the edit form, and saves the edited value", () => {
    const editing = run(fresh, { type: "edit-start", issueId: priceFix.id });
    expect(editing).toMatchObject({
      editingId: priceFix.id,
      selectedId: priceFix.id,
    });
    expect(run(editing, { type: "edit-cancel" })).toMatchObject({
      editingId: null,
      focus: { issueId: priceFix.id },
    });
    expect(run(fresh, { type: "edit-cancel" })).toBe(fresh);

    const saved = run(editing, {
      type: "resolve",
      issueId: priceFix.id,
      action: { type: "edit", value: "455000" },
    });
    expect(saved.editingId).toBeNull();
    expect(saved.message?.text).toBe("Line 2, price: changed to 455000.");
  });

  it("shows the first open issue of a column and switches to the issue list", () => {
    const state = run(
      fresh,
      { type: "filter", filter: "duplicate" },
      { type: "view", view: "table" },
      { type: "show-column", columnId: "c2" },
    );

    expect(state).toMatchObject({
      filter: "all",
      selectedId: priceFix.id,
      view: "issues",
    });
    expect(run(fresh, { type: "show-column", columnId: "c3" })).toBe(fresh);
  });

  it("filters the list by kind", () => {
    const state = run(fresh, { type: "filter", filter: "suspicious" });

    expect(shownIssues(state).map((issue) => issue.id)).toEqual([lowPrice.id]);
  });

  it("adds a check's issues in file order and says what it found", () => {
    const state = run(fresh, {
      type: "check-ended",
      task: "consistency",
      state: { status: "done", found: 1 },
      issues: [aiStatus, statusFix],
    });

    expect(state.issues.map((issue) => issue.id)).toEqual([
      statusFix.id,
      priceFix.id,
      missingPrice.id,
      removal.id,
      extraFields.id,
      ruleStatus.id,
      aiStatus.id,
      lowPrice.id,
    ]);
    expect(state.checks.consistency).toEqual({ status: "done", found: 1 });
    expect(state.message?.text).toBe("Variants check done: 1 issue added.");
  });

  it("says when a check finds nothing or fails, and when it runs again", () => {
    const said = (event: ReviewEvent) => run(fresh, event).message?.text;

    expect(
      said({
        type: "check-ended",
        task: "duplicates",
        state: { status: "done", found: 0 },
        issues: [],
      }),
    ).toBe("Near duplicates check done: nothing found.");
    expect(
      said({
        type: "check-ended",
        task: "validations",
        state: { status: "failed", message: "Try again later." },
        issues: [],
      }),
    ).toBe("Impossible values check could not finish. Try again later.");
    expect(
      said({ type: "check-running", task: "derivations", again: true }),
    ).toBe("Missing values check running again.");
    expect(
      run(fresh, { type: "check-running", task: "derivations", again: false })
        .message,
    ).toBeNull();
  });

  it("selects a new issue when a check adds one after everything was resolved", () => {
    const resolved = run(
      fresh,
      { type: "accept-shown" },
      ...[missingPrice, extraFields, lowPrice].map((issue): ReviewEvent => ({
        type: "resolve",
        issueId: issue.id,
        action: { type: "mark-reviewed" },
      })),
    );
    const cleared = { ...resolved, selectedId: null };
    const state = run(cleared, {
      type: "check-ended",
      task: "consistency",
      state: { status: "done", found: 1 },
      issues: [aiStatus],
    });

    expect(state.selectedId).toBe(aiStatus.id);
  });
});

describe("saved sessions", () => {
  it("round-trips a review through the session format", () => {
    const state = run(fresh, accept(statusFix.id), {
      type: "check-ended",
      task: "consistency",
      state: { status: "done", found: 1 },
      issues: [aiStatus],
    });
    const restored = restoredReview(toSession(state));

    expect(restored.issues).toEqual(state.issues);
    expect(restored.review).toEqual(state.review);
    expect(restored.history).toEqual(state.history);
    expect(restored.ruleIssues).toEqual(openedFile.ruleIssues);
    expect(restored.selectedId).toBe(priceFix.id);
    expect(restored.nearDuplicates).toBeUndefined();
  });

  it("restores a check that was running as failed, so it keeps Try again", () => {
    const session: Session = toSession(fresh);
    const restored = restoredReview(session);

    expect(restored.checks.consistency).toEqual({
      status: "failed",
      message: "This check stopped when the page was closed. Try again.",
    });
  });
});
