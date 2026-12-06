import { describe, expect, it } from "vitest";

import {
  describeCalculation,
  describeFormula,
  evaluateFormula,
  formatResult,
  tolerance,
  type Formula,
} from "./formula";

const pricePerSqft: Formula = {
  operation: "divide",
  left: "list_price",
  right: "sqft",
  rounding: "integer",
};

describe("evaluateFormula", () => {
  it("applies each operation and rounding", () => {
    expect(evaluateFormula(pricePerSqft, 696000, 1950)).toBe(357);
    expect(
      evaluateFormula({ operation: "add", rounding: "none" }, 0.1, 0.2),
    ).toBe(0.3);
    expect(
      evaluateFormula({ operation: "subtract", rounding: "none" }, 5, 7),
    ).toBe(-2);
    expect(
      evaluateFormula(
        { operation: "multiply", rounding: "two-decimals" },
        1.234,
        2,
      ),
    ).toBe(2.47);
  });

  it("returns null for division by zero and for results too large to write plainly", () => {
    expect(evaluateFormula(pricePerSqft, 100, 0)).toBeNull();
    expect(
      evaluateFormula(
        { operation: "multiply", rounding: "none" },
        1e200,
        1e200,
      ),
    ).toBeNull();
    expect(
      evaluateFormula(
        { operation: "multiply", rounding: "integer" },
        1e15,
        1e7,
      ),
    ).toBeNull();
  });
});

describe("formula text", () => {
  it("reads like the formula, with or without rounding", () => {
    expect(describeFormula(pricePerSqft)).toBe("round(list_price / sqft)");
    expect(describeFormula({ ...pricePerSqft, rounding: "none" })).toBe(
      "list_price / sqft",
    );
    expect(describeFormula({ ...pricePerSqft, rounding: "two-decimals" })).toBe(
      "round(list_price / sqft, 2)",
    );
    expect(describeCalculation(pricePerSqft, 696000, 1950)).toBe(
      "round(696000 / 1950)",
    );
  });

  it("writes zero without a sign", () => {
    expect(formatResult(-0)).toBe("0");
    expect(formatResult(12.5)).toBe("12.5");
  });
});

describe("tolerance", () => {
  it("allows one rounding step, and floating-point noise when nothing is rounded", () => {
    expect(tolerance("integer", 357)).toBe(1);
    expect(tolerance("two-decimals", 3)).toBe(0.01);
    expect(tolerance("none", 1000)).toBeCloseTo(1e-6);
  });
});
