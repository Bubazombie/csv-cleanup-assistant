/** Class names of the data tables that show rows of a file: preview, example and review. */
export const GRID = {
  table:
    "w-full border-separate border-spacing-0 font-mono text-13 tabular-nums",
  headCell:
    "sticky top-0 z-2 border-b border-line-strong bg-header px-4 py-3 text-left align-bottom font-sans whitespace-nowrap",
  /** The Line column in the header row, above both sticky edges. */
  headLine:
    "sticky top-0 left-0 z-3 border-r border-b border-line-soft border-b-line-strong bg-header px-3.5 py-3 text-right font-sans text-12 font-normal whitespace-nowrap text-muted",
  bodyLine:
    "sticky left-0 z-1 border-r border-b border-line-soft px-3.5 text-right font-sans text-12 font-normal text-muted [tr:last-child_&]:border-b-0",
  cell: "border-b border-line-soft px-4 align-middle whitespace-nowrap [tr:last-child_&]:border-b-0",
  numeric: "text-right",
} as const;
