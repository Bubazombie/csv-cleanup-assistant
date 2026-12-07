import { describe, expect, it } from "vitest";

import { LIMITS } from "@/core/limits";

import {
  fromParseError,
  limitsSummary,
  uploadErrorMessage,
  type UploadError,
} from "./upload-error";

describe("uploadErrorMessage", () => {
  it.each<[UploadError, string]>([
    [
      { kind: "not-csv", fileName: "a.xlsx" },
      "a.xlsx is not a CSV file. Save it as CSV from your spreadsheet app, then try again.",
    ],
    [
      {
        kind: "too-large",
        fileName: "a.csv",
        bytes: 7.4 * 1024 * 1024,
        limit: LIMITS.maxFileBytes,
      },
      "a.csv is 7.4 MB. Galley opens files up to 5 MB.",
    ],
    [
      {
        kind: "too-many-rows",
        fileName: "a.csv",
        rows: 12_000,
        limit: LIMITS.maxDataRows,
      },
      "a.csv has 12,000 rows. Galley opens up to 10,000.",
    ],
    [
      {
        kind: "too-many-columns",
        fileName: "a.csv",
        columns: 51,
        limit: LIMITS.maxColumns,
      },
      "a.csv has 51 columns. Galley opens up to 50.",
    ],
    [
      { kind: "no-data-rows", fileName: "a.csv" },
      "a.csv has no data rows. Check that it has a header line and at least one row.",
    ],
    [
      { kind: "unreadable", fileName: "a.csv" },
      "a.csv could not be read. Try saving it again as CSV.",
    ],
  ])("explains %o", (error, message) => {
    expect(uploadErrorMessage(error)).toBe(message);
  });

  it("states the limits from the limits module", () => {
    expect(limitsSummary()).toBe(
      "CSV, up to 5 MB, 10,000 rows and 50 columns.",
    );
    expect(
      limitsSummary({
        maxFileBytes: 1024 * 1024,
        maxDataRows: 20,
        maxColumns: 3,
      }),
    ).toBe("CSV, up to 1 MB, 20 rows and 3 columns.");
  });
});

describe("fromParseError", () => {
  it("maps every parse error to an upload error", () => {
    expect(fromParseError("a.csv", { kind: "empty-file" }).kind).toBe(
      "no-data-rows",
    );
    expect(fromParseError("a.csv", { kind: "no-data-rows" }).kind).toBe(
      "no-data-rows",
    );
    expect(
      fromParseError("a.csv", {
        kind: "unparseable",
        line: 3,
        reason: "unclosed-quote",
      }).kind,
    ).toBe("unreadable");
    expect(
      fromParseError("a.csv", { kind: "file-too-large", limit: 5, actual: 6 }),
    ).toEqual({ kind: "too-large", fileName: "a.csv", bytes: 6, limit: 5 });
    expect(
      fromParseError("a.csv", { kind: "too-many-rows", limit: 5, actual: 6 }),
    ).toEqual({ kind: "too-many-rows", fileName: "a.csv", rows: 6, limit: 5 });
    expect(
      fromParseError("a.csv", {
        kind: "too-many-columns",
        limit: 5,
        actual: 6,
      }),
    ).toEqual({
      kind: "too-many-columns",
      fileName: "a.csv",
      columns: 6,
      limit: 5,
    });
  });
});
