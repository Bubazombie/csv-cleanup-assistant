/*
 * The closed set of arithmetic the model may propose: one operation on two columns of the
 * same row, then rounding. Structured outputs cannot express recursive schemas, and a flat
 * formula is also easy to check against the rows that are complete.
 */

export const OPERATIONS = ["add", "subtract", "multiply", "divide"] as const;
export const ROUNDINGS = ["none", "integer", "two-decimals"] as const;

export type Operation = (typeof OPERATIONS)[number];
export type Rounding = (typeof ROUNDINGS)[number];

export type Formula = {
  readonly operation: Operation;
  readonly left: string;
  readonly right: string;
  readonly rounding: Rounding;
};

const SYMBOLS: Record<Operation, string> = {
  add: "+",
  subtract: "-",
  multiply: "*",
  divide: "/",
};

/** Digits kept when no rounding is asked for, which hides floating-point noise such as 0.1 + 0.2. */
const UNROUNDED_PRECISION = 12;

/** The result, or null when it is undefined (division by zero) or too large to write plainly. */
export function evaluateFormula(
  formula: Pick<Formula, "operation" | "rounding">,
  left: number,
  right: number,
): number | null {
  const raw = applyOperation(formula.operation, left, right);
  if (raw === null) return null;
  const rounded = round(raw, formula.rounding);
  return Number.isFinite(rounded) && !String(rounded).includes("e")
    ? rounded
    : null;
}

/** Writes a result as a plain number; String already writes -0 as 0. */
export function formatResult(value: number): string {
  return String(value);
}

/** The largest difference from a stored value that still counts as the same number. */
export function tolerance(rounding: Rounding, expected: number): number {
  const step = { none: 0, integer: 1, "two-decimals": 0.01 }[rounding];
  return Math.max(step, Math.abs(expected) * 1e-9);
}

/** Reads like the formula, for example `round(list_price / sqft)`. */
export function describeFormula(formula: Formula): string {
  const expression = `${formula.left} ${SYMBOLS[formula.operation]} ${formula.right}`;
  switch (formula.rounding) {
    case "none":
      return expression;
    case "integer":
      return `round(${expression})`;
    case "two-decimals":
      return `round(${expression}, 2)`;
  }
}

/** The same formula with the row's numbers in place of the column names. */
export function describeCalculation(
  formula: Formula,
  left: number,
  right: number,
): string {
  return describeFormula({
    ...formula,
    left: formatResult(left),
    right: formatResult(right),
  });
}

function applyOperation(
  operation: Operation,
  left: number,
  right: number,
): number | null {
  switch (operation) {
    case "add":
      return left + right;
    case "subtract":
      return left - right;
    case "multiply":
      return left * right;
    case "divide":
      return right === 0 ? null : left / right;
  }
}

function round(value: number, rounding: Rounding): number {
  switch (rounding) {
    case "none":
      return Number(value.toPrecision(UNROUNDED_PRECISION));
    case "integer":
      return Math.round(value);
    case "two-decimals":
      return Math.round(value * 100) / 100;
  }
}
