import { ANALYSIS_CONFIG } from "../config";
import { type ConversionContext } from "../analysis/shared";
import { profileColumns } from "../profile/profile-columns";
import { buildDataset } from "./build-dataset";

/** A dataset with its profiles, as the analysis converters receive it. */
export function analysisContext(
  headers: readonly string[],
  rows: readonly (readonly string[])[],
): ConversionContext {
  const dataset = buildDataset(headers, rows);
  return {
    dataset,
    profiles: profileColumns(dataset, ANALYSIS_CONFIG),
    config: ANALYSIS_CONFIG,
  };
}
