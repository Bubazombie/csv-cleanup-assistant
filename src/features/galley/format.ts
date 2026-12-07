import { type ColumnType } from "@/core/profile/column-profile";

const MEBIBYTE = 1024 * 1024;

/** A count as people write it in English, such as 10,000. */
export function formatCount(count: number): string {
  return count.toLocaleString("en-US");
}

/** "1 issue", "2 issues". */
export function countOf(count: number, singular: string, plural: string) {
  return `${formatCount(count)} ${count === 1 ? singular : plural}`;
}

/** A size in megabytes with at most one decimal, such as 5 MB or 7.4 MB. */
export function formatMegabytes(bytes: number): string {
  return `${(bytes / MEBIBYTE).toFixed(1).replace(/\.0$/, "")} MB`;
}

/** A file size in kilobytes below one megabyte, at least 1 KB. */
export function formatFileSize(bytes: number): string {
  return bytes < MEBIBYTE
    ? `${formatCount(Math.max(1, Math.round(bytes / 1024)))} KB`
    : formatMegabytes(bytes);
}

/** listings.csv becomes listings-clean.csv with the suffix "clean". */
export function withSuffix(fileName: string, suffix: string): string {
  const base = fileName.replace(/\.csv$/i, "");
  return `${base}-${suffix}.csv`;
}

/** Column types in plain words, as a reader would say them. */
export function typeLabel(type: ColumnType): string {
  return type === "postal-code" ? "postal code" : type;
}
