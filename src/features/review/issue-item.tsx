import { memo, useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  ChangeMarkLines,
  TONE_TINT,
  type MarkTone,
} from "@/components/ui/change-mark";
import { type Dataset } from "@/core/model/dataset";
import { type Issue } from "@/core/model/issue";
import { type ReviewAction, type Resolution } from "@/core/review/review-layer";

import { doneLabel, KIND_LABELS, whereIs } from "./review-copy";
import {
  isRowRemoval,
  issueColumn,
  issueLine,
  keptLine,
  originalValue,
} from "./review-model";

const ACTION = "min-h-11 px-3.5 text-14 md:min-h-9";

const BADGE: Record<MarkTone, string> = {
  rule: "border-rule text-rule",
  ai: "border-ai text-ai",
};

export type IssueItemHandlers = {
  readonly onSelect: (issueId: string) => void;
  readonly onResolve: (issueId: string, action: ReviewAction) => void;
  readonly onSkip: (issueId: string) => void;
  readonly onReopen: (issueId: string) => void;
  readonly onEditStart: (issueId: string) => void;
  readonly onEditCancel: () => void;
  readonly itemRef: (issueId: string, element: HTMLElement | null) => void;
  readonly titleRef: (issueId: string, element: HTMLElement | null) => void;
};

/** One issue in the review list: what it proposes, why, and what the user can do with it. */
export const IssueItem = memo(function IssueItem({
  issue,
  dataset,
  resolution,
  selected,
  editing,
  handlers,
}: {
  issue: Issue;
  dataset: Dataset;
  resolution: Resolution | null;
  selected: boolean;
  editing: boolean;
  handlers: IssueItemHandlers;
}) {
  const tone: MarkTone = issue.source === "ai" ? "ai" : "rule";
  const change = issue.suggestion?.change;
  const removal = isRowRemoval(issue);
  const flag = issue.suggestion === null;
  const column = issueColumn(dataset, issue);
  const editable = !removal && column !== null;
  const original = originalValue(dataset, issue);
  const open = resolution === null;

  return (
    <li
      ref={(element) => handlers.itemRef(issue.id, element)}
      data-motion
      className={`border-b border-line-soft p-4 md:px-6 md:py-4.5 ${selected ? "bg-selected" : "bg-white"} ${open ? "" : "text-muted"}`}
    >
      <div className="flex items-center gap-2.5">
        <button
          ref={(element) => handlers.titleRef(issue.id, element)}
          type="button"
          onClick={() => handlers.onSelect(issue.id)}
          className="p-0 text-left text-16 font-semibold underline decoration-transparent underline-offset-3 hover:decoration-current"
        >
          {whereIs(dataset, issue)}
        </button>
        <span
          className={`rounded-full border px-1.75 text-12 leading-4.5 font-medium ${BADGE[tone]}`}
        >
          {tone === "ai" ? "AI" : "Rule"}
        </span>
        <span className="ml-auto text-13 text-muted">
          {KIND_LABELS[issue.kind]}
        </span>
      </div>

      {change?.type === "set-cell" && (
        <p
          className={`mt-2.5 inline-flex flex-col gap-0.5 rounded-sm px-2 py-1.5 font-mono text-14 leading-value ${TONE_TINT[tone]}`}
        >
          <ChangeMarkLines
            after={change.to}
            before={change.from}
            tone={tone}
            size="panel"
          />
        </p>
      )}
      {removal && (
        <p className="mt-2.5 text-15">
          Remove line {issueLine(dataset, issue)}
          {keptLine(dataset, issue) === null
            ? "."
            : `, which repeats line ${keptLine(dataset, issue)}.`}
        </p>
      )}
      {flag && issue.cells.length > 0 && (
        <p className="mt-2.5">
          <span
            className={`rounded-mark bg-flag px-1.5 py-0.75 font-mono text-14 ${original === "" ? "text-muted italic" : "text-ink"}`}
          >
            {original === "" ? "empty" : original}
          </span>
        </p>
      )}
      <p className="mt-2 text-14 leading-body text-muted">
        {issue.suggestion?.rationale ?? issue.message}
      </p>

      {open && editing && column !== null && (
        <EditForm
          columnName={column.name}
          initial={change?.type === "set-cell" ? change.to : original}
          onSave={(value) =>
            handlers.onResolve(issue.id, { type: "edit", value })
          }
          onCancel={handlers.onEditCancel}
        />
      )}
      {open && !editing && (
        <div className="mt-3 flex enter flex-wrap items-center gap-2">
          <Button
            variant="dark"
            className={ACTION}
            onClick={() =>
              handlers.onResolve(issue.id, {
                type: flag ? "mark-reviewed" : "accept",
              })
            }
          >
            {removal ? "Remove row" : flag ? "It is correct" : "Accept"}
          </Button>
          <Button
            variant="light"
            className={ACTION}
            onClick={() =>
              flag
                ? handlers.onSkip(issue.id)
                : handlers.onResolve(issue.id, { type: "reject" })
            }
          >
            {removal ? "Keep both" : flag ? "Skip for now" : "Keep original"}
          </Button>
          {editable && (
            <Button
              variant="link"
              className="min-h-11 px-2.5 text-14 md:min-h-9"
              onClick={() => handlers.onEditStart(issue.id)}
            >
              Edit value
            </Button>
          )}
        </div>
      )}
      {resolution !== null && (
        <div className="mt-2.5 flex enter items-center gap-2 text-14">
          <svg
            aria-hidden="true"
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="flex-none text-ink"
          >
            <path d="m5 12.5 4.5 4.5L19 7.5" />
          </svg>
          <span>{doneLabel(issue, resolution)}</span>
          <Button
            variant="link"
            aria-label={`Undo the decision on ${whereIs(dataset, issue)}`}
            className="ml-1 min-h-11 px-1.5 md:min-h-8"
            onClick={() => handlers.onReopen(issue.id)}
          >
            Undo
          </Button>
        </div>
      )}
    </li>
  );
});

function EditForm({
  columnName,
  initial,
  onSave,
  onCancel,
}: {
  columnName: string;
  initial: string;
  onSave: (value: string) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState(initial);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    input.current?.focus({ preventScroll: true });
    input.current?.select();
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // Esc inside the Start over dialog closes the dialog instead.
      const inDialog =
        event.target instanceof Element && event.target.closest("dialog");
      if (event.key !== "Escape" || inDialog) return;
      event.preventDefault();
      event.stopPropagation();
      onCancel();
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [onCancel]);

  return (
    <form
      className="mt-3 flex enter flex-wrap gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        onSave(draft);
      }}
    >
      <label className="basis-full text-13 text-muted">
        New value for {columnName}
        <input
          ref={input}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          className="mt-1 block min-h-10 w-full rounded-control border border-ink px-2.5 font-mono text-14 text-ink"
        />
      </label>
      <Button type="submit" variant="dark" className={ACTION}>
        Save value
      </Button>
      <Button variant="light" className={ACTION} onClick={onCancel}>
        Cancel
      </Button>
    </form>
  );
}
