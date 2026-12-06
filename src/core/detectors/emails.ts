import { isValidEmail } from "../values/contacts";
import {
  cellIssue,
  presentCells,
  profiledColumns,
  quoted,
  type Detector,
} from "./detector";

const DETECTOR = "email-format";

/** Emails not in trimmed lowercase get that form; values that are not valid emails are flagged. */
export const emails: Detector = {
  name: DETECTOR,
  detect: (input) =>
    profiledColumns(input)
      .filter(
        ({ profile }) =>
          profile.inferredType === "email" &&
          profile.matchShare >= input.config.dominantType.minShare,
      )
      .flatMap(({ column }) =>
        presentCells(input, column).flatMap((cell) => {
          const normalized = cell.text.toLowerCase();
          const base = {
            detector: DETECTOR,
            row: cell.row,
            column,
            from: cell.value,
          };
          if (!isValidEmail(normalized)) {
            return [
              cellIssue({
                ...base,
                kind: "suspicious",
                confidence: input.config.contacts.invalidConfidence,
                message: `${quoted(cell.value)} is not a valid email address.`,
              }),
            ];
          }
          if (normalized === cell.value) return [];
          return [
            cellIssue({
              ...base,
              kind: "format",
              confidence: 1,
              message: `${quoted(cell.value)} is not in trimmed lowercase, the usual form for email addresses.`,
              fix: {
                to: normalized,
                rationale:
                  "Email addresses are matched without regard to letter case, so trimmed lowercase keeps them consistent.",
              },
            }),
          ];
        }),
      ),
};
