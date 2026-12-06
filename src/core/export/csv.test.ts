import { describe, expect, it } from "vitest";

import { type ChangeLog } from "../model/review";
import { parseCsv } from "../parse/parse-csv";
import { buildDataset } from "../testing/build-dataset";
import { changeLogToCsv, serializeCsv, serializeRecord, toCsv } from "./csv";

function parsedDataset(text: string) {
  const result = parseCsv(text);
  if (!result.ok)
    throw new Error(`Expected a parse success, got ${result.error.kind}`);
  return result.value.dataset;
}

describe("serializeRecord", () => {
  it("quotes only fields with quotes, commas or line breaks, doubling inner quotes", () => {
    expect(
      serializeRecord([
        "plain",
        "a,b",
        'say "hi"',
        "two\nlines",
        "cr\rhere",
        " spaced ",
      ]),
    ).toBe('plain,"a,b","say ""hi""","two\nlines","cr\rhere", spaced ');
  });

  it("quotes a lone blank field so it is not read back as a blank line", () => {
    expect(serializeRecord([""])).toBe('""');
    expect(serializeRecord(["  "])).toBe('"  "');
    expect(serializeRecord(["", ""])).toBe(",");
  });
});

describe("serializeCsv", () => {
  it("ends every record with CRLF", () => {
    expect(
      serializeCsv([
        ["a", "b"],
        ["1", "2"],
      ]),
    ).toBe("a,b\r\n1,2\r\n");
  });
});

describe("toCsv", () => {
  it("writes the header and rows in column order", () => {
    const dataset = buildDataset(["city", "price"], [["Denver", "$450,000"]]);

    expect(toCsv(dataset)).toBe('city,price\r\nDenver,"$450,000"\r\n');
  });

  it("round-trips: parse, export and parse again give the same data", () => {
    const original = [
      "id;name;note;price",
      '1;"Doe, Jane";"She said ""hi""";$450,000',
      '2;Zürich 東京;"line one',
      'line two";  spaced  ',
      "3;;🏠;",
      "",
      "4;007;x".concat(";", "y".repeat(10_000)),
    ].join("\n");

    const first = parsedDataset(original);
    const second = parsedDataset(toCsv(first));

    expect(second.columns.map((column) => column.name)).toEqual(
      first.columns.map((column) => column.name),
    );
    expect(second.rows.map((row) => row.values)).toEqual(
      first.rows.map((row) => row.values),
    );
  });

  it("round-trips a one-column dataset with blank values", () => {
    const dataset = buildDataset(["note"], [[""], ["  "], ["x"]]);

    expect(parsedDataset(toCsv(dataset)).rows.map((row) => row.values)).toEqual(
      [[""], ["  "], ["x"]],
    );
  });
});

describe("changeLogToCsv", () => {
  it("writes the original row, column, values, issue kind, source and rationale", () => {
    const changeLog: ChangeLog = [
      {
        type: "delete-row",
        rowId: "r40",
        line: 42,
        columnId: null,
        columnName: null,
        before: "CO-1002,88 Oak Ave",
        after: "",
        issueKind: "duplicate",
        source: "rule",
        rationale: "Keeps the first copy, row 4, and deletes this one.",
      },
      {
        type: "set-cell",
        rowId: "r3",
        line: 5,
        columnId: "c3",
        columnName: "list_price",
        before: "$450,000",
        after: "450000",
        issueKind: null,
        source: "manual",
        rationale: "Edited by hand during review.",
      },
    ];

    expect(changeLogToCsv(changeLog)).toBe(
      [
        "row,column,before,after,issue_kind,source,rationale",
        '42,,"CO-1002,88 Oak Ave",,duplicate,rule,"Keeps the first copy, row 4, and deletes this one."',
        '5,list_price,"$450,000",450000,,manual,Edited by hand during review.',
        "",
      ].join("\r\n"),
    );
  });

  it("writes only the header for an empty change log", () => {
    expect(changeLogToCsv([])).toBe(
      "row,column,before,after,issue_kind,source,rationale\r\n",
    );
  });
});
