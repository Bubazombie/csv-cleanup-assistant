import { describe, expect, it } from "vitest";

import { detectInColumn, fixes } from "../testing/detect";
import { formulaInjection } from "./formula-injection";
import { runRules } from "./run-rules";
import { buildDataset } from "../testing/build-dataset";

describe("formulaInjection", () => {
  it("prefixes an apostrophe to values that start a formula", () => {
    const issues = detectInColumn(formulaInjection, "note", [
      '=HYPERLINK("https://example.com","Open")',
      "+SUM(A1:A3)",
      "-2+3",
      "@SUM(A1)",
      "plain text",
    ]);

    expect(fixes(issues)).toEqual([
      `'=HYPERLINK("https://example.com","Open")`,
      "'+SUM(A1:A3)",
      "'-2+3",
      "'@SUM(A1)",
    ]);
    expect(issues[0]).toMatchObject({
      id: "formula-injection:r0.c0",
      kind: "suspicious",
      source: "rule",
      confidence: 0.95,
      message:
        'Row 2, note: "=HYPERLINK(\\"https://example.com\\",\\"Open\\")" would be run as a formula by spreadsheet apps.',
    });
    expect(issues[0]?.suggestion?.rationale).toMatch(
      /run a value that starts with =, \+, - or @ as a formula.*apostrophe/,
    );
  });

  it("leaves valid numbers alone, signed or formatted", () => {
    expect(
      detectInColumn(formulaInjection, "delta", [
        "-5",
        "+5",
        "-0.25",
        "-$1,200.50",
        "+12%",
        " -7 ",
      ]),
    ).toEqual([]);
  });

  it("leaves values that the phone check reads as phone numbers alone", () => {
    expect(
      detectInColumn(formulaInjection, "agent_phone", [
        "+1 970 555 0194",
        "+44 20 7946 0958",
        "+1 (303) 555-0142",
        " +33 1 23 45 67 89 ",
      ]),
    ).toEqual([]);
  });

  it("still flags formulas that are not phone numbers", () => {
    expect(
      fixes(
        detectInColumn(formulaInjection, "agent_phone", [
          "=1+1",
          "+SUM(A1:A2)",
          "@cmd",
          "-2+3",
          "+1 970 555 0194",
        ]),
      ),
    ).toEqual(["'=1+1", "'+SUM(A1:A2)", "'@cmd", "'-2+3"]);
  });

  it("flags a value that starts with - even when its digits read as a phone number", () => {
    expect(
      fixes(
        detectInColumn(formulaInjection, "agent_phone", ["-1-2-3-4-5-6-7"]),
      ),
    ).toEqual(["'-1-2-3-4-5-6-7"]);
  });

  it("leaves missing values and placeholders such as - to the missing-value rule", () => {
    expect(
      detectInColumn(formulaInjection, "a", ["-", "--", "", "\t", "\r"]),
    ).toEqual([]);
  });

  it("removes a leading tab or carriage return before harmless text", () => {
    const issues = detectInColumn(formulaInjection, "a", ["\tnote", "\rnote"]);

    expect(fixes(issues)).toEqual(["note", "note"]);
    expect(issues[0]?.suggestion?.rationale).toMatch(
      /leading tab or carriage return/,
    );
  });

  it("flags values that would start a formula once their whitespace is removed", () => {
    expect(
      fixes(
        detectInColumn(formulaInjection, "a", [
          "\t=1+1",
          " =1+1",
          "\r\n@cmd",
          "-  x",
        ]),
      ),
    ).toEqual(["'=1+1", "'=1+1", "'@cmd", "'- x"]);
  });

  it("leaves formula characters inside a value alone", () => {
    expect(
      detectInColumn(formulaInjection, "a", ["a=b", "x@example.com", "1-2"]),
    ).toEqual([]);
  });

  it("wins over the whitespace rule on the same cell, so the fix never creates a formula", () => {
    const { issues } = runRules(buildDataset(["a"], [[" =1+1"], ["text"]]));

    expect(issues.map((issue) => issue.detector)).toEqual([
      "formula-injection",
    ]);
    expect(fixes(issues)).toEqual(["'=1+1"]);
  });
});
