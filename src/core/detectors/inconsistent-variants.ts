import {
  cellValue,
  type Column,
  type Dataset,
  type Row,
} from "../model/dataset";
import { type Issue } from "../model/issue";
import { missingKind } from "../values/missing";
import { fingerprint, normalizeWhitespace } from "../values/text";
import {
  cellIssue,
  profiledColumns,
  quoted,
  type Detector,
  type DetectorInput,
} from "./detector";

const DETECTOR = "inconsistent-variant";

type Cell = { row: Row; value: string; variant: string; key: string };
type Canonical = { variant: string; count: number; total: number };

/**
 * Values in a categorical column that differ only by letter case, spacing or punctuation.
 * Variants that differ in meaning, such as ACT and Active, are left to the model.
 */
export const inconsistentVariants: Detector = {
  name: DETECTOR,
  detect: (input) =>
    profiledColumns(input)
      .filter(({ profile }) => profile.inferredType === "categorical")
      .flatMap(({ column }) => columnIssues(input, column)),
};

function columnIssues(input: DetectorInput, column: Column): Issue[] {
  const cells = categoricalCells(
    input.dataset,
    column,
    input.config.missing.placeholderTokens,
  );
  const canonicalByKey = canonicalVariants(cells);
  return cells.flatMap((cell) => {
    const canonical = canonicalByKey.get(cell.key);
    if (canonical === undefined || canonical.variant === cell.variant)
      return [];
    return [
      cellIssue({
        detector: DETECTOR,
        kind: "inconsistent",
        confidence: input.config.inconsistentVariants.confidence,
        row: cell.row,
        column,
        from: cell.value,
        message: `${quoted(cell.value)} differs from ${quoted(canonical.variant)} only by letter case, spacing or punctuation.`,
        fix: {
          to: canonical.variant,
          rationale: `${quoted(canonical.variant)} is the most common spelling of this value in the column (${canonical.count} of ${canonical.total} rows).`,
        },
      }),
    ];
  });
}

/** Whitespace is normalized first so that it is reported once, by the whitespace rule. */
function categoricalCells(
  dataset: Dataset,
  column: Column,
  placeholderTokens: readonly string[],
): Cell[] {
  return dataset.rows.flatMap((row) => {
    const value = cellValue(row, column.index);
    if (missingKind(value, placeholderTokens) !== null) return [];
    const variant = normalizeWhitespace(value);
    const key = fingerprint(variant);
    return key === "" ? [] : [{ row, value, variant, key }];
  });
}

/** The most frequent variant of each key that has several; the first seen wins a tie. */
function canonicalVariants(cells: readonly Cell[]): Map<string, Canonical> {
  const counts = new Map<string, Map<string, number>>();
  for (const cell of cells) {
    const variants = counts.get(cell.key) ?? new Map<string, number>();
    variants.set(cell.variant, (variants.get(cell.variant) ?? 0) + 1);
    counts.set(cell.key, variants);
  }

  const canonical = new Map<string, Canonical>();
  for (const [key, variants] of counts) {
    if (variants.size < 2) continue;
    let best: Canonical = { variant: "", count: 0, total: 0 };
    let total = 0;
    for (const [variant, count] of variants) {
      total += count;
      if (count > best.count) best = { variant, count, total: 0 };
    }
    canonical.set(key, { ...best, total });
  }
  return canonical;
}
