import { describe, expect, it } from "vitest";

import { analysisContext } from "../testing/analysis-context";
import {
  DerivationFindingsSchema,
  DerivationsInputSchema,
  buildDerivationsInput,
  derivationIssues,
  type DerivationFindings,
} from "./derivations";

const context = analysisContext(
  ["list_price", "sqft", "price_per_sqft", "year_built"],
  [
    ["610500", "2150", "284", "1952"],
    ["579500", "1750", "331", "1984"],
    ["553500", "1550", "357", "1956"],
    ["641500", "2650", "242", "2014"],
    ["438000", "1500", "292", ""],
    ["1042000", "3350", "311", "1966"],
    ["696000", "1950", "", "1954"],
    ["963000", "N/A", "", "1980"],
    ["$663,500", "1550", "N/A", "1974"],
    ["500000", "0", "", "1970"],
  ],
);
const input = buildDerivationsInput(context.dataset, context.profiles);

type Derivation = DerivationFindings["derivations"][number];
const derivation = (overrides: Partial<Derivation>): Derivation => ({
  targetColumn: "price_per_sqft",
  operation: "divide",
  leftColumn: "list_price",
  rightColumn: "sqft",
  rounding: "integer",
  rationale: "Price per square foot is the list price divided by the area.",
  confidence: 0.95,
  ...overrides,
});

describe("buildDerivationsInput", () => {
  it("sends the column summaries and the names of columns with missing values", () => {
    expect(input.columnsWithMissingValues).toEqual([
      "sqft",
      "price_per_sqft",
      "year_built",
    ]);
    expect(input.columns[0]).toMatchObject({
      name: "list_price",
      inferredType: "integer",
      missingCount: 0,
    });
    expect(DerivationsInputSchema.parse(input)).toEqual(input);
  });
});

describe("derivationIssues", () => {
  it("computes the value in each row where the target is missing and both operands are present", () => {
    const { issues, dropped, unreliable } = derivationIssues(context, input, {
      derivations: [derivation({})],
    });

    expect({ dropped, unreliable }).toEqual({ dropped: 0, unreliable: 0 });
    expect(issues.map((issue) => [issue.id, issue.suggestion?.change])).toEqual(
      [
        [
          "ai-derivation:r6.c2",
          {
            type: "set-cell",
            cell: { rowId: "r6", columnId: "c2" },
            from: "",
            to: "357",
          },
        ],
        [
          "ai-derivation:r8.c2",
          {
            type: "set-cell",
            cell: { rowId: "r8", columnId: "c2" },
            from: "N/A",
            to: "428",
          },
        ],
      ],
    );
    expect(issues[0]).toMatchObject({
      kind: "missing",
      source: "ai",
      confidence: 0.95,
      message:
        "Row 8, price_per_sqft: the value is missing and can be computed from list_price and sqft in the same row.",
    });
    expect(issues[0]?.suggestion?.rationale).toBe(
      "Computed from this row: price_per_sqft = round(list_price / sqft) = round(696000 / 1950) = 357. The formula gives the stored value in 6 of 6 complete rows. Price per square foot is the list price divided by the area.",
    );
  });

  it("discards a derivation that the complete rows contradict", () => {
    const { issues, unreliable } = derivationIssues(context, input, {
      derivations: [derivation({ operation: "multiply" })],
    });
    expect(issues).toEqual([]);
    expect(unreliable).toBe(1);
  });

  it("discards a derivation that too few complete rows can confirm", () => {
    const small = analysisContext(
      ["list_price", "sqft", "price_per_sqft"],
      [
        ["610500", "2150", "284"],
        ["579500", "1750", "331"],
        ["553500", "1550", "357"],
        ["641500", "2650", "242"],
        ["696000", "1950", ""],
      ],
    );
    const { issues, unreliable } = derivationIssues(
      small,
      buildDerivationsInput(small.dataset, small.profiles),
      { derivations: [derivation({})] },
    );
    expect(issues).toEqual([]);
    expect(unreliable).toBe(1);
  });

  it("drops derivations with unknown or circular columns or a target that has no missing values", () => {
    const { issues, dropped } = derivationIssues(context, input, {
      derivations: [
        derivation({ targetColumn: "ppsf" }),
        derivation({ leftColumn: "price" }),
        derivation({ rightColumn: "area" }),
        derivation({ targetColumn: "list_price", leftColumn: "sqft" }),
        derivation({ leftColumn: "price_per_sqft" }),
        derivation({ rightColumn: "price_per_sqft" }),
      ],
    });
    expect(issues).toEqual([]);
    expect(dropped).toBe(6);
  });
});

describe("DerivationFindingsSchema", () => {
  it("accepts operations in any letter case and rejects operations outside the closed set", () => {
    const parsed = DerivationFindingsSchema.parse({
      derivations: [derivation({ operation: "Divide" as "divide" })],
    });
    expect(parsed.derivations[0]?.operation).toBe("divide");
    expect(
      DerivationFindingsSchema.safeParse({
        derivations: [derivation({ operation: "power" as "divide" })],
      }).success,
    ).toBe(false);
  });
});
