import "server-only";

import { type ConsistencyInput } from "@/core/analysis/consistency";
import { type DerivationsInput } from "@/core/analysis/derivations";
import { type DuplicatesInput } from "@/core/analysis/duplicates";
import { type AnalysisTask, type TaskFindings } from "@/core/analysis/tasks";
import {
  type ValidationRule,
  type ValidationsInput,
} from "@/core/analysis/validations";
import { ok } from "@/lib/result";

import { type AnalysisModel, type ModelResult } from "./port";

/*
 * A deterministic stand-in for the model, for tests, end-to-end runs and local work without a
 * key. It answers only from the task input, with small tables that cover the sample listings.
 */

const EQUIVALENT_VALUES = [
  {
    canonical: "Active",
    variants: ["ACT"],
    rationale: "ACT is the usual listing-service abbreviation for Active.",
  },
  {
    canonical: "Sold",
    variants: ["Closed"],
    rationale: "A closed listing is one whose sale has completed.",
  },
  {
    canonical: "CO",
    variants: ["Colorado"],
    rationale: "CO is the postal abbreviation for Colorado.",
  },
  {
    canonical: "Fort Collins",
    variants: ["Ft Collins"],
    rationale: "Ft is a common abbreviation of Fort.",
  },
] as const;

const DERIVATIONS = [
  {
    targetColumn: "price_per_sqft",
    operation: "divide",
    leftColumn: "list_price",
    rightColumn: "sqft",
    rounding: "integer",
    rationale: "Price per square foot is the list price divided by the area.",
  },
] as const;

/** Rules by the column they check, used when every column they name was sent. */
const VALIDATIONS: readonly {
  rule: ValidationRule;
  columnType: string;
}[] = [
  {
    columnType: "integer",
    rule: {
      kind: "date-range",
      column: "year_built",
      earliest: "1800-01-01",
      maxDaysAfterToday: 0,
      rationale: "A house cannot have been built in a future year.",
      confidence: 0.9,
    },
  },
  {
    columnType: "date",
    rule: {
      kind: "date-range",
      column: "list_date",
      earliest: "2000-01-01",
      maxDaysAfterToday: 0,
      rationale: "A listing date in the future is likely a typo.",
      confidence: 0.85,
    },
  },
  {
    columnType: "integer",
    rule: {
      kind: "numeric-range",
      column: "bedrooms",
      min: 0,
      max: 20,
      rationale: "Homes with more than 20 bedrooms are very rare.",
      confidence: 0.8,
    },
  },
  {
    columnType: "integer",
    rule: {
      kind: "arithmetic",
      target: "price_per_sqft",
      operation: "divide",
      left: "list_price",
      right: "sqft",
      tolerance: 0.02,
      rationale:
        "Price per square foot should match the list price divided by the area.",
      confidence: 0.85,
    },
  },
];

/** Abbreviations read alike when the fake compares two rows. */
const ABBREVIATIONS: Readonly<Record<string, string>> = {
  ave: "avenue",
  blvd: "boulevard",
  ct: "court",
  dr: "drive",
  ft: "fort",
  ln: "lane",
  rd: "road",
  st: "street",
};

/** The share of columns that must match for two rows to count as one record. */
const SAME_RECORD_SHARE = 0.75;

const FAKE_USAGE = { inputTokens: 0, outputTokens: 0 };

export function createFakeModel(): AnalysisModel {
  const answer = <T extends AnalysisTask>(
    findings: TaskFindings<T>,
  ): Promise<ModelResult<T>> =>
    Promise.resolve(ok({ findings, usage: FAKE_USAGE }));
  return {
    consistency: (input) => answer(consistency(input)),
    duplicates: (input) => answer(duplicates(input)),
    derivations: (input) => answer(derivations(input)),
    validations: (input) => answer(validations(input)),
  };
}

function consistency(input: ConsistencyInput): TaskFindings<"consistency"> {
  return {
    groups: input.columns.flatMap((column) => {
      const values = new Set(column.values.map(({ value }) => value));
      return EQUIVALENT_VALUES.flatMap((entry) => {
        const variants = entry.variants.filter((variant) =>
          values.has(variant),
        );
        return values.has(entry.canonical) && variants.length > 0
          ? [
              {
                column: column.name,
                canonical: entry.canonical,
                variants,
                rationale: entry.rationale,
                confidence: 0.9,
              },
            ]
          : [];
      });
    }),
  };
}

function duplicates(input: DuplicatesInput): TaskFindings<"duplicates"> {
  return {
    judgements: input.pairs.map(({ rows: [first, second] }) => {
      const matching = first.values.filter(
        (value, index) =>
          normalized(value) === normalized(second.values[index] ?? ""),
      ).length;
      const sameRecord = matching >= input.columns.length * SAME_RECORD_SHARE;
      const keep = rowToKeep(first, second);
      return {
        firstRowId: first.rowId,
        secondRowId: second.rowId,
        sameRecord,
        keepRowId: keep.rowId,
        rationale: sameRecord
          ? `The rows match in ${matching} of ${input.columns.length} columns once abbreviations such as Dr and Drive are read alike.`
          : `The rows match in only ${matching} of ${input.columns.length} columns.`,
        confidence: sameRecord ? 0.85 : 0.7,
      };
    }),
  };
}

type PairRow = DuplicatesInput["pairs"][number]["rows"][number];

/** The more complete row, then the more recent one, then the first. */
function rowToKeep(first: PairRow, second: PairRow): PairRow {
  const filled = (row: PairRow) =>
    row.values.filter((value) => value.trim() !== "").length;
  if (filled(first) !== filled(second))
    return filled(first) > filled(second) ? first : second;
  return latestDate(second) > latestDate(first) ? second : first;
}

function latestDate(row: PairRow): string {
  return row.values
    .filter((value) => /^\d{4}-\d{2}-\d{2}$/.test(value))
    .reduce((latest, value) => (value > latest ? value : latest), "");
}

function normalized(value: string): string {
  return value
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map((word) => ABBREVIATIONS[word] ?? word)
    .join(" ");
}

function derivations(input: DerivationsInput): TaskFindings<"derivations"> {
  const names = new Set(input.columns.map((column) => column.name));
  return {
    derivations: DERIVATIONS.filter(
      (derivation) =>
        input.columnsWithMissingValues.includes(derivation.targetColumn) &&
        names.has(derivation.leftColumn) &&
        names.has(derivation.rightColumn),
    ).map((derivation) => ({ ...derivation, confidence: 0.95 })),
  };
}

function validations(input: ValidationsInput): TaskFindings<"validations"> {
  const types = new Map(
    input.columns.map((column) => [column.name, column.inferredType]),
  );
  return {
    rules: VALIDATIONS.filter(({ rule, columnType }) =>
      columnsOf(rule).every((name, index) =>
        index === 0 ? types.get(name) === columnType : types.has(name),
      ),
    ).map(({ rule }) => rule),
  };
}

/** The checked column first, then the others the rule reads. */
function columnsOf(rule: ValidationRule): string[] {
  switch (rule.kind) {
    case "numeric-range":
    case "date-range":
      return [rule.column];
    case "comparison":
      return [rule.left, rule.right];
    case "arithmetic":
      return [rule.target, rule.left, rule.right];
  }
}
