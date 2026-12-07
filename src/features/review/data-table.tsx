import {
  memo,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type Ref,
} from "react";

import {
  ChangeMarkLines,
  TONE_RING,
  TONE_TINT,
  type MarkTone,
} from "@/components/ui/change-mark";
import { GRID } from "@/components/ui/grid";
import { TooltipButton } from "@/components/ui/tooltip";
import { type Column, type Row } from "@/core/model/dataset";
import { cellKey, type ColumnId } from "@/core/model/ids";
import { type Issue } from "@/core/model/issue";
import { type ApprovedReview } from "@/core/review/apply-review";
import { type IssueStatus } from "@/core/review/issue-status";

import { scrollBehavior } from "./reveal";
import { columnButtonLabel, columnTip, markWords } from "./review-copy";
import { type TableIndex } from "./review-model";

export type TableColumn = {
  readonly column: Column;
  readonly type: string;
  readonly numeric: boolean;
  readonly open: number;
};

const MARK =
  "-mx-1.25 inline-flex flex-col gap-0.5 rounded-mark px-1.25 py-0.75 text-left leading-mark hover:shadow-hover-light focus-visible:outline-offset-1 relative max-md:after:absolute max-md:after:-inset-y-0.5 max-md:after:left-1/2 max-md:after:w-full max-md:after:min-w-11 max-md:after:-translate-x-1/2";

/** Rows are windowed: only those in view, and a few around them, are in the DOM. */
const OVERSCAN = 6;
const ROW_ESTIMATE = 57;
/** Rendered before the box has a size, such as on the first paint. */
const INITIAL_ROWS = 30;

/** Where the selected issue sits in the table, so it can be scrolled into view. */
export type TableTarget = {
  readonly issueId: string;
  readonly rowIndex: number;
  readonly columnId: ColumnId | null;
};

const STRIKE = "line-through decoration-[1.5px] text-muted";
const STRIKE_TONE: Record<MarkTone, string> = {
  rule: "decoration-rule",
  ai: "decoration-ai",
};

