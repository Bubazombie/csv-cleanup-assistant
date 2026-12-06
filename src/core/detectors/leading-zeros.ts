import { type Column } from "../model/dataset";
import { type Issue } from "../model/issue";
import {
  cellIssue,
  presentCells,
  quoted,
  type Detector,
  type DetectorInput,
} from "./detector";

const DETECTOR = "lost-leading-zeros";
const DIGITS_ONLY = /^\d+$/;

/**
 * Fixed-length digit codes that lost their leading zeros, as spreadsheets do when they read a
 * code as a number. A column qualifies only when some full-length values start with 0, so
 * codes that never have leading zeros, such as Colorado ZIP codes, are left alone.
 */
export const leadingZeros: Detector = {
  name: DETECTOR,
  detect: (input) =>
    input.dataset.columns.flatMap((column) => columnIssues(input, column)),
};

function columnIssues(input: DetectorInput, column: Column): Issue[] {
  const config = input.config.leadingZeros;
  const cells = presentCells(input, column);
  const digitCells = cells.filter((cell) => DIGITS_ONLY.test(cell.text));
  if (
    digitCells.length === 0 ||
    digitCells.length / cells.length < config.minDigitShare
  )
    return [];

  const usual = usualLength(digitCells.map((cell) => cell.text.length));
  const hasLeadingZeros = digitCells.some(
    (cell) => cell.text.length === usual.length && cell.text.startsWith("0"),
  );
  if (
    usual.count / digitCells.length < config.minDominantLengthShare ||
    !hasLeadingZeros
  )
    return [];

  return digitCells
    .filter((cell) => cell.text.length < usual.length)
    .map((cell) => {
      const missing = usual.length - cell.text.length;
      return cellIssue({
        detector: DETECTOR,
        kind: "format",
        confidence: config.confidence,
        row: cell.row,
        column,
        from: cell.value,
        message: `${quoted(cell.value)} has ${cell.text.length} digits while most values have ${usual.length}, some starting with 0, so leading zeros were probably lost.`,
        fix: {
          to: cell.text.padStart(usual.length, "0"),
          rationale: `Adds back ${missing} leading ${missing === 1 ? "zero" : "zeros"} to match the column's ${usual.length}-digit values.`,
        },
      });
    });
}

/** The most common length; the first seen wins a tie. */
function usualLength(lengths: readonly number[]): {
  length: number;
  count: number;
} {
  const counts = new Map<number, number>();
  for (const length of lengths)
    counts.set(length, (counts.get(length) ?? 0) + 1);
  let usual = { length: 0, count: 0 };
  for (const [length, count] of counts)
    if (count > usual.count) usual = { length, count };
  return usual;
}
