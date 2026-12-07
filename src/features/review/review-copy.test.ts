import { describe, expect, it } from "vitest";

import {
  aiStatus,
  dataset,
  extraFields,
  missingPrice,
  priceFix,
  removal,
} from "@/features/testing/review-fixture";

import {
  checkResult,
  checksSummary,
  columnButtonLabel,
  columnTip,
  doneLabel,
  exportMessage,
  markWords,
  whereIs,
} from "./review-copy";

describe("review copy", () => {
  it("names where an issue is", () => {
    expect(whereIs(dataset, priceFix)).toBe("Line 2, price");
    expect(whereIs(dataset, removal)).toBe("Line 4");
    expect(whereIs(dataset, extraFields)).toBe("Line 5");
    expect(whereIs(dataset, { ...extraFields, rowIds: [] })).toBe("This row");
  });

  it("says how each issue was resolved", () => {
    expect(doneLabel(priceFix, { kind: "accepted" })).toBe("Change accepted");
    expect(doneLabel(removal, { kind: "accepted" })).toBe("Row removed");
    expect(doneLabel(priceFix, { kind: "rejected" })).toBe(
      "Original value kept",
    );
    expect(doneLabel(removal, { kind: "rejected" })).toBe("Both rows kept");
    expect(doneLabel(aiStatus, { kind: "superseded" })).toBe(
      "Another value was chosen",
    );
    expect(doneLabel(missingPrice, { kind: "reviewed" })).toBe(
      "Marked as correct",
    );
    expect(doneLabel(missingPrice, { kind: "edited", value: "9" })).toBe(
      "Changed to 9",
    );
  });

  it("describes check results and the summary", () => {
    expect(checkResult({ status: "running" })).toBe("Checking");
    expect(checkResult({ status: "done", found: 0 })).toBe("None found");
    expect(checkResult({ status: "done", found: 2 })).toBe("2 found");
    expect(checkResult({ status: "failed", message: "Busy." })).toBe("Busy.");
    expect(checksSummary(0)).toBe("AI checks done. They added no issues.");
    expect(checksSummary(1)).toBe("AI checks done. They added 1 issue.");
    expect(checksSummary(4)).toBe("AI checks done. They added 4 issues.");
  });

  it("names the source of a mark in words around its values", () => {
    const args = { line: 2, column: "price", others: 0 };

    expect(markWords({ ...args, issue: priceFix })).toEqual({
      lead: "Line 2, price: change suggested by a rule. ",
      tail: ", new value then old. Show details.",
    });
    expect(markWords({ ...args, issue: aiStatus, others: 1 }).lead).toBe(
      "Line 2, price: change suggested by AI, and 1 more issue. ",
    );
    expect(markWords({ ...args, issue: missingPrice, others: 2 })).toEqual({
      lead: "Line 2, price: needs review, and 2 more issues. ",
      tail: ". Show details.",
    });
  });

  it("words the column buttons, types and the export toast", () => {
    expect(columnTip(1)).toBe(
      "1 issue in this column still needs a decision. Click to see it.",
    );
    expect(columnTip(3)).toBe(
      "3 issues in this column still need a decision. Click to see the first one.",
    );
    expect(columnButtonLabel(1, "price")).toBe(
      "Show the 1 open issue in price",
    );
    expect(columnButtonLabel(2, "price")).toBe(
      "Show the 2 open issues in price",
    );
    expect(exportMessage("a-clean.csv", "a-changes.csv", 0)).toBe(
      "Downloaded a-clean.csv and a-changes.csv.",
    );
    expect(exportMessage("a-clean.csv", "a-changes.csv", 1)).toBe(
      "Downloaded a-clean.csv and a-changes.csv. 1 open issue kept its original value.",
    );
    expect(exportMessage("a-clean.csv", "a-changes.csv", 3)).toBe(
      "Downloaded a-clean.csv and a-changes.csv. 3 open issues kept their original values.",
    );
  });
});
