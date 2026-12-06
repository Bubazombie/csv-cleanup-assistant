import * as z from "zod";

import { ANALYSIS_REQUEST_LIMITS, type AnalysisRequestLimits } from "../limits";
import { quoted } from "../detectors/detector";
import {
  cellValue,
  type Column,
  type Dataset,
  type Row,
} from "../model/dataset";
import { type Issue } from "../model/issue";
import { type ColumnProfile } from "../profile/column-profile";
import { readDate, toDayNumber, toIsoDate } from "../values/dates";
import { ColumnSummarySchema, summarizeColumns } from "./column-summary";
import {
  OPERATIONS,
  describeCalculation,
  describeFormula,
  evaluateFormula,
  formatResult,
} from "./formula";
import {
  FindingConfidenceSchema,
  RationaleSchema,
  caseInsensitiveEnum,
  columnNamed,
  modelIssue,
  numberIn,
  presentText,
  profileOf,
  type Conversion,
  type ConversionContext,
} from "./shared";

export const VALIDATIONS_DETECTOR = "ai-validation";

const limits = ANALYSIS_REQUEST_LIMITS;

export const ValidationsInputSchema = z.object({
  /** Date ranges are relative to this day, which the caller injects. */
  today: z.iso.date(),
  columns: z.array(ColumnSummarySchema).max(limits.maxColumns),
});

const IsoDateTextSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .describe("A date as YYYY-MM-DD.");

const COMPARISON_OPERATORS = ["<", "<=", ">", ">="] as const;

const ruleOf = <const K extends string, S extends z.ZodRawShape>(
  kind: K,
  shape: S,
) =>
  z.object({
    kind: z.preprocess(
      (value) => (typeof value === "string" ? value.toLowerCase() : value),
      z.literal(kind),
    ),
    ...shape,
    rationale: RationaleSchema,
    confidence: FindingConfidenceSchema,
  });

export const ValidationRuleSchema = z.union([
  ruleOf("numeric-range", {
    column: z.string(),
    min: z.number(),
    max: z.number(),
  }),
  ruleOf("date-range", {
    column: z
      .string()
      .describe("A date column, or a whole-number column of years."),
    earliest: IsoDateTextSchema,
    maxDaysAfterToday: z.int().nonnegative(),
  }),
  ruleOf("comparison", {
    left: z.string(),
    operator: z.enum(COMPARISON_OPERATORS),
    right: z.string(),
  }),
  ruleOf("arithmetic", {
    target: z.string(),
    operation: caseInsensitiveEnum(OPERATIONS),
    left: z.string(),
    right: z.string(),
    tolerance: z
      .number()
      .min(0)
      .max(1)
      .describe("The largest accepted difference, as a share of the result."),
  }),
]);

export const ValidationFindingsSchema = z.object({
  rules: z.array(ValidationRuleSchema).max(limits.maxFindings),
});

export type ValidationsInput = z.infer<typeof ValidationsInputSchema>;
export type ValidationRule = z.infer<typeof ValidationRuleSchema>;
export type ValidationFindings = z.infer<typeof ValidationFindingsSchema>;

export function buildValidationsInput(
  dataset: Dataset,
  profiles: readonly ColumnProfile[],
  today: string,
  requestLimits: AnalysisRequestLimits = ANALYSIS_REQUEST_LIMITS,
): ValidationsInput {
  return { today, columns: summarizeColumns(dataset, profiles, requestLimits) };
}

type Flag = { row: Row; columns: [Column, ...Column[]]; problem: string };

/**
 * Evaluates every rule over every row and raises a flag-only Issue for each row that breaks
 * it. A rule that names unknown columns or does not fit its column is dropped; one that
 * flags more than the configured share of rows says more about the rule than about the
 * data, so it is discarded as unreliable.
 */
export function validationIssues(
  context: ConversionContext,
  input: ValidationsInput,
  findings: ValidationFindings,
): Conversion {
  let dropped = 0;
  let unreliable = 0;
  const maxFlags =
    context.dataset.rows.length *
    context.config.modelFindings.validationMaxFlaggedShare;
  const issues = findings.rules.flatMap((rule): Issue[] => {
    const flags = evaluateRule(context, input.today, rule);
    if (flags === null) {
      dropped += 1;
      return [];
    }
    if (flags.length > maxFlags) {
      unreliable += 1;
      return [];
    }
    return flags.map((flag) =>
      modelIssue({
        detector: VALIDATIONS_DETECTOR,
        kind: "suspicious",
        confidence: rule.confidence,
        row: flag.row,
        columns: flag.columns,
        message: `${flag.problem} ${rule.rationale}`,
      }),
    );
  });
  return { issues, dropped, unreliable };
}

/** The rows that break a rule, or null when the rule does not fit the dataset. */
export function evaluateRule(
  context: ConversionContext,
  today: string,
  rule: ValidationRule,
): Flag[] | null {
  switch (rule.kind) {
    case "numeric-range":
      return numericRange(context, rule);
    case "date-range":
      return dateRange(context, today, rule);
    case "comparison":
      return comparison(context, rule);
    case "arithmetic":
      return arithmetic(context, rule);
  }
}

type RuleOf<K extends ValidationRule["kind"]> = Extract<
  ValidationRule,
  { kind: K }
>;

