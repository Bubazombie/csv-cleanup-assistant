import { cellValue } from "../model/dataset";
import { PHONE_COLUMN_PARSING, looksLikePhone } from "../values/contacts";
import { missingKind } from "../values/missing";
import { parseNumber } from "../values/numbers";
import { normalizeWhitespace } from "../values/text";
import { cellIssue, quoted, type Detector } from "./detector";

const DETECTOR = "formula-injection";

/** Characters that make spreadsheet apps read a cell as a formula, or start one. */
const TRIGGER = /^[=+\-@\t\r]/;
const FORMULA_START = /^[=+\-@]/;

/**
 * Values a spreadsheet app would run as a formula when the exported file is opened, such as
 * =HYPERLINK(...). Valid numbers such as -5, and phone numbers such as +1 970 555 0194 as the
 * phone check reads them, are left alone. Values whose whitespace-clean form
 * starts a formula are included, so that removing whitespace never creates one.
 */
export const formulaInjection: Detector = {
  name: DETECTOR,
  detect: ({ dataset, config }) =>
    dataset.rows.flatMap((row) =>
      dataset.columns.flatMap((column) => {
        const value = cellValue(row, column.index);
        if (missingKind(value, config.missing.placeholderTokens) !== null)
          return [];
        const cleaned = normalizeWhitespace(value);
        if (
          parseNumber(cleaned) !== null ||
          looksLikePhone(value.trim(), PHONE_COLUMN_PARSING)
        )
          return [];
        const startsFormula = FORMULA_START.test(cleaned);
        if (!startsFormula && !TRIGGER.test(value)) return [];
        return [
          cellIssue({
            detector: DETECTOR,
            kind: "suspicious",
            confidence: config.formulaInjection.confidence,
            row,
            column,
            from: value,
            message: `${quoted(value)} would be run as a formula by spreadsheet apps.`,
            fix: startsFormula
              ? {
                  to: `'${cleaned}`,
                  rationale:
                    "Spreadsheet apps run a value that starts with =, +, - or @ as a formula when the file is opened, which can change what is shown or reach out to other files and sites. A leading apostrophe makes them treat it as plain text.",
                }
              : {
                  to: cleaned,
                  rationale:
                    "Spreadsheet apps can treat a leading tab or carriage return as the start of a formula. Removing it keeps the text itself unchanged.",
                },
          }),
        ];
      }),
    ),
};
