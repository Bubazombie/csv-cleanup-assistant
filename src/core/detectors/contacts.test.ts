import { describe, expect, it } from "vitest";

import { type Issue } from "../model/issue";
import { detectInColumn } from "../testing/detect";
import { emails } from "./emails";
import { phones } from "./phones";

function summary(issues: readonly Issue[]) {
  return issues.map((issue) => ({
    row: issue.rowIds[0],
    kind: issue.kind,
    confidence: issue.confidence,
    to:
      issue.suggestion?.change.type === "set-cell"
        ? issue.suggestion.change.to
        : null,
  }));
}

describe("emails", () => {
  const values = [
    "jane.doe@example.com",
    " Bob.Smith@Example.com",
    "ALEX@EXAMPLE.COM",
    "not-an-email",
    "kim@example",
    "N/A",
    "lee@example.com",
  ];

  it("suggests trimmed lowercase and flags invalid addresses", () => {
    expect(summary(detectInColumn(emails, "agent_email", values))).toEqual([
      { row: "r1", kind: "format", confidence: 1, to: "bob.smith@example.com" },
      { row: "r2", kind: "format", confidence: 1, to: "alex@example.com" },
      { row: "r3", kind: "suspicious", confidence: 0.9, to: null },
      { row: "r4", kind: "suspicious", confidence: 0.9, to: null },
    ]);
  });

  it("explains each problem", () => {
    const issues = detectInColumn(emails, "agent_email", values);

    expect(issues[0]?.message).toBe(
      'Row 3, agent_email: " Bob.Smith@Example.com" is not in trimmed lowercase, the usual form for email addresses.',
    );
    expect(issues[2]?.message).toBe(
      'Row 5, agent_email: "not-an-email" is not a valid email address.',
    );
  });

  it("checks only email columns", () => {
    expect(
      detectInColumn(emails, "note", [
        "Hello",
        "Hi there",
        "Bye now",
        "See you",
      ]),
    ).toEqual([]);
  });
});

describe("phones", () => {
  const values = [
    "(303) 555-0101",
    "(303) 555-0102",
    "303-555-0103",
    "3035550104",
    "+1 303 555 0105",
    "(720) 555-0106",
    "call office",
    "(303) 555-0107",
  ];

  it("rewrites numbers to the column's format when the digit count fits, and flags the rest", () => {
    expect(summary(detectInColumn(phones, "agent_phone", values))).toEqual([
      { row: "r2", kind: "format", confidence: 0.95, to: "(303) 555-0103" },
      { row: "r3", kind: "format", confidence: 0.95, to: "(303) 555-0104" },
      { row: "r4", kind: "format", confidence: 0.9, to: null },
      { row: "r6", kind: "suspicious", confidence: 0.9, to: null },
    ]);
  });

  it("explains each problem", () => {
    const issues = detectInColumn(phones, "agent_phone", values);

    expect(issues.map((issue) => issue.message)).toEqual([
      'Row 4, agent_phone: "303-555-0103" is written differently from most phone numbers in this column, such as "(303) 555-0101".',
      'Row 5, agent_phone: "3035550104" is written differently from most phone numbers in this column, such as "(303) 555-0101".',
      'Row 6, agent_phone: "+1 303 555 0105" has 11 digits, while numbers in this column\'s usual format, such as "(303) 555-0101", have 10.',
      'Row 8, agent_phone: "call office" is not a phone number.',
    ]);
    expect(issues[0]?.suggestion?.rationale).toBe(
      'Writes the same digits like most numbers in this column, for example "(303) 555-0101".',
    );
  });

  it("checks only phone columns", () => {
    expect(
      detectInColumn(phones, "price", ["450000", "525000", "380000"]),
    ).toEqual([]);
  });
});
