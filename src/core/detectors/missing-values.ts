import { cellValue } from "../model/dataset";
import { missingKind } from "../values/missing";
import { cellIssue, quoted, type Detector } from "./detector";

const DETECTOR = "missing-value";

/**
 * Empty, whitespace-only and placeholder cells. Only placeholders get a suggestion, and it
 * clears them: no rule ever fills in a value it would have to guess.
 */
export const missingValues: Detector = {
  name: DETECTOR,
  detect: ({ dataset, config }) =>
    dataset.rows.flatMap((row) =>
      dataset.columns.flatMap((column) => {
        const value = cellValue(row, column.index);
        const kind = missingKind(value, config.missing.placeholderTokens);
        const base = {
          detector: DETECTOR,
          kind: "missing" as const,
          row,
          column,
          from: value,
        };
        switch (kind) {
          case null:
            return [];
          case "empty":
            return [
              cellIssue({
                ...base,
                confidence: 1,
                message: "the value is empty.",
              }),
            ];
          case "whitespace":
            return [
              cellIssue({
                ...base,
                confidence: 1,
                message: "the value is only whitespace.",
              }),
            ];
          case "placeholder":
            return [
              cellIssue({
                ...base,
                confidence: config.missing.placeholderConfidence,
                message: `${quoted(value)} is a placeholder for a missing value.`,
                fix: {
                  to: "",
                  rationale:
                    "Clears the placeholder so the cell is plainly empty. No value is filled in.",
                },
              }),
            ];
        }
      }),
    ),
};
