import { ANALYSIS_CONFIG, type AnalysisConfig } from "../config";
import { type Detector } from "../detectors/detector";
import { type Issue } from "../model/issue";
import { profileColumns } from "../profile/profile-columns";
import { buildDataset } from "./build-dataset";

/** Runs one detector on a small table, profiling it first as the pipeline does. */
export function detect(
  detector: Detector,
  headers: readonly string[],
  rows: readonly (readonly string[])[],
  config: AnalysisConfig = ANALYSIS_CONFIG,
): Issue[] {
  const dataset = buildDataset(headers, rows);
  return detector.detect({
    dataset,
    profiles: profileColumns(dataset, config),
    config,
  });
}

/** Runs a detector on one column given as a list of values. */
export function detectInColumn(
  detector: Detector,
  header: string,
  values: readonly string[],
  config: AnalysisConfig = ANALYSIS_CONFIG,
): Issue[] {
  return detect(
    detector,
    [header],
    values.map((value) => [value]),
    config,
  );
}

/** The suggested value of each issue, or null when the issue is flag-only. */
export function fixes(issues: readonly Issue[]): (string | null)[] {
  return issues.map((issue) =>
    issue.suggestion?.change.type === "set-cell"
      ? issue.suggestion.change.to
      : null,
  );
}