/** The rows that have issues, with every suggested change marked in place. */
export function DataTable({
  fileName,
  columns,
  index,
  statuses,
  approved,
  selectedId,
  target,
  onSelect,
  onShowColumn,
}: {
  fileName: string;
  columns: readonly TableColumn[];
  index: TableIndex;
  statuses: ReadonlyMap<string, IssueStatus>;
  approved: ApprovedReview;
  selectedId: string | null;
  target: TableTarget | null;
  onSelect: (issueId: string) => void;
  onShowColumn: (columnId: ColumnId) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const head = useRef<HTMLTableSectionElement>(null);
  const measured = useRef<HTMLTableRowElement>(null);
  const [viewport, setViewport] = useState({ top: 0, height: 0 });
  const [rowHeight, setRowHeight] = useState(ROW_ESTIMATE);

  useEffect(() => {
    const element = box.current;
    if (element === null) return;
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() =>
        setViewport({ top: element.scrollTop, height: element.clientHeight }),
      );
    };
    update();
    element.addEventListener("scroll", update, { passive: true });
    const observer =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    observer?.observe(element);
    return () => {
      cancelAnimationFrame(frame);
      element.removeEventListener("scroll", update);
      observer?.disconnect();
    };
  }, []);

  useLayoutEffect(() => {
    const height = measured.current?.getBoundingClientRect().height ?? 0;
    if (height > 0 && Math.abs(height - rowHeight) > 0.5) setRowHeight(height);
  }, [rowHeight, index]);

  // The selection the table last scrolled to. The first one is left where it is, as the
  // table opens at its start.
  const revealed = useRef(target?.issueId);
  useEffect(() => {
    const element = box.current;
    if (target === null || element === null) return;
    if (target.issueId === revealed.current) return;
    revealed.current = target.issueId;
    revealTarget(element, head.current, target, rowHeight);
  }, [target, rowHeight]);

  const total = index.rows.length;
  const first = Math.floor(viewport.top / rowHeight);
  const inView =
    viewport.height > 0 ? Math.ceil(viewport.height / rowHeight) : INITIAL_ROWS;
  const start = Math.max(0, first - OVERSCAN);
  const end = Math.min(total, first + inView + OVERSCAN);
  const lastColumn = columns.at(-1)?.column.id;
  const spacer = (rows: number) =>
    rows > 0 && (
      <tr aria-hidden="true">
        <td
          colSpan={columns.length + 1}
          className="border-0 p-0"
          style={{ height: rows * rowHeight }}
        />
      </tr>
    );

  return (
    <div
      ref={box}
      role="region"
      aria-label="Rows with issues"
      data-tooltip-bounds
      tabIndex={0}
      className="min-h-0 flex-1 overflow-auto rounded-panel border border-line"
    >
      <table className={GRID.table} aria-rowcount={total + 1}>
        <caption className="sr-only">
          Rows of {fileName} that have issues, with suggested changes marked
        </caption>
        <thead ref={head}>
          <tr aria-rowindex={1}>
            <th scope="col" className={GRID.headLine}>
              Line
            </th>
            {columns.map(({ column, type, numeric, open }) => (
              <th
                key={column.id}
                data-column={column.id}
                scope="col"
                className={`${GRID.headCell} ${numeric ? GRID.numeric : ""} has-[[data-visible=true]]:z-4`}
              >
                <span className="inline-flex items-center gap-1.5 text-14 font-semibold text-ink">
                  {column.name}
                  {open > 0 && (
                    <TooltipButton
                      label={columnButtonLabel(open, column.name)}
                      tip={columnTip(open)}
                      align={column.id === lastColumn ? "end" : "center"}
                      onClick={() => onShowColumn(column.id)}
                      className="min-h-6 enter rounded-full bg-line-soft px-2 text-11 leading-6 font-semibold hover:bg-line max-md:after:absolute max-md:after:inset-x-0 max-md:after:-inset-y-2.5"
                    >
                      {open} open
                    </TooltipButton>
                  )}
                </span>
                <span className="mt-0.5 block text-12 font-normal text-muted">
                  {type}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {spacer(start)}
          {index.rows.slice(start, end).map((row, offset) => (
            <TableRow
              key={row.id}
              rowRef={offset === 0 ? measured : undefined}
              position={start + offset + 2}
              row={row}
              columns={columns}
              index={index}
              statuses={statuses}
              approved={approved}
              selectedId={selectedId}
              onSelect={onSelect}
            />
          ))}
          {spacer(total - end)}
        </tbody>
      </table>
    </div>
  );
}

const TableRow = memo(function TableRow({
  rowRef,
  position,
  row,
  columns,
  index,
  statuses,
  approved,
  selectedId,
  onSelect,
}: {
  rowRef: Ref<HTMLTableRowElement> | undefined;
  /** The row's position for assistive technology, counting the header as 1. */
  position: number;
  row: Row;
  columns: readonly TableColumn[];
  index: TableIndex;
  statuses: ReadonlyMap<string, IssueStatus>;
  approved: ApprovedReview;
  selectedId: string | null;
  onSelect: (issueId: string) => void;
}) {
  const removal = index.removals.get(row.id)?.[0];
  const removalTone: MarkTone = removal?.source === "ai" ? "ai" : "rule";
  const removed = approved.deletedRows.has(row.id);
  const pending =
    removal !== undefined && !removed && statuses.get(removal.id) === "open";
  const selected =
    index.byRow.get(row.id)?.some((issue) => issue.id === selectedId) ?? false;
  const background = removed
    ? "bg-removed"
    : pending
      ? TONE_TINT[removalTone]
      : selected
        ? "bg-selected"
        : "bg-white";
  const strike =
    removed || pending ? `${STRIKE} ${STRIKE_TONE[removalTone]}` : "";
  const hover = "group-hover/row:shadow-hover-row";

  return (
    <tr
      ref={rowRef}
      aria-rowindex={position}
      className={`group/row ${background}`}
    >
      <th
        scope="row"
        className={`${GRID.bodyLine} ${hover} h-14 ${background} ${
          pending
            ? `font-semibold ${removalTone === "ai" ? "text-ai" : "text-rule"}`
            : ""
        }`}
      >
        {row.line}
      </th>
      {columns.map(({ column, numeric }) => (
        <td
          key={column.id}
          className={`${GRID.cell} ${hover} h-14 ${numeric ? GRID.numeric : ""}`}
        >
          <Cell
            row={row}
            column={column}
            issues={index.byCell.get(
              cellKey({ rowId: row.id, columnId: column.id }),
            )}
            statuses={statuses}
            approved={approved}
            selectedId={selectedId}
            strike={strike}
            onSelect={onSelect}
          />
        </td>
      ))}
    </tr>
  );
});

function Cell({
  row,
  column,
  issues,
  statuses,
  approved,
  selectedId,
  strike,
  onSelect,
}: {
  row: Row;
  column: Column;
  issues: readonly Issue[] | undefined;
  statuses: ReadonlyMap<string, IssueStatus>;
  approved: ApprovedReview;
  selectedId: string | null;
  strike: string;
  onSelect: (issueId: string) => void;
}) {
  const original = row.values[column.index] ?? "";
  const open = (issues ?? []).filter(
    (issue) => statuses.get(issue.id) === "open",
  );
  const shown =
    open.find((issue) => issue.id === selectedId) ?? open[0] ?? undefined;

  if (shown === undefined) {
    const value = approved.cells.get(
      cellKey({ rowId: row.id, columnId: column.id }),
    );
    if (value === undefined || value.value === original)
      return <span className={strike}>{original}</span>;
    const emphasis =
      value.origin === "accepted"
        ? value.source === "ai"
          ? "shadow-accepted-ai"
          : "shadow-accepted-rule"
        : "underline decoration-ink decoration-dashed decoration-[1.5px] underline-offset-5";
    return <span className={`enter ${emphasis} ${strike}`}>{value.value}</span>;
  }

  const tone: MarkTone = shown.source === "ai" ? "ai" : "rule";
  const change = shown.suggestion?.change;
  const isSelected = shown.id === selectedId;
  const words = markWords({
    line: row.line,
    column: column.name,
    issue: shown,
    others: open.length - 1,
  });

  if (change?.type === "set-cell") {
    return (
      <button
        type="button"
        onClick={() => onSelect(shown.id)}
        className={`enter ${MARK} ${TONE_TINT[tone]} ${isSelected ? `ring-2 ${TONE_RING[tone]}` : ""}`}
      >
        <span className="sr-only">{words.lead}</span>
        <ChangeMarkLines
          after={change.to}
          before={change.from}
          tone={tone}
          size="cell"
        />
        <span className="sr-only">{words.tail}</span>
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={() => onSelect(shown.id)}
      className={`enter ${MARK} bg-flag ${isSelected ? "ring-2 ring-ink" : ""} ${original === "" ? "text-muted italic" : "text-ink"}`}
    >
      <span className="sr-only">{words.lead}</span>
      {original === "" ? "empty" : original}
      <span className="sr-only">{words.tail}</span>
    </button>
  );
}

/**
 * Scrolls the box so the target's row is clear of the sticky header, and its column clear of
 * the sticky Line column. Row positions come from the row height, so this works for rows that
 * are not rendered yet.
 */
function revealTarget(
  box: HTMLElement,
  head: HTMLElement | null,
  target: TableTarget,
  rowHeight: number,
) {
  const gap = 8;
  const headHeight = head?.getBoundingClientRect().height ?? 0;
  const rowTop = headHeight + target.rowIndex * rowHeight;
  let top = box.scrollTop;
  if (rowTop < top + headHeight + gap) top = rowTop - headHeight - gap;
  else if (rowTop + rowHeight > top + box.clientHeight - gap)
    top = rowTop + rowHeight - box.clientHeight + gap;

  let left = box.scrollLeft;
  const column =
    target.columnId === null
      ? null
      : box.querySelector<HTMLElement>(`th[data-column="${target.columnId}"]`);
  const lineWidth =
    box.querySelector("thead th")?.getBoundingClientRect().width ?? 0;
  if (column !== null) {
    const columnLeft = column.offsetLeft;
    const columnRight = columnLeft + column.offsetWidth;
    if (columnLeft < left + lineWidth + gap)
      left = columnLeft - lineWidth - gap;
    else if (columnRight > left + box.clientWidth - gap)
      left = columnRight - box.clientWidth + gap;
  }
  if (top === box.scrollTop && left === box.scrollLeft) return;
  box.scrollTo?.({ top, left, behavior: scrollBehavior() });
}
