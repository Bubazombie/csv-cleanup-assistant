import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type RefObject,
} from "react";

import { AppBar } from "@/components/ui/app-bar";
import { Button } from "@/components/ui/button";
import { ChangeMarkLines, TONE_TINT } from "@/components/ui/change-mark";
import { Dialog } from "@/components/ui/dialog";
import { ANALYSIS_TASKS } from "@/core/analysis/tasks";
import { NUMERIC_COLUMN_TYPES } from "@/core/profile/column-profile";
import { approvedReview } from "@/core/review/apply-review";
import { findSuggestionConflicts } from "@/core/review/conflicts";
import { issueStatuses } from "@/core/review/issue-status";
import {
  bulkAcceptable,
  issueResolutions,
  type ReviewAction,
} from "@/core/review/review-layer";
import { exportReview } from "@/features/export/export-review";
import { countOf, typeLabel } from "@/features/galley/format";
import { type Services } from "@/features/galley/services";

import { AiChecks } from "./ai-checks";
import { DataTable, type TableColumn, type TableTarget } from "./data-table";
import { IssueItem, type IssueItemHandlers } from "./issue-item";
import { reveal } from "./reveal";
import { exportMessage, FILTERS } from "./review-copy";
import {
  countByKind,
  indexForTable,
  markedCells,
  openByColumn,
} from "./review-model";
import {
  freshReview,
  restoredReview,
  reviewReducer,
  shownIssues,
  type ReviewOrigin,
  type ReviewState,
} from "./review-state";
import { useAiChecks } from "./use-ai-checks";
import { useAutosave } from "./use-autosave";
import { useListWindow } from "./use-list-window";

const PRESSED = "border-ink bg-ink text-white hover:shadow-hover-pressed";
const UNPRESSED =
  "border-line-strong bg-white text-ink hover:shadow-hover-light";

function initialState(origin: ReviewOrigin): ReviewState {
  return origin.kind === "fresh"
    ? freshReview(origin.file)
    : restoredReview(origin.session);
}

