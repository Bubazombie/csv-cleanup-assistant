import { changeLogToCsv, toCsv } from "@/core/export/csv";
import { type Dataset } from "@/core/model/dataset";
import { type Issue } from "@/core/model/issue";
import { applyReview } from "@/core/review/apply-review";
import { type ReviewLayer } from "@/core/review/review-layer";

import { withSuffix } from "@/features/galley/format";

export type ExportFiles = {
  readonly clean: { readonly name: string; readonly content: string };
  readonly log: { readonly name: string; readonly content: string };
};

/**
 * The clean file and its change log, built by the core from the approved changes only. Open
 * issues keep their original values.
 */
export function exportReview(
  fileName: string,
  dataset: Dataset,
  issues: readonly Issue[],
  review: ReviewLayer,
): ExportFiles {
  const outcome = applyReview(
    dataset,
    issues,
    review.decisions,
    review.manualEdits,
  );
  return {
    clean: {
      name: withSuffix(fileName, "clean"),
      content: toCsv(outcome.dataset),
    },
    log: {
      name: withSuffix(fileName, "changes"),
      content: changeLogToCsv(outcome.changeLog),
    },
  };
}
