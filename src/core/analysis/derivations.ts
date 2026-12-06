import * as z from "zod";

import { ANALYSIS_REQUEST_LIMITS, type AnalysisRequestLimits } from "../limits";
import { cellValue, type Column, type Dataset } from "../model/dataset";
import { type Issue } from "../model/issue";
import { type ColumnProfile } from "../profile/column-profile";
import { ColumnSummarySchema, summarizeColumns } from "./column-summary";
import {
  OPERATIONS,
  ROUNDINGS,
  describeCalculation,
  describeFormula,
  evaluateFormula,
  formatResult,
  tolerance,
  type Formula,
} from "./formula";
import {
  FindingConfidenceSchema,
  RationaleSchema,
  caseInsensitiveEnum,
  columnNamed,
  modelIssue,
  numberIn,
  presentText,
  type Conversion,
  type ConversionContext,
} from "./shared";

export const DERIVATIONS_DETECTOR = "ai-derivation";

const limits = ANALYSIS_REQUEST_LIMITS;

export const DerivationsInputSchema = z.object({
  columns: z.array(ColumnSummarySchema).max(limits.maxColumns),
  columnsWithMissingValues: z.array(z.string().min(1)).max(limits.maxColumns),
});

export const DerivationFindingsSchema = z.object({
  derivations: z
    .array(
      z.object({
        targetColumn: z
          .string()
          .describe("The column with missing values that the formula fills."),
        operation: caseInsensitiveEnum(OPERATIONS),
        leftColumn: z.string(),
        rightColumn: z.string(),
        rounding: caseInsensitiveEnum(ROUNDINGS),
        rationale: RationaleSchema,
        confidence: FindingConfidenceSchema,
      }),
    )
    .max(limits.maxFindings),
});

export type DerivationsInput = z.infer<typeof DerivationsInputSchema>;
export type DerivationFindings = z.infer<typeof DerivationFindingsSchema>;
type Derivation = DerivationFindings["derivations"][number];

export function buildDerivationsInput(
  dataset: Dataset,
  profiles: readonly ColumnProfile[],
  requestLimits: AnalysisRequestLimits = ANALYSIS_REQUEST_LIMITS,
): DerivationsInput {
  const columns = summarizeColumns(dataset, profiles, requestLimits);
  return {
    columns,
    columnsWithMissingValues: columns
      .filter((column) => column.missingCount > 0)
      .map((column) => column.name),
  };
}

/**
 * Evaluates each derivation in every row where its target is missing and both operands are
 * present, so every suggested value is computed by code. A derivation is used only when it
 * reproduces the stored value in enough complete rows; otherwise it counts as unreliable.
 */
export function derivationIssues(
  context: ConversionContext,
  input: DerivationsInput,
  findings: DerivationFindings,
): Conversion {
  let dropped = 0;
  let unreliable = 0;
  const issues = findings.derivations.flatMap((derivation): Issue[] => {
    const columns = resolveColumns(context.dataset, input, derivation);
    if (columns === null) {
      dropped += 1;
      return [];
    }
    const formula: Formula = {
      operation: derivation.operation,
      left: columns.left.name,
      right: columns.right.name,
      rounding: derivation.rounding,
    };
    const agreement = checkAgreement(context, columns, formula);
    const { derivationMinAgreement, derivationMinCheckedRows } =
      context.config.modelFindings;
    if (
      agreement.checked < derivationMinCheckedRows ||
      agreement.agreeing < agreement.checked * derivationMinAgreement
    ) {
      unreliable += 1;
      return [];
    }
    return derivedValues(context, columns, formula).map(
      ({ row, from, to, calculation }) =>
        modelIssue({
          detector: DERIVATIONS_DETECTOR,
          kind: "missing",
          confidence: derivation.confidence,
          row,
          columns: [columns.target],
          message: `the value is missing and can be computed from ${columns.left.name} and ${columns.right.name} in the same row.`,
          fix: {
            from,
            to,
            rationale: `Computed from this row: ${columns.target.name} = ${describeFormula(formula)} = ${calculation} = ${to}. The formula gives the stored value in ${agreement.agreeing} of ${agreement.checked} complete rows. ${derivation.rationale}`,
          },
        }),
    );
  });
  return { issues, dropped, unreliable };
}

type DerivationColumns = { target: Column; left: Column; right: Column };

function resolveColumns(
  dataset: Dataset,
  input: DerivationsInput,
  derivation: Derivation,
): DerivationColumns | null {
  const target = columnNamed(dataset, derivation.targetColumn);
  const left = columnNamed(dataset, derivation.leftColumn);
  const right = columnNamed(dataset, derivation.rightColumn);
  if (
    target === undefined ||
    left === undefined ||
    right === undefined ||
    !input.columnsWithMissingValues.includes(target.name) ||
    left.id === target.id ||
    right.id === target.id
  )
    return null;
  return { target, left, right };
}

function checkAgreement(
  { dataset, config }: ConversionContext,
  columns: DerivationColumns,
  formula: Formula,
): { checked: number; agreeing: number } {
  let checked = 0;
  let agreeing = 0;
  for (const row of dataset.rows) {
    const stored = numberIn(row, columns.target, config);
    const left = numberIn(row, columns.left, config);
    const right = numberIn(row, columns.right, config);
    if (stored === null || left === null || right === null) continue;
    const computed = evaluateFormula(formula, left, right);
    if (computed === null) continue;
    checked += 1;
    if (Math.abs(computed - stored) <= tolerance(formula.rounding, stored))
      agreeing += 1;
  }
  return { checked, agreeing };
}

function derivedValues(
  { dataset, config }: ConversionContext,
  columns: DerivationColumns,
  formula: Formula,
) {
  return dataset.rows.flatMap((row) => {
    if (presentText(row, columns.target, config) !== null) return [];
    const left = numberIn(row, columns.left, config);
    const right = numberIn(row, columns.right, config);
    if (left === null || right === null) return [];
    const result = evaluateFormula(formula, left, right);
    if (result === null) return [];
    return [
      {
        row,
        from: cellValue(row, columns.target.index),
        to: formatResult(result),
        calculation: describeCalculation(formula, left, right),
      },
    ];
  });
}
