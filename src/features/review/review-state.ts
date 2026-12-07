import { ANALYSIS_TASKS, type AnalysisTask } from "@/core/analysis/tasks";
import { type Dataset } from "@/core/model/dataset";
import { type ColumnId } from "@/core/model/ids";
import { type Issue, type IssueKind } from "@/core/model/issue";
import { type CheckState, type Session } from "@/core/model/session";
import { type NearDuplicatePair } from "@/core/near-duplicates/find-near-duplicates";
import { type ColumnProfile } from "@/core/profile/column-profile";
import { issueStatuses } from "@/core/review/issue-status";
import { orderByPosition } from "@/core/review/order";
import {
  EMPTY_REVIEW,
  bulkAcceptable,
  reopenIssue,
  resolveIssue,
  type ReviewAction,
  type ReviewLayer,
} from "@/core/review/review-layer";

import { type OpenedFile } from "@/features/galley/opened-file";

import {
  CHECK_LABELS,
  checkEndedMessage,
  resolvedMessage,
  whereIs,
} from "./review-copy";

/** How a review begins: from a file just opened, or from the review saved in this browser. */
export type ReviewOrigin =
  | { readonly kind: "fresh"; readonly file: OpenedFile }
  | { readonly kind: "restored"; readonly session: Session };

export type KindFilter = "all" | IssueKind;
export type PaneView = "issues" | "table";

/** A request to move focus to an issue's title once the control that had focus is gone. */
export type FocusRequest = {
  readonly issueId: string;
  readonly serial: number;
};

export type ReviewState = {
  readonly fileName: string;
  readonly fileBytes: number;
  readonly dataset: Dataset;
  readonly profiles: readonly ColumnProfile[];
  /** The rule Issues the model findings are merged with. */
  readonly ruleIssues: Issue[];
  /** Rule and model Issues, in the order they appear in the file. Replaced, never changed. */
  readonly issues: Issue[];
  /** Found with the rules for a fresh file; a restored review finds them again if needed. */
  readonly nearDuplicates: readonly NearDuplicatePair[] | undefined;
  readonly checks: Readonly<Record<AnalysisTask, CheckState>>;
  readonly review: ReviewLayer;
  /** The Issue IDs each action resolved, oldest first. */
  readonly history: readonly (readonly string[])[];
  readonly selectedId: string | null;
  readonly filter: KindFilter;
  readonly editingId: string | null;
  readonly view: PaneView;
  readonly focus: FocusRequest | null;
  /** The latest status message for the live region, with a serial so repeats are seen. */
  readonly message: { readonly text: string; readonly serial: number } | null;
};

export type ReviewEvent =
  | { type: "select"; issueId: string }
  | { type: "show-column"; columnId: ColumnId }
  | { type: "filter"; filter: KindFilter }
  | { type: "view"; view: PaneView }
  | { type: "resolve"; issueId: string; action: ReviewAction }
  | { type: "skip"; issueId: string }
  | { type: "reopen"; issueId: string }
  | { type: "undo-last" }
  | { type: "accept-shown" }
  | { type: "edit-start"; issueId: string }
  | { type: "edit-cancel" }
  | { type: "check-running"; task: AnalysisTask; again: boolean }
  | {
      type: "check-ended";
      task: AnalysisTask;
      state: Exclude<CheckState, { status: "running" }>;
      issues: readonly Issue[];
    };

const RUNNING: CheckState = { status: "running" };

export function freshReview(file: OpenedFile): ReviewState {
  return withFirstOpenSelected({
    fileName: file.fileName,
    fileBytes: file.fileBytes,
    dataset: file.dataset,
    profiles: file.profiles,
    ruleIssues: [...file.ruleIssues],
    issues: [...file.ruleIssues],
    nearDuplicates: file.nearDuplicates,
    checks: {
      consistency: RUNNING,
      duplicates: RUNNING,
      derivations: RUNNING,
      validations: RUNNING,
    },
    review: EMPTY_REVIEW,
    history: [],
    selectedId: null,
    filter: "all",
    editingId: null,
    view: "issues",
    focus: null,
    message: null,
  });
}

