import { describe, expect, it } from "vitest";

import {
  LIMITS,
  checkColumnCount,
  checkFileSize,
  checkRowCount,
} from "./limits";

describe("limits", () => {
  it("allows 5 MiB, 10,000 data rows and 50 columns", () => {
    expect(LIMITS).toEqual({
      maxFileBytes: 5_242_880,
      maxDataRows: 10_000,
      maxColumns: 50,
    });
  });

  it("accepts a file of exactly the size limit and rejects one byte more", () => {
    expect(checkFileSize(5_242_880)).toEqual({ ok: true, value: 5_242_880 });
    expect(checkFileSize(5_242_881)).toEqual({
      ok: false,
      error: { kind: "file-too-large", limit: 5_242_880, actual: 5_242_881 },
    });
  });

  it("accepts the row limit and rejects one row more", () => {
    expect(checkRowCount(10_000).ok).toBe(true);
    expect(checkRowCount(10_001)).toEqual({
      ok: false,
      error: { kind: "too-many-rows", limit: 10_000, actual: 10_001 },
    });
  });

  it("accepts the column limit and rejects one column more", () => {
    expect(checkColumnCount(50).ok).toBe(true);
    expect(checkColumnCount(51)).toEqual({
      ok: false,
      error: { kind: "too-many-columns", limit: 50, actual: 51 },
    });
  });

  it("uses injected limits", () => {
    const limits = { maxFileBytes: 10, maxDataRows: 1, maxColumns: 1 };
    expect(checkFileSize(11, limits).ok).toBe(false);
    expect(checkRowCount(2, limits).ok).toBe(false);
    expect(checkColumnCount(2, limits).ok).toBe(false);
  });
});
