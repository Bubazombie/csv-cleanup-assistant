import { describe, expect, it } from "vitest";

import { detectInColumn, fixes } from "../testing/detect";
import { fingerprint } from "../values/text";
import { inconsistentVariants } from "./inconsistent-variants";

const status = (values: readonly string[]) =>
  detectInColumn(inconsistentVariants, "status", values);

describe("inconsistentVariants", () => {
  it("suggests the most frequent variant for case, spacing and punctuation differences", () => {
    const issues = status([
      "Active",
      "active",
      "Active",
      "ACTIVE.",
      "Pending",
      "Sold",
      "Active",
      "Sold",
      "Pending",
      "Pending",
      "Active",
      "Sold",
    ]);

    expect(fixes(issues)).toEqual(["Active", "Active"]);
    expect(issues[0]).toMatchObject({
      id: "inconsistent-variant:r1.c0",
      kind: "inconsistent",
      confidence: 0.9,
      message:
        'Row 3, status: "active" differs from "Active" only by letter case, spacing or punctuation.',
      suggestion: {
        rationale:
          '"Active" is the most common spelling of this value in the column (4 of 6 rows).',
      },
    });
  });

  it("chooses the first variant seen on a tie", () => {
    expect(
      fixes(status(["pending", "Pending", "Sold", "Sold", "Sold", "Sold"])),
    ).toEqual(["pending"]);
  });

  it("leaves semantic variants such as ACT and Active to the model", () => {
    expect(
      status([
        "Active",
        "ACT",
        "Active",
        "ACT",
        "Sold",
        "Sold",
        "Closed",
        "Closed",
      ]),
    ).toEqual([]);
  });

  it("leaves whitespace-only differences to the whitespace rule", () => {
    expect(
      status(["Active", "Active ", " Active", "Sold", "Sold", "Sold"]),
    ).toEqual([]);
  });

  it("suggests the canonical variant for a cell that also has stray whitespace", () => {
    expect(
      fixes(status(["Active", "Active", " active ", "Sold", "Sold", "Sold"])),
    ).toEqual(["Active"]);
  });

  it("ignores missing values and values made only of punctuation", () => {
    expect(
      status(["Active", "N/A", "", "Active", "+", "Sold", "Sold", "*"]),
    ).toEqual([]);
  });

  it("checks only categorical columns", () => {
    expect(
      detectInColumn(inconsistentVariants, "address", [
        "12 Elm St",
        "12 elm st",
        "4 Oak",
        "9 Ash",
      ]),
    ).toEqual([]);
  });
});

describe("fingerprint", () => {
  it("ignores case, whitespace, punctuation and symbols but keeps letters and accents", () => {
    expect(fingerprint(" Act-ive! ")).toBe("active");
    expect(fingerprint("ＡＣＴ")).toBe("act");
    expect(fingerprint("Café")).not.toBe(fingerprint("Cafe"));
  });
});