/**
 * A review restored from this browser. A check that was still running when the page closed
 * never finished, so it is restored as failed and keeps its Try again.
 */
export function restoredReview(session: Session): ReviewState {
  const checks = Object.fromEntries(
    ANALYSIS_TASKS.map((task) => {
      const check = session.checks[task];
      return [
        task,
        check.status === "running"
          ? {
              status: "failed",
              message:
                "This check stopped when the page was closed. Try again.",
            }
          : check,
      ];
    }),
  ) as Record<AnalysisTask, CheckState>;
  return withFirstOpenSelected({
    fileName: session.fileName,
    fileBytes: session.fileBytes,
    dataset: session.dataset,
    profiles: session.profiles,
    ruleIssues: session.issues.filter((issue) => issue.source === "rule"),
    issues: session.issues,
    nearDuplicates: undefined,
    checks,
    review: {
      decisions: session.decisions,
      manualEdits: session.manualEdits,
      reviewMarks: session.reviewMarks,
    },
    history: session.history,
    selectedId: null,
    filter: "all",
    editingId: null,
    view: "issues",
    focus: null,
    message: null,
  });
}

export function toSession(state: ReviewState): Session {
  return {
    version: 2,
    fileName: state.fileName,
    fileBytes: state.fileBytes,
    dataset: state.dataset,
    profiles: [...state.profiles],
    issues: state.issues,
    checks: { ...state.checks },
    decisions: [...state.review.decisions],
    manualEdits: [...state.review.manualEdits],
    reviewMarks: [...state.review.reviewMarks],
    history: state.history.map((step) => [...step]),
  };
}

/** The Issues the current filter shows. */
export function shownIssues(state: ReviewState): readonly Issue[] {
  const { filter } = state;
  return filter === "all"
    ? state.issues
    : state.issues.filter((issue) => issue.kind === filter);
}

export function reviewReducer(
  state: ReviewState,
  event: ReviewEvent,
): ReviewState {
  switch (event.type) {
    case "select":
      return { ...state, selectedId: event.issueId, view: "issues" };
    case "show-column": {
      const statuses = issueStatuses(state.issues, state.review);
      const first = state.issues.find(
        (issue) =>
          statuses.get(issue.id) === "open" &&
          issue.cells.some((cell) => cell.columnId === event.columnId),
      );
      return first === undefined
        ? state
        : { ...state, filter: "all", selectedId: first.id, view: "issues" };
    }
    case "filter":
      return { ...state, filter: event.filter };
    case "view":
      return { ...state, view: event.view };
    case "resolve":
      return resolve(state, event.issueId, event.action);
    case "skip":
      return focusOn(state, nextOpen(state, event.issueId, state.review));
    case "reopen":
      return reopen(state, [event.issueId], event.issueId);
    case "undo-last": {
      const last = state.history.at(-1);
      return last === undefined ? state : reopen(state, last, last[0] ?? null);
    }
    case "accept-shown":
      return acceptShown(state);
    case "edit-start":
      return { ...state, editingId: event.issueId, selectedId: event.issueId };
    case "edit-cancel":
      return state.editingId === null
        ? state
        : focusOn({ ...state, editingId: null }, state.editingId);
    case "check-running":
      return {
        ...state,
        checks: { ...state.checks, [event.task]: RUNNING },
        message: event.again
          ? say(state, `${CHECK_LABELS[event.task]} check running again.`)
          : state.message,
      };
    case "check-ended":
      return checkEnded(state, event.task, event.state, event.issues);
  }
}

function resolve(
  state: ReviewState,
  issueId: string,
  action: ReviewAction,
): ReviewState {
  const result = resolveIssue(state.issues, state.review, issueId, action);
  const issue = state.issues.find((candidate) => candidate.id === issueId);
  if (!result.ok || issue === undefined) return state;
  const { review, issueIds } = result.value;
  return focusOn(
    {
      ...state,
      review,
      history: [...state.history, issueIds],
      editingId: null,
      message: say(state, resolvedMessage(state.dataset, issue, action)),
    },
    nextOpen(state, issueId, review),
  );
}

