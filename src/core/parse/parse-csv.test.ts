import { describe, expect, it } from "vitest";

import { LIMITS } from "../limits";
import { parseCsv, type ParsedCsv } from "./parse-csv";

function parsed(text: string): ParsedCsv {
  const result = parseCsv(text);
  if (!result.ok) {
    throw new Error(`Expected a parse success, got ${result.error.kind}`);
  }
  return result.value;
}

function values(text: string): string[][] {
  return parsed(text).dataset.rows.map((row) => row.values);
}

describe("parseCsv", () => {
  describe("values", () => {
    it("keeps every value exactly as written, without trimming or coercion", () => {
      const result = parsed(
        'id,price,flag\n007," $450,000 ",TRUE\n1e3,  ,"  "',
      );

      expect(result.dataset.rows.map((row) => row.values)).toEqual([
        ["007", " $450,000 ", "TRUE"],
        ["1e3", "  ", "  "],
      ]);
      expect(result.issues).toEqual([]);
    });

    it("reads quoted delimiters, escaped quotes and line breaks inside values", () => {
      expect(
        values('name,note\n"Doe, Jane","She said ""hi""\nand left"'),
      ).toEqual([["Doe, Jane", 'She said "hi"\nand left']]);
    });

    it("keeps unicode values", () => {
      expect(values("city,note\nZürich,東京 ✓\nMálaga,🏠")).toEqual([
        ["Zürich", "東京 ✓"],
        ["Málaga", "🏠"],
      ]);
    });

    it("keeps very long values", () => {
      const long = "x".repeat(200_000);
      expect(values(`a,b\n${long},1`)).toEqual([[long, "1"]]);
    });

    it("parses a single data row", () => {
      expect(values("a,b\n1,2")).toEqual([["1", "2"]]);
    });
  });

  describe("structure", () => {
    it("assigns IDs from positions and records the line each row starts on", () => {
      const { dataset } = parsed('a,b\n1,"multi\nline"\n\n   \n2,x\n3,y\n');

      expect(dataset.columns.map((column) => column.id)).toEqual(["c0", "c1"]);
      expect(
        dataset.rows.map((row) => ({
          id: row.id,
          index: row.index,
          line: row.line,
        })),
      ).toEqual([
        { id: "r0", index: 0, line: 2 },
        { id: "r1", index: 1, line: 6 },
        { id: "r2", index: 2, line: 7 },
      ]);
    });

    it("handles CRLF, LF and CR line endings", () => {
      for (const newline of ["\r\n", "\n", "\r"]) {
        expect(values(["a,b", "1,2", "3,4"].join(newline))).toEqual([
          ["1", "2"],
          ["3", "4"],
        ]);
      }
    });

    it("removes a UTF-8 byte order mark", () => {
      const result = parsed("﻿city;zip\nDenver;80202");

      expect(result.dataset.columns.map((column) => column.name)).toEqual([
        "city",
        "zip",
      ]);
      expect(result.delimiter).toBe(";");
    });

    it.each([
      [",", "a,b\n1,2\n3,4"],
      [";", "a;b\n1;2\n3;4"],
      ["\t", "a\tb\n1\t2\n3\t4"],
      ["|", "a|b\n1|2\n3|4"],
    ])("detects the %j delimiter", (delimiter, text) => {
      const result = parsed(text);

      expect(result.delimiter).toBe(delimiter);
      expect(result.dataset.rows[0]?.values).toEqual(["1", "2"]);
    });

    it("detects the delimiter even when blank lines and quoted commas are present", () => {
      const result = parsed('name;price\n\n"Doe, J";1,5\nX;2,5\n');

      expect(result.delimiter).toBe(";");
      expect(result.dataset.rows.map((row) => row.values)).toEqual([
        ["Doe, J", "1,5"],
        ["X", "2,5"],
      ]);
    });

    it("reads a one-column file", () => {
      expect(values("city\nDenver\nBoulder")).toEqual([
        ["Denver"],
        ["Boulder"],
      ]);
    });

    it("keeps a quoted empty value as a row instead of a blank line", () => {
      expect(values('city\n""\nDenver')).toEqual([[""], ["Denver"]]);
    });

    it("produces the same result every time", () => {
      const text = "a,,a\n1,2,3,4\n5";
      expect(parseCsv(text)).toEqual(parseCsv(text));
    });
  });

  describe("headers", () => {
    it("names empty and duplicate headers uniquely and warns about each", () => {
      const result = parsed("price,, price,price,price (2), \n1,2,3,4,5,6");

      expect(
        result.dataset.columns.map((column) => [column.header, column.name]),
      ).toEqual([
        ["price", "price"],
        ["", "Column 2"],
        [" price", " price"],
        ["price", "price (3)"],
        ["price (2)", "price (2)"],
        [" ", "Column 6"],
      ]);
      expect(result.warnings).toEqual([
        {
          kind: "renamed-header",
          columnId: "c1",
          header: "",
          name: "Column 2",
          reason: "empty",
        },
        {
          kind: "renamed-header",
          columnId: "c3",
          header: "price",
          name: "price (3)",
          reason: "duplicate",
        },
        {
          kind: "renamed-header",
          columnId: "c5",
          header: " ",
          name: "Column 6",
          reason: "empty",
        },
      ]);
    });

    it("does not reuse a written header for a generated name", () => {
      const result = parsed("Column 2,\n1,2");

      expect(result.dataset.columns.map((column) => column.name)).toEqual([
        "Column 2",
        "Column 2 (2)",
      ]);
    });
  });

  describe("rows with a different field count", () => {
    it("fills a short row with empty cells and reports a format issue", () => {
      const result = parsed("a,b,c\n1\n2,3,4");

      expect(result.dataset.rows[0]?.values).toEqual(["1", "", ""]);
      expect(result.issues).toEqual([
        {
          id: "short-row:r0",
          kind: "format",
          detector: "short-row",
          source: "rule",
          confidence: 1,
          message:
            "Row 2 has 1 of 3 fields. The missing fields at the end were left empty.",
          rowIds: ["r0"],
          cells: [
            { rowId: "r0", columnId: "c1" },
            { rowId: "r0", columnId: "c2" },
          ],
          suggestion: null,
        },
      ]);
    });

    it("reports the non-empty extra fields of a long row", () => {
      const result = parsed("a,b\n1,2,x,,y\n3,4");

      expect(result.dataset.rows[0]?.values).toEqual(["1", "2"]);
      expect(result.issues).toHaveLength(1);
      expect(result.issues[0]).toMatchObject({
        id: "extra-fields:r0",
        kind: "format",
        rowIds: ["r0"],
        cells: [],
        suggestion: null,
        message:
          'Row 2 has values after the last column: "x", "y". They belong to no column and are not exported.',
      });
    });

    it("ignores empty extra fields such as a trailing delimiter", () => {
      expect(parsed("a,b\n1,2,\n3,4,,").issues).toEqual([]);
    });
  });

  describe("errors", () => {
    it.each([
      ["an empty file", ""],
      ["only blank lines", "\n  \n\r\n"],
      ["only a byte order mark", "﻿"],
    ])("rejects %s as empty", (_, text) => {
      expect(parseCsv(text)).toEqual({
        ok: false,
        error: { kind: "empty-file" },
      });
    });

    it("rejects a header without data rows", () => {
      expect(parseCsv("a,b\n\n")).toEqual({
        ok: false,
        error: { kind: "no-data-rows" },
      });
    });

    it("rejects an unclosed quote with its line", () => {
      expect(parseCsv('a,b\n1,2\n3,"open\n4,5')).toEqual({
        ok: false,
        error: { kind: "unparseable", line: 3, reason: "unclosed-quote" },
      });
    });

    it("rejects a malformed quote", () => {
      expect(parseCsv('a,b\n1,"x"y\n3,4')).toEqual({
        ok: false,
        error: { kind: "unparseable", line: 2, reason: "malformed-quote" },
      });
    });

    it("rejects binary content", () => {
      expect(parseCsv("a,b\n1,2\n\u0000\u0001")).toEqual({
        ok: false,
        error: { kind: "unparseable", line: 3, reason: "binary-content" },
      });
    });
  });

  describe("limits", () => {
    const limits = { maxFileBytes: 40, maxDataRows: 2, maxColumns: 3 };

    it("accepts input exactly at every limit", () => {
      expect(parseCsv("a,b,c\n1,2,3\n4,5,6", limits).ok).toBe(true);
    });

    it("rejects a file over the size limit, counting UTF-8 bytes", () => {
      expect(parseCsv(`a\n${"é".repeat(20)}`, limits)).toEqual({
        ok: false,
        error: { kind: "file-too-large", limit: 40, actual: 42 },
      });
    });

    it("rejects too many columns", () => {
      expect(parseCsv("a,b,c,d\n1,2,3,4", limits)).toEqual({
        ok: false,
        error: { kind: "too-many-columns", limit: 3, actual: 4 },
      });
    });

    it("rejects too many data rows", () => {
      expect(parseCsv("a\n1\n2\n3", limits)).toEqual({
        ok: false,
        error: { kind: "too-many-rows", limit: 2, actual: 3 },
      });
    });

    it("uses the shared limits by default", () => {
      const header = Array.from(
        { length: LIMITS.maxColumns + 1 },
        (_, i) => `h${i}`,
      );
      expect(
        parseCsv(`${header.join(",")}\n${header.join(",")}`),
      ).toMatchObject({
        ok: false,
        error: { kind: "too-many-columns" },
      });
    });
  });
});
