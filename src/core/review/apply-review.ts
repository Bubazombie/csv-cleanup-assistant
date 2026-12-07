import { serializeRecord } from "../export/csv";
import {
  cellValue,
  type CellRef,
  type Column,
  type Dataset,
  type Row,
} from "../model/dataset";
import { cellKey, type RowId } from "../model/ids";
import { type Issue, type IssueKind, type Suggestion } from "../model/issue";
import {
  type ChangeLog,
  type ChangeLogEntry,
  type Decision,
  type ManualEdit,
} from "../model/review";

export type SkippedChange =
  | {
      origin: "suggestion";
      suggestionId: string;
      reason: "overridden" | "row-deleted" | "invalid-edit" | "unknown-target";
    }
  | {
      origin: "manual-edit";
      cell: CellRef;
      reason: "overridden" | "row-deleted" | "unknown-target";
    };

export type ReviewOutcome = {
  /** A new dataset; rows keep their original IDs and lines. */
  dataset: Dataset;
  changeLog: ChangeLog;
  /** Approved changes that could not be applied, with the reason, so none is lost silently. */
  skipped: SkippedChange[];
};

/** Manual edits win over edited suggestions, which win over accepted ones. */
const PRECEDENCE = { accepted: 1, edited: 2, manual: 3 } as const;

type Origin = keyof typeof PRECEDENCE;

type CellCandidate = {
  cell: CellRef;
  value: string;
  origin: Origin;
  precedence: number;
  confidence: number;
  order: number;
  log: Pick<ChangeLogEntry, "issueKind" | "source" | "rationale">;
  skip: (
    reason: "overridden" | "row-deleted" | "unknown-target",
  ) => SkippedChange;
};

type Deletion = { rowId: RowId; issue: Issue; suggestion: Suggestion };

/**
 * Applies the user's decisions and manual edits to a copy of the dataset and records every
 * change. The original dataset is never modified.
 */
export function applyReview(
  dataset: Dataset,
  issues: readonly Issue[],
  decisions: readonly Decision[],
  manualEdits: readonly ManualEdit[],
): ReviewOutcome {
  const rows = new Map(dataset.rows.map((row) => [row.id, row]));
  const columns = new Map(dataset.columns.map((column) => [column.id, column]));
  const skipped: SkippedChange[] = [];
  const isKnownCell = (cell: CellRef) =>
    rows.has(cell.rowId) && columns.has(cell.columnId);

  const { candidates, deletions } = approvedChanges(
    issues,
    decisions,
    manualEdits,
    skipped,
  );

  const deletionsByRow = new Map<RowId, Deletion>();
  for (const deletion of deletions) {
    if (!rows.has(deletion.rowId)) {
      skipped.push({
        origin: "suggestion",
        suggestionId: deletion.suggestion.id,
        reason: "unknown-target",
      });
    } else if (deletionsByRow.has(deletion.rowId)) {
      skipped.push({
        origin: "suggestion",
        suggestionId: deletion.suggestion.id,
        reason: "overridden",
      });
    } else {
      deletionsByRow.set(deletion.rowId, deletion);
    }
  }

  const discardedByRow = new Map<RowId, number>();
  const winners = new Map<string, CellCandidate>();
  for (const candidate of candidates) {
    if (!isKnownCell(candidate.cell)) {
      skipped.push(candidate.skip("unknown-target"));
      continue;
    }
    const { rowId } = candidate.cell;
    if (deletionsByRow.has(rowId)) {
      discardedByRow.set(rowId, (discardedByRow.get(rowId) ?? 0) + 1);
      skipped.push(candidate.skip("row-deleted"));
      continue;
    }
    const key = cellKey(candidate.cell);
    const current = winners.get(key);
    if (current === undefined || outranks(candidate, current)) {
      if (current !== undefined) skipped.push(current.skip("overridden"));
      winners.set(key, candidate);
    } else {
      skipped.push(candidate.skip("overridden"));
    }
  }

  const changeLog: ChangeLog = [];
  const keptRows: Row[] = [];
  for (const row of dataset.rows) {
    const deletion = deletionsByRow.get(row.id);
    if (deletion !== undefined) {
      changeLog.push(
        deletionEntry(row, deletion, discardedByRow.get(row.id) ?? 0),
      );
      continue;
    }
    const values = dataset.columns.map((column) => {
      const before = cellValue(row, column.index);
      const winner = winners.get(
        cellKey({ rowId: row.id, columnId: column.id }),
      );
      if (winner === undefined || winner.value === before) return before;
      changeLog.push(cellEntry(row, column, before, winner));
      return winner.value;
    });
    keptRows.push({ ...row, values });
  }

  return {
    dataset: {
      columns: dataset.columns.map((column) => ({ ...column })),
      rows: keptRows,
    },
    changeLog,
    skipped,
  };
}

/** The value an approved change gives a cell, and how the user approved it. */
export type ApprovedCell = {
  readonly value: string;
  readonly origin: Origin;
  readonly source: ChangeLogEntry["source"];
};

export type ApprovedReview = {
  /** By cell key; the winning change for each cell, settled as applyReview settles it. */
  readonly cells: ReadonlyMap<string, ApprovedCell>;
  readonly deletedRows: ReadonlySet<RowId>;
};

