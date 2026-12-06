import { err, ok, type Result } from "@/lib/result";

export type Limits = {
  readonly maxFileBytes: number;
  readonly maxDataRows: number;
  readonly maxColumns: number;
};

/** The single source of upload limits, enforced by both the client and the server. */
export const LIMITS: Limits = {
  maxFileBytes: 5 * 1024 * 1024,
  maxDataRows: 10_000,
  maxColumns: 50,
};

export type LimitError =
  | { kind: "file-too-large"; limit: number; actual: number }
  | { kind: "too-many-rows"; limit: number; actual: number }
  | { kind: "too-many-columns"; limit: number; actual: number };

export function checkFileSize(
  bytes: number,
  limits: Limits = LIMITS,
): Result<number, LimitError> {
  return bytes > limits.maxFileBytes
    ? err({ kind: "file-too-large", limit: limits.maxFileBytes, actual: bytes })
    : ok(bytes);
}

export function checkColumnCount(
  columns: number,
  limits: Limits = LIMITS,
): Result<number, LimitError> {
  return columns > limits.maxColumns
    ? err({
        kind: "too-many-columns",
        limit: limits.maxColumns,
        actual: columns,
      })
    : ok(columns);
}

export function checkRowCount(
  rows: number,
  limits: Limits = LIMITS,
): Result<number, LimitError> {
  return rows > limits.maxDataRows
    ? err({ kind: "too-many-rows", limit: limits.maxDataRows, actual: rows })
    : ok(rows);
}

/**
 * Caps on what one model analysis request carries, enforced by the input builders in the
 * browser and by the route handlers. They keep each request small, quick and cheap.
 */
export type AnalysisRequestLimits = {
  readonly maxRequestBytes: number;
  readonly maxColumns: number;
  /** Distinct values sent per categorical column, most frequent first. */
  readonly maxDistinctValues: number;
  /** Longer values are left out of value lists and shortened in candidate pairs. */
  readonly maxValueLength: number;
  readonly maxTopValues: number;
  readonly maxPairs: number;
  /** Findings accepted in one model response. */
  readonly maxFindings: number;
};

export const ANALYSIS_REQUEST_LIMITS: AnalysisRequestLimits = {
  maxRequestBytes: 512 * 1024,
  maxColumns: LIMITS.maxColumns,
  maxDistinctValues: 40,
  maxValueLength: 100,
  maxTopValues: 5,
  maxPairs: 30,
  maxFindings: 200,
};
