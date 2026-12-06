import { ANALYSIS_CONFIG, type AnalysisConfig } from "../config";
import { type Dataset } from "../model/dataset";
import { cellKey, columnIndexOf, rowIndexOf } from "../model/ids";
import { type Issue } from "../model/issue";
import { type ColumnProfile } from "../profile/column-profile";
import { profileColumns } from "../profile/profile-columns";
import { type Detector } from "./detector";
import { emails } from "./emails";
import { exactDuplicates } from "./exact-duplicates";
import { formulaInjection } from "./formula-injection";
import { inconsistentVariants } from "./inconsistent-variants";
import { leadingZeros } from "./leading-zeros";
import { missingValues } from "./missing-values";
import { outliers } from "./outliers";
import { phones } from "./phones";
import { typeMismatch } from "./type-mismatch";
import { whitespace } from "./whitespace";

/** Every rule detector, in the order their issues are listed within a cell. */
export const RULE_DETECTORS: readonly Detector[] = [
  exactDuplicates,
  missingValues,
  leadingZeros,
  emails,
  phones,
  typeMismatch,
  inconsistentVariants,
  outliers,
  formulaInjection,
  whitespace,
];

export type RuleAnalysis = {
  profiles: ColumnProfile[];
  issues: Issue[];
};

/** Profiles the dataset once and runs every rule detector on it. */
export function runRules(
  dataset: Dataset,
  config: AnalysisConfig = ANALYSIS_CONFIG,
): RuleAnalysis {
  const profiles = profileColumns(dataset, config);
  const input = { dataset, profiles, config };
  const issues = RULE_DETECTORS.flatMap((detector) => detector.detect(input));
  return { profiles, issues: sortIssues(withoutSubsumedWhitespace(issues)) };
}

/**
 * Every rule suggests a whitespace-clean value, so a whitespace fix on a cell that another
 * rule already fixes would only compete with that fix.
 */
function withoutSubsumedWhitespace(issues: readonly Issue[]): Issue[] {
  const fixedCells = new Set(
    issues.flatMap((issue) =>
      issue.detector !== whitespace.name &&
      issue.suggestion?.change.type === "set-cell"
        ? [cellKey(issue.suggestion.change.cell)]
        : [],
    ),
  );
  return issues.filter(
    (issue) =>
      issue.detector !== whitespace.name ||
      !issue.cells.some((cell) => fixedCells.has(cellKey(cell))),
  );
}

/** Orders issues by row, then column (row-level issues first), then detector. */
function sortIssues(issues: readonly Issue[]): Issue[] {
  const detectorOrder = RULE_DETECTORS.map((detector) => detector.name);
  const rank = (issue: Issue): [number, number, number] => {
    const [rowId] = issue.rowIds;
    const [cell] = issue.cells;
    return [
      rowId === undefined ? 0 : rowIndexOf(rowId),
      cell === undefined ? -1 : columnIndexOf(cell.columnId),
      detectorOrder.indexOf(issue.detector),
    ];
  };
  return [...issues].sort((a, b) => {
    const [first, second] = [rank(a), rank(b)];
    return first[0] - second[0] || first[1] - second[1] || first[2] - second[2];
  });
}