/**
 * What the approved changes do to each cell they touch, without building a new dataset, so a
 * view can show the reviewed values as the user decides. Targets are not checked against a
 * dataset; a view looks up only cells that exist.
 */
export function approvedReview(
  issues: readonly Issue[],
  decisions: readonly Decision[],
  manualEdits: readonly ManualEdit[],
): ApprovedReview {
  const { candidates, deletions } = approvedChanges(
    issues,
    decisions,
    manualEdits,
    [],
  );
  const winners = new Map<string, CellCandidate>();
  for (const candidate of candidates) {
    const key = cellKey(candidate.cell);
    const current = winners.get(key);
    if (current === undefined || outranks(candidate, current))
      winners.set(key, candidate);
  }
  return {
    cells: new Map(
      [...winners].map(([key, winner]) => [
        key,
        {
          value: winner.value,
          origin: winner.origin,
          source: winner.log.source,
        },
      ]),
    ),
    deletedRows: new Set(deletions.map((deletion) => deletion.rowId)),
  };
}

function approvedChanges(
  issues: readonly Issue[],
  decisions: readonly Decision[],
  manualEdits: readonly ManualEdit[],
  skipped: SkippedChange[],
): { candidates: CellCandidate[]; deletions: Deletion[] } {
  const decisionBySuggestion = new Map(
    decisions.map((decision) => [decision.suggestionId, decision]),
  );
  const candidates: CellCandidate[] = [];
  const deletions: Deletion[] = [];

  issues.forEach((issue, order) => {
    const suggestion = issue.suggestion;
    const decision =
      suggestion === null ? undefined : decisionBySuggestion.get(suggestion.id);
    if (
      suggestion === null ||
      decision === undefined ||
      decision.status === "rejected"
    )
      return;
    const skip = (reason: SkippedChange["reason"]): SkippedChange => ({
      origin: "suggestion",
      suggestionId: suggestion.id,
      reason,
    });

    if (suggestion.change.type === "delete-row") {
      if (decision.status === "edited") skipped.push(skip("invalid-edit"));
      else
        deletions.push({ rowId: suggestion.change.rowId, issue, suggestion });
      return;
    }
    const edited = decision.status === "edited";
    candidates.push({
      cell: suggestion.change.cell,
      value: edited ? decision.value : suggestion.change.to,
      origin: edited ? "edited" : "accepted",
      precedence: edited ? PRECEDENCE.edited : PRECEDENCE.accepted,
      confidence: suggestion.confidence,
      order,
      log: {
        issueKind: issue.kind,
        source: suggestion.source,
        rationale: edited
          ? `${suggestion.rationale} The suggested value was edited during review.`
          : suggestion.rationale,
      },
      skip,
    });
  });

  const issueKindByCell = new Map<string, IssueKind>();
  // Only manual edits need it, and walking every cell of every issue is costly at the limits.
  for (const issue of manualEdits.length === 0 ? [] : issues) {
    for (const cell of issue.cells) {
      if (!issueKindByCell.has(cellKey(cell)))
        issueKindByCell.set(cellKey(cell), issue.kind);
    }
  }
  manualEdits.forEach((edit, order) => {
    candidates.push({
      cell: edit.cell,
      value: edit.value,
      origin: "manual",
      precedence: PRECEDENCE.manual,
      confidence: 1,
      order,
      log: {
        issueKind: issueKindByCell.get(cellKey(edit.cell)) ?? null,
        source: "manual",
        rationale: "Edited by hand during review.",
      },
      skip: (reason) => ({ origin: "manual-edit", cell: edit.cell, reason }),
    });
  });

  return { candidates, deletions };
}

/** The latest manual edit wins; between suggestions, higher confidence, then the earlier issue. */
function outranks(candidate: CellCandidate, current: CellCandidate): boolean {
  if (candidate.precedence !== current.precedence)
    return candidate.precedence > current.precedence;
  if (candidate.precedence === PRECEDENCE.manual)
    return candidate.order > current.order;
  if (candidate.confidence !== current.confidence)
    return candidate.confidence > current.confidence;
  return candidate.order < current.order;
}

function cellEntry(
  row: Row,
  column: Column,
  before: string,
  winner: CellCandidate,
): ChangeLogEntry {
  return {
    type: "set-cell",
    rowId: row.id,
    line: row.line,
    columnId: column.id,
    columnName: column.name,
    before,
    after: winner.value,
    ...winner.log,
  };
}

function deletionEntry(
  row: Row,
  deletion: Deletion,
  discarded: number,
): ChangeLogEntry {
  const note =
    discarded === 0
      ? ""
      : ` ${discarded} other approved ${discarded === 1 ? "change to this row was" : "changes to this row were"} discarded.`;
  return {
    type: "delete-row",
    rowId: row.id,
    line: row.line,
    columnId: null,
    columnName: null,
    before: serializeRecord(row.values),
    after: "",
    issueKind: deletion.issue.kind,
    source: deletion.suggestion.source,
    rationale: `${deletion.suggestion.rationale}${note}`,
  };
}