export function ReviewScreen({
  origin,
  services,
  heading,
  announce,
  showToast,
  onNotSaving,
  onStartOver,
}: {
  origin: ReviewOrigin;
  services: Services;
  heading: RefObject<HTMLHeadingElement | null>;
  announce: (message: string) => void;
  showToast: (message: string) => void;
  onNotSaving: () => void;
  onStartOver: () => void;
}) {
  const [state, dispatch] = useReducer(reviewReducer, origin, initialState);
  const [askingStartOver, setAskingStartOver] = useState(false);
  const { dataset, issues, review, selectedId, view } = state;

  const [today] = useState(services.today);
  const { retry } = useAiChecks(
    {
      dataset,
      profiles: state.profiles,
      ruleIssues: state.ruleIssues,
      nearDuplicates: state.nearDuplicates,
      today,
      fetch: services.fetch,
    },
    dispatch,
    origin.kind === "fresh",
  );
  useAutosave(state, services.sessionStore, onNotSaving);

  useEffect(() => {
    if (state.message !== null) announce(state.message.text);
  }, [state.message, announce]);

  const statuses = useMemo(
    () => issueStatuses(issues, review),
    [issues, review],
  );
  const resolutions = useMemo(
    () => issueResolutions(issues, review, statuses),
    [issues, review, statuses],
  );
  const approved = useMemo(
    () => approvedReview(issues, review.decisions, review.manualEdits),
    [issues, review],
  );
  const tableIndex = useMemo(
    () => indexForTable(dataset, issues),
    [dataset, issues],
  );
  const kindCounts = useMemo(() => countByKind(issues), [issues]);
  const shown = useMemo(() => shownIssues(state), [state]);
  const conflicts = useMemo(() => findSuggestionConflicts(issues), [issues]);
  const bulk = useMemo(
    () =>
      bulkAcceptable(
        issues,
        review,
        shown.map((issue) => issue.id),
        statuses,
        conflicts,
      ),
    [issues, review, shown, statuses, conflicts],
  );
  const openCounts = useMemo(
    () => openByColumn(issues, statuses),
    [issues, statuses],
  );
  const columns: TableColumn[] = useMemo(
    () =>
      dataset.columns.map((column) => {
        const type = state.profiles.find(
          (profile) => profile.columnId === column.id,
        )?.inferredType;
        return {
          column,
          type: type === undefined ? "" : typeLabel(type),
          numeric: type !== undefined && NUMERIC_COLUMN_TYPES.includes(type),
          open: openCounts.get(column.id) ?? 0,
        };
      }),
    [dataset, state.profiles, openCounts],
  );

  const tableTarget = useMemo((): TableTarget | null => {
    const issue = issues.find((candidate) => candidate.id === selectedId);
    if (issue === undefined) return null;
    const change = issue.suggestion?.change;
    const rowId =
      change?.type === "delete-row" ? change.rowId : issue.rowIds[0];
    const rowIndex = tableIndex.rows.findIndex((row) => row.id === rowId);
    if (rowIndex === -1) return null;
    const [cell] = markedCells(issue);
    const columnId = issue.cells.find(
      (candidate) => `${candidate.rowId}.${candidate.columnId}` === cell,
    )?.columnId;
    return { issueId: issue.id, rowIndex, columnId: columnId ?? null };
  }, [issues, selectedId, tableIndex]);

  const windowRange = useListWindow(shown, selectedId);

  const total = issues.length;
  const resolved =
    total - [...statuses.values()].filter((s) => s === "open").length;
  const openCount = total - resolved;
  const checksDone = ANALYSIS_TASKS.every(
    (task) => state.checks[task].status === "done",
  );
  const allDone = resolved === total && checksDone;

  // Elements found by issue ID, for scrolling the selection into view and moving focus.
  const [elements] = useState(() => ({
    items: new ElementRegistry(),
    titles: new ElementRegistry(),
  }));
  const list = useRef<HTMLUListElement>(null);
  const startOverButton = useRef<HTMLButtonElement>(null);
  const keepReviewing = useRef<HTMLButtonElement>(null);

  const handlers: IssueItemHandlers = useMemo(
    () => ({
      onSelect: (issueId) => dispatch({ type: "select", issueId }),
      onResolve: (issueId, action: ReviewAction) =>
        dispatch({ type: "resolve", issueId, action }),
      onSkip: (issueId) => dispatch({ type: "skip", issueId }),
      onReopen: (issueId) => dispatch({ type: "reopen", issueId }),
      onEditStart: (issueId) => dispatch({ type: "edit-start", issueId }),
      onEditCancel: () => dispatch({ type: "edit-cancel" }),
      itemRef: elements.items.register,
      titleRef: elements.titles.register,
    }),
    [elements],
  );
  const selectFromTable = useCallback(
    (issueId: string) => dispatch({ type: "select", issueId }),
    [],
  );

  // Scrolls the list to a new selection once its item is rendered; the first one is at the top.
  const revealedItem = useRef(selectedId);
  useEffect(() => {
    if (selectedId === null || selectedId === revealedItem.current) return;
    const item = elements.items.get(selectedId);
    if (item === undefined) return;
    revealedItem.current = selectedId;
    reveal(item, list.current);
  }, [selectedId, elements, windowRange.start, windowRange.end]);

  useEffect(() => {
    const request = state.focus;
    if (request === null) return;
    const frame = requestAnimationFrame(() => {
      const active = document.activeElement;
      if (active !== null && active !== document.body && active.isConnected)
        return;
      elements.titles.get(request.issueId)?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [state.focus, elements]);

  const exportFiles = () => {
    const files = exportReview(state.fileName, dataset, issues, review);
    services.download(files.clean.name, files.clean.content);
    services.download(files.log.name, files.log.content);
    showToast(exportMessage(files.clean.name, files.log.name, openCount));
  };

  const canUndo = state.history.length > 0;
  return (
    <>
      <AppBar taglineOnNarrow={false}>
        <div className="order-3 flex basis-full items-baseline gap-3 text-14 md:order-none md:basis-auto md:border-l md:border-line md:pl-7">
          <span className="font-mono font-medium">{state.fileName}</span>
          <span className="text-muted">
            {countOf(dataset.rows.length, "row", "rows")},{" "}
            {countOf(dataset.columns.length, "column", "columns")}
          </span>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <Button
            ref={startOverButton}
            variant="ghost"
            onClick={() => setAskingStartOver(true)}
            className="min-h-11 px-2.5 text-15 md:min-h-10"
          >
            Start over
          </Button>
          <Button
            variant="light"
            aria-label="Undo"
            disabled={!canUndo}
            onClick={() => dispatch({ type: "undo-last" })}
            className={`inline-flex min-h-11 items-center gap-1.5 px-3.5 text-15 md:min-h-10 ${canUndo ? "text-ink" : ""}`}
          >
            <svg
              aria-hidden="true"
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M9 14 4 9l5-5" />
              <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
            </svg>
            <span className="hidden md:inline">Undo</span>
          </Button>
          <Button
            variant="dark"
            onClick={exportFiles}
            className="min-h-11 px-4 text-15 font-medium md:min-h-10"
          >
            <span className="hidden md:inline">Export clean file</span>
            <span className="md:hidden">Export</span>
          </Button>
        </div>
      </AppBar>

      <div
        role="group"
        aria-label="View"
        className="mx-4 mt-2.5 grid grid-cols-2 overflow-hidden rounded-panel border border-ink md:hidden"
      >
        {(["issues", "table"] as const).map((pane) => (
          <button
            key={pane}
            type="button"
            aria-pressed={view === pane}
            onClick={() => dispatch({ type: "view", view: pane })}
            className={`inline-flex min-h-11 items-center justify-center gap-2 text-15 font-medium ${view === pane ? "bg-ink text-white" : "bg-white text-ink"}`}
          >
            {pane === "issues" ? "Issues" : "Table"}
            {pane === "issues" && (
              <span
                className={`text-13 font-normal ${view === pane ? "text-line-strong" : "text-muted"}`}
              >
                {openCount} open
              </span>
            )}
          </button>
        ))}
      </div>

      <main className="flex min-h-0 flex-1 flex-wrap">
        <section
          aria-label="Data"
          className={`${view === "table" ? "flex" : "hidden md:flex"} h-full min-h-0 min-w-0 shrink grow-999 basis-140 flex-col gap-3.5 px-4 pt-3 pb-4 md:pt-5 md:pr-6 md:pb-6 md:pl-7`}
        >
          <div className="flex flex-wrap items-center gap-x-7 gap-y-2.5">
            <p className="m-0 text-15">
              <span className="font-semibold">Rows with issues</span>{" "}
              <span className="text-muted">
                {tableIndex.rows.length} of {dataset.rows.length}
              </span>
            </p>
            <Legend />
          </div>
          <DataTable
            fileName={state.fileName}
            columns={columns}
            index={tableIndex}
            statuses={statuses}
            approved={approved}
            selectedId={selectedId}
            target={tableTarget}
            onSelect={selectFromTable}
            onShowColumn={(columnId) =>
              dispatch({ type: "show-column", columnId })
            }
          />
        </section>

        <aside
          aria-label="Review"
          className={`${view === "issues" ? "flex" : "hidden md:flex"} h-full min-h-0 min-w-0 grow basis-100 flex-col border-line md:max-w-115 md:border-l`}
        >
          <div className="flex flex-col gap-3.5 border-b border-line px-4 py-3.5 md:px-6 md:pt-5 md:pb-4">
            <div className="flex items-baseline gap-3">
              <h1
                ref={heading}
                tabIndex={-1}
                className="m-0 text-22 font-bold tracking-title"
              >
                Review
              </h1>
              <p className="ml-auto text-14 text-muted">
                <span className="font-semibold text-ink">{resolved}</span> of{" "}
                {total} resolved
              </p>
            </div>
            <div
              role="progressbar"
              aria-label="Issues resolved"
              aria-valuemin={0}
              aria-valuemax={total}
              aria-valuenow={resolved}
              className="h-1 overflow-hidden rounded-full bg-line-soft"
            >
              <div
                className="h-full bg-ink motion-safe:transition-[width] motion-safe:duration-350"
                style={{
                  width: `${total === 0 ? 100 : Math.round((resolved / total) * 100)}%`,
                }}
              />
            </div>
            <AiChecks checks={state.checks} onRetry={retry} />
            <div
              role="group"
              aria-label="Show issues of one kind"
              className="-mx-4 flex flex-nowrap gap-1.5 overflow-x-auto px-4 pb-0.5 md:mx-0 md:flex-wrap md:overflow-visible md:px-0 md:pb-0"
            >
              {FILTERS.map(({ key, label }) => {
                const pressed = state.filter === key;
                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={pressed}
                    onClick={() => dispatch({ type: "filter", filter: key })}
                    className={`inline-flex min-h-11 flex-none items-center gap-1.5 rounded-full border px-3 text-14 md:min-h-8 ${pressed ? PRESSED : UNPRESSED}`}
                  >
                    {label}
                    <span
                      className={`text-12 ${pressed ? "text-line-strong" : "text-muted"}`}
                    >
                      {kindCounts[key]}
                    </span>
                  </button>
                );
              })}
            </div>
            {bulk.length > 1 && (
              <Button
                variant="light"
                onClick={() => dispatch({ type: "accept-shown" })}
                className="min-h-11 enter self-start px-3.5 text-14 md:min-h-9"
              >
                Accept all {bulk.length} suggested changes shown
              </Button>
            )}
          </div>
          {allDone && (
            <div className="mx-4 mt-4 enter rounded-panel bg-selected p-4 md:mx-6">
              <p className="m-0 text-16 font-semibold">
                Every issue is resolved
              </p>
              <p className="mt-1 mb-3 text-14 leading-body text-muted">
                Download the clean file and a log of every change you made.
              </p>
              <Button
                variant="dark"
                onClick={exportFiles}
                className="min-h-11 px-3.5 text-14 md:min-h-9"
              >
                Export clean file
              </Button>
            </div>
          )}
          <ul ref={list} className="min-h-0 flex-1 overflow-auto">
            {windowRange.start > 0 && (
              <li className="border-b border-line-soft p-4 md:px-6">
                <Button
                  variant="light"
                  onClick={windowRange.showEarlier}
                  className="min-h-11 px-3.5 text-14 md:min-h-9"
                >
                  Show earlier issues
                </Button>
              </li>
            )}
            {shown.slice(windowRange.start, windowRange.end).map((issue) => (
              <IssueItem
                key={issue.id}
                issue={issue}
                dataset={dataset}
                resolution={resolutions.get(issue.id) ?? null}
                selected={issue.id === selectedId}
                editing={issue.id === state.editingId}
                handlers={handlers}
              />
            ))}
            {windowRange.end < shown.length && (
              <li className="p-4 md:px-6">
                <Button
                  variant="light"
                  onClick={windowRange.showMore}
                  className="min-h-11 px-3.5 text-14 md:min-h-9"
                >
                  Show more issues
                </Button>
              </li>
            )}
          </ul>
        </aside>
      </main>

      <Dialog
        open={askingStartOver}
        onClose={() => setAskingStartOver(false)}
        title="Start over?"
        description={`Your review of ${state.fileName} will be cleared from this browser. The file itself is not changed.`}
        initialFocus={keepReviewing}
        returnFocus={startOverButton}
      >
        <Button
          ref={keepReviewing}
          variant="light"
          onClick={() => setAskingStartOver(false)}
          className="min-h-11 px-4 text-15 font-medium md:min-h-10"
        >
          Keep reviewing
        </Button>
        <Button
          variant="dark"
          onClick={onStartOver}
          className="min-h-11 px-4 text-15 font-medium md:min-h-10"
        >
          Start over
        </Button>
      </Dialog>
    </>
  );
}

function Legend() {
  const mark =
    "inline-flex flex-col rounded-mark px-1.25 py-0.5 font-mono text-12 leading-legend";
  return (
    <ul
      aria-label="How changes are marked"
      className="ml-auto flex flex-wrap gap-x-5.5 gap-y-2 text-13 text-muted"
    >
      <li className="flex items-center gap-2">
        <span className={`${mark} ${TONE_TINT.rule}`}>
          <ChangeMarkLines after="new" before="old" tone="rule" size="legend" />
        </span>
        Change from a rule
      </li>
      <li className="flex items-center gap-2">
        <span className={`${mark} ${TONE_TINT.ai}`}>
          <ChangeMarkLines after="new" before="old" tone="ai" size="legend" />
        </span>
        Change from AI
      </li>
      <li className="flex items-center gap-2">
        <span className="rounded-mark bg-flag px-1.25 py-0.5 font-mono text-12 text-ink">
          value
        </span>
        Needs your review
      </li>
    </ul>
  );
}

/** Elements by issue ID, filled by callback refs as items and marks mount and unmount. */
class ElementRegistry {
  private readonly elements = new Map<string, HTMLElement>();

  readonly register = (issueId: string, element: HTMLElement | null) => {
    if (element === null) this.elements.delete(issueId);
    else this.elements.set(issueId, element);
  };

  get(issueId: string): HTMLElement | undefined {
    return this.elements.get(issueId);
  }
}
