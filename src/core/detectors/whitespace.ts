import { cellValue } from "../model/dataset";
import { missingKind } from "../values/missing";
import {
  listInWords,
  normalizeWhitespace,
  whitespaceProblems,
} from "../values/text";
import { cellIssue, type Detector } from "./detector";

const DETECTOR = "whitespace";

/** Leading, trailing, repeated and non-breaking whitespace; whitespace-only cells are missing values. */
export const whitespace: Detector = {
  name: DETECTOR,
  detect: ({ dataset, config }) =>
    dataset.rows.flatMap((row) =>
      dataset.columns.flatMap((column) => {
        const value = cellValue(row, column.index);
        if (missingKind(value, config.missing.placeholderTokens) !== null)
          return [];
        const cleaned = normalizeWhitespace(value);
        if (cleaned === value) return [];
        return [
          cellIssue({
            detector: DETECTOR,
            kind: "format",
            confidence: 1,
            row,
            column,
            from: value,
            message: `the value has ${listInWords(whitespaceProblems(value))}.`,
            fix: {
              to: cleaned,
              rationale:
                "Removes the extra whitespace and keeps the text itself unchanged.",
            },
          }),
        ];
      }),
    ),
};