function acceptShown(state: ReviewState): ReviewState {
  const ids = bulkAcceptable(
    state.issues,
    state.review,
    shownIssues(state).map((issue) => issue.id),
  );
  if (ids.length === 0) return state;
  let review = state.review;
  const resolved: string[] = [];
  for (const id of ids) {
    const result = resolveIssue(state.issues, review, id, { type: "accept" });
    if (!result.ok) continue;
    review = result.value.review;
    resolved.push(...result.value.issueIds);
  }
  const selected =
    state.selectedId === null
      ? null
      : nextOpen(state, state.selectedId, review, true);
  return focusOn(
    {
      ...state,
      review,
      history: [...state.history, resolved],
      message: say(
        state,
        `${ids.length} ${ids.length === 1 ? "change" : "changes"} accepted.`,
      ),
    },
    selected,
  );
}

function reopen(
  state: ReviewState,
  issueIds: readonly string[],
  select: string | null,
): ReviewState {
  const review = issueIds.reduce(
    (layer, id) => reopenIssue(state.issues, layer, id),
    state.review,
  );
  const reopened = new Set(issueIds);
  const history = state.history
    .map((step) => step.filter((id) => !reopened.has(id)))
    .filter((step) => step.length > 0);
  const [only] = issueIds;
  const issue =
    issueIds.length === 1
      ? state.issues.find((candidate) => candidate.id === only)
      : undefined;
  const text =
    issue === undefined
      ? `${issueIds.length} decisions undone.`
      : `${whereIs(state.dataset, issue)}: decision undone.`;
  return focusOn(
    { ...state, review, history, editingId: null, message: say(state, text) },
    select,
  );
}

function checkEnded(
  state: ReviewState,
  task: AnalysisTask,
  check: Exclude<CheckState, { status: "running" }>,
  added: readonly Issue[],
): ReviewState {
  const known = new Set(state.issues.map((issue) => issue.id));
  const fresh = added.filter((issue) => !known.has(issue.id));
  const next: ReviewState = {
    ...state,
    issues: orderByPosition([...state.issues, ...fresh]),
    checks: { ...state.checks, [task]: check },
    message: say(state, checkEndedMessage(task, check)),
  };
  return next.selectedId === null ? withFirstOpenSelected(next) : next;
}

/**
 * The next open Issue in the list as shown, after the given one and wrapping around, judged
 * on the review as it is after the action. Stays on the given Issue when none is open, unless
 * `orNone` asks for null.
 */
function nextOpen(
  state: ReviewState,
  fromId: string,
  review: ReviewLayer,
  orNone = false,
): string | null {
  const statuses = issueStatuses(state.issues, review);
  const order = shownIssues(state).map((issue) => issue.id);
  const start = order.indexOf(fromId);
  const rest =
    start === -1
      ? order
      : [...order.slice(start + 1), ...order.slice(0, start + 1)];
  const found = rest.find((id) => statuses.get(id) === "open");
  return found ?? (orNone ? null : fromId);
}

function withFirstOpenSelected(state: ReviewState): ReviewState {
  const statuses = issueStatuses(state.issues, state.review);
  const first = state.issues.find((issue) => statuses.get(issue.id) === "open");
  return { ...state, selectedId: first?.id ?? null };
}

function focusOn(state: ReviewState, issueId: string | null): ReviewState {
  return {
    ...state,
    selectedId: issueId ?? state.selectedId,
    focus:
      issueId === null
        ? state.focus
        : { issueId, serial: (state.focus?.serial ?? 0) + 1 },
  };
}

function say(state: ReviewState, text: string): ReviewState["message"] {
  return { text, serial: (state.message?.serial ?? 0) + 1 };
}
