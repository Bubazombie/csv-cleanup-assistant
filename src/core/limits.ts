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
