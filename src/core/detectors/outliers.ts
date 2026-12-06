import { type AnalysisConfig } from "../config";
import { type Column } from "../model/dataset";
import { type Issue } from "../model/issue";
import { NUMERIC_COLUMN_TYPES } from "../profile/column-profile";
import { quantile } from "../profile/statistics";
import { parseNumber } from "../values/numbers";
import {
  cellIssue,
  presentCells,
  profiledColumns,
  quoted,
  type Detector,
  type DetectorInput,
} from "./detector";

const DETECTOR = "outlier";

type ColumnStatistics = { q1: number; q3: number; positiveShare: number };

/**
 * Numbers far from the rest of their column. These are only flagged: an outlier can be a
 * typo or a real mansion, and only a person can tell which.
 */
export const outliers: Detector = {
  name: DETECTOR,
  detect: (input) =>
    profiledColumns(input)
      .filter(
        ({ profile }) =>
          NUMERIC_COLUMN_TYPES.includes(profile.inferredType) &&
          profile.matchShare >= input.config.dominantType.minShare,
      )
      .flatMap(({ column }) => columnOutliers(input, column)),
};

function columnOutliers(input: DetectorInput, column: Column): Issue[] {
  const numbers = presentCells(input, column).flatMap((cell) => {
    const number = parseNumber(cell.text);
    return number === null ? [] : [{ cell, value: number.value }];
  });
  if (numbers.length < input.config.outliers.minSampleSize) return [];

  const sorted = numbers.map(({ value }) => value).sort((a, b) => a - b);
  const statistics = {
    q1: quantile(sorted, 0.25),
    q3: quantile(sorted, 0.75),
    positiveShare: sorted.filter((value) => value > 0).length / sorted.length,
  };
  return numbers.flatMap(({ cell, value }) => {
    const reason = outlierReason(value, statistics, input.config.outliers);
    if (reason === null) return [];
    return [
      cellIssue({
        detector: DETECTOR,
        kind: "suspicious",
        confidence: input.config.outliers.confidence,
        row: cell.row,
        column,
        from: cell.value,
        message: `${quoted(cell.value)} ${reason}`,
      }),
    ];
  });
}

function outlierReason(
  value: number,
  { q1, q3, positiveShare }: ColumnStatistics,
  config: AnalysisConfig["outliers"],
): string | null {
  const spread = q3 - q1;
  const middleHalf = `the middle half of this column lies between ${plain(q1)} and ${plain(q3)}`;
  if (value <= 0 && positiveShare >= config.minPositiveShare) {
    return "is zero or negative, while almost every other value in this column is positive.";
  }
  if (
    spread > 0 &&
    (value < q1 - config.iqrMultiplier * spread ||
      value > q3 + config.iqrMultiplier * spread)
  ) {
    return `is far outside the typical range: ${middleHalf}.`;
  }
  if (value > 0 && q1 > 0 && value * config.magnitudeRatio < q1) {
    return `is more than ${config.magnitudeRatio} times smaller than most values: ${middleHalf}.`;
  }
  if (value > 0 && q3 > 0 && value > q3 * config.magnitudeRatio) {
    return `is more than ${config.magnitudeRatio} times larger than most values: ${middleHalf}.`;
  }
  return null;
}

function plain(value: number): string {
  return String(Math.round(value * 100) / 100);
}