function numericRange(
  { dataset, config }: ConversionContext,
  rule: RuleOf<"numeric-range">,
): Flag[] | null {
  const column = columnNamed(dataset, rule.column);
  if (column === undefined || rule.min > rule.max) return null;
  return dataset.rows.flatMap((row) => {
    const value = numberIn(row, column, config);
    return value === null || (value >= rule.min && value <= rule.max)
      ? []
      : [
          {
            row,
            columns: [column],
            problem: `${formatResult(value)} is outside the expected range of ${formatResult(rule.min)} to ${formatResult(rule.max)}.`,
          },
        ];
  });
}

function dateRange(
  context: ConversionContext,
  today: string,
  rule: RuleOf<"date-range">,
): Flag[] | null {
  const { dataset, profiles, config } = context;
  const column = columnNamed(dataset, rule.column);
  const profile = column && profileOf(profiles, column);
  const earliest = dayNumberOf(rule.earliest, null);
  const todayNumber = dayNumberOf(today, null);
  if (
    column === undefined ||
    profile === undefined ||
    earliest === null ||
    todayNumber === null
  )
    return null;
  const latest = todayNumber + rule.maxDaysAfterToday;
  const latestText =
    rule.maxDaysAfterToday === 0
      ? `today, ${today}`
      : `${toIsoDate(latest)}, ${rule.maxDaysAfterToday} days after today`;

  if (profile.inferredType === "integer") {
    const earliestYear = yearOf(earliest);
    const latestYear = yearOf(latest);
    return dataset.rows.flatMap((row) => {
      const year = numberIn(row, column, config);
      if (year === null || !Number.isInteger(year)) return [];
      const problem =
        year < earliestYear
          ? `the year ${year} is before ${earliestYear}.`
          : year > latestYear
            ? `the year ${year} is later than ${latestYear}, the year of ${latestText}.`
            : null;
      return problem === null ? [] : [{ row, columns: [column], problem }];
    });
  }
  if (profile.inferredType !== "date") return null;
  return dataset.rows.flatMap((row) => {
    const text = presentText(row, column, config);
    const day = text === null ? null : dayNumberOf(text, profile.dateOrder);
    if (text === null || day === null) return [];
    const problem =
      day < earliest
        ? `${quoted(text)} is before ${rule.earliest}.`
        : day > latest
          ? `${quoted(text)} is after ${latestText}.`
          : null;
    return problem === null ? [] : [{ row, columns: [column], problem }];
  });
}

const OPERATOR_WORDS: Record<RuleOf<"comparison">["operator"], string> = {
  "<": "less than",
  "<=": "at most",
  ">": "greater than",
  ">=": "at least",
};

function comparison(
  { dataset, profiles, config }: ConversionContext,
  rule: RuleOf<"comparison">,
): Flag[] | null {
  const left = columnNamed(dataset, rule.left);
  const right = columnNamed(dataset, rule.right);
  if (left === undefined || right === undefined || left.id === right.id)
    return null;
  const comparable = (row: Row, column: Column): number | null => {
    const profile = profileOf(profiles, column);
    if (profile?.inferredType === "date") {
      const text = presentText(row, column, config);
      return text === null ? null : dayNumberOf(text, profile.dateOrder);
    }
    return numberIn(row, column, config);
  };
  return dataset.rows.flatMap((row) => {
    const a = comparable(row, left);
    const b = comparable(row, right);
    if (a === null || b === null || holds(a, rule.operator, b)) return [];
    return [
      {
        row,
        columns: [left, right],
        problem: `${quoted(cellValue(row, left.index))} should be ${OPERATOR_WORDS[rule.operator]} ${right.name}, which is ${quoted(cellValue(row, right.index))}.`,
      },
    ];
  });
}

function arithmetic(
  { dataset, config }: ConversionContext,
  rule: RuleOf<"arithmetic">,
): Flag[] | null {
  const target = columnNamed(dataset, rule.target);
  const left = columnNamed(dataset, rule.left);
  const right = columnNamed(dataset, rule.right);
  if (
    target === undefined ||
    left === undefined ||
    right === undefined ||
    target.id === left.id ||
    target.id === right.id
  )
    return null;
  const formula = {
    operation: rule.operation,
    left: left.name,
    right: right.name,
    rounding: "none" as const,
  };
  return dataset.rows.flatMap((row) => {
    const stored = numberIn(row, target, config);
    const a = numberIn(row, left, config);
    const b = numberIn(row, right, config);
    if (stored === null || a === null || b === null) return [];
    const expected = evaluateFormula(formula, a, b);
    if (
      expected === null ||
      Math.abs(stored - expected) <= rule.tolerance * Math.abs(expected)
    )
      return [];
    return [
      {
        row,
        columns: [target, left, right],
        problem: `${formatResult(stored)} does not match ${describeFormula(formula)} = ${describeCalculation(formula, a, b)} = ${formatResult(expected)}.`,
      },
    ];
  });
}

function holds(
  a: number,
  operator: RuleOf<"comparison">["operator"],
  b: number,
): boolean {
  switch (operator) {
    case "<":
      return a < b;
    case "<=":
      return a <= b;
    case ">":
      return a > b;
    case ">=":
      return a >= b;
  }
}

function dayNumberOf(
  text: string,
  order: ColumnProfile["dateOrder"],
): number | null {
  const reading = readDate(text, order);
  return reading?.status === "resolved" ? toDayNumber(reading.date) : null;
}

function yearOf(dayNumber: number): number {
  return Number(toIsoDate(dayNumber).slice(0, 4));
}
