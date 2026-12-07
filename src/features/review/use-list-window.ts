import { useCallback, useState } from "react";

import { type Issue } from "@/core/model/issue";

/** How many issues the list renders at a time; a file at the limits can have tens of thousands. */
export const LIST_PAGE = 50;
/** Issues kept above the selection when the window moves to it. */
const LEAD = 20;

export type ListWindow = {
  readonly start: number;
  readonly end: number;
  readonly showEarlier: () => void;
  readonly showMore: () => void;
};

/**
 * The part of the issue list that is rendered. It always contains the selected issue: when the
 * selection moves outside it, the window moves to the selection.
 */
export function useListWindow(
  shown: readonly Issue[],
  selectedId: string | null,
): ListWindow {
  const [range, setRange] = useState({ start: 0, end: LIST_PAGE, shown });
  const selectedIndex =
    selectedId === null
      ? -1
      : shown.findIndex((issue) => issue.id === selectedId);

  let current =
    range.shown === shown ? range : { start: 0, end: LIST_PAGE, shown };
  if (
    selectedIndex !== -1 &&
    (selectedIndex < current.start || selectedIndex >= current.end)
  ) {
    const start = Math.max(0, selectedIndex - LEAD);
    current = { start, end: start + LIST_PAGE, shown };
  }
  if (current !== range) setRange(current);

  const showEarlier = useCallback(
    () =>
      setRange((previous) => ({
        ...previous,
        start: Math.max(0, previous.start - LIST_PAGE),
      })),
    [],
  );
  const showMore = useCallback(
    () =>
      setRange((previous) => ({ ...previous, end: previous.end + LIST_PAGE })),
    [],
  );
  return {
    start: current.start,
    end: Math.min(current.end, shown.length),
    showEarlier,
    showMore,
  };
}
