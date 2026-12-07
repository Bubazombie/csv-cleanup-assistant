import { ANALYSIS_CONFIG } from "@/core/config";
import { runRules } from "@/core/detectors/run-rules";
import { findNearDuplicates } from "@/core/near-duplicates/find-near-duplicates";
import { parseCsv } from "@/core/parse/parse-csv";
import { orderByPosition } from "@/core/review/order";
import { err, ok, type Result } from "@/lib/result";

import { type OpenedFile } from "@/features/galley/opened-file";

import { fromParseError, type UploadError } from "./upload-error";

export type PrepareRequest = {
  readonly fileName: string;
  readonly fileBytes: number;
  readonly text: string;
};

export type PrepareFile = (
  request: PrepareRequest,
) => Promise<Result<OpenedFile, UploadError>>;

/**
 * Parses the text, runs every rule and finds the near-duplicate candidates. Slow on large
 * files, so it runs in a worker.
 */
export function prepareFile(
  request: PrepareRequest,
): Result<OpenedFile, UploadError> {
  const parsed = parseCsv(request.text);
  if (!parsed.ok) return err(fromParseError(request.fileName, parsed.error));
  const { dataset, issues: parseIssues } = parsed.value;
  const rules = runRules(dataset, ANALYSIS_CONFIG);
  return ok({
    fileName: request.fileName,
    fileBytes: request.fileBytes,
    dataset,
    profiles: rules.profiles,
    ruleIssues: orderByPosition([...parseIssues, ...rules.issues]),
    nearDuplicates: findNearDuplicates(dataset, ANALYSIS_CONFIG),
  });
}
