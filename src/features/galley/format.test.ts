import { describe, expect, it } from "vitest";

import {
  countOf,
  formatCount,
  formatFileSize,
  formatMegabytes,
  typeLabel,
  withSuffix,
} from "./format";

describe("format", () => {
  it("writes counts with thousands separators and the right noun", () => {
    expect(formatCount(10_000)).toBe("10,000");
    expect(countOf(1, "row", "rows")).toBe("1 row");
    expect(countOf(1200, "row", "rows")).toBe("1,200 rows");
  });

  it("writes sizes in megabytes with at most one decimal, small files in kilobytes", () => {
    expect(formatMegabytes(5 * 1024 * 1024)).toBe("5 MB");
    expect(formatMegabytes(7.44 * 1024 * 1024)).toBe("7.4 MB");
    expect(formatFileSize(100)).toBe("1 KB");
    expect(formatFileSize(12_300)).toBe("12 KB");
    expect(formatFileSize(2 * 1024 * 1024)).toBe("2 MB");
  });

  it("writes column types in plain words", () => {
    expect(typeLabel("postal-code")).toBe("postal code");
    expect(typeLabel("integer")).toBe("integer");
  });

  it("names export files after the original", () => {
    expect(withSuffix("listings.csv", "clean")).toBe("listings-clean.csv");
    expect(withSuffix("Data.CSV", "changes")).toBe("Data-changes.csv");
    expect(withSuffix("notes", "clean")).toBe("notes-clean.csv");
  });
});
