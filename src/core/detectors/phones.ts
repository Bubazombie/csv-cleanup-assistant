import { type Column } from "../model/dataset";
import { type Issue } from "../model/issue";
import { type ColumnProfile } from "../profile/column-profile";
import {
  digitMask,
  digitsOf,
  fillDigitMask,
  looksLikePhone,
  PHONE_COLUMN_PARSING,
} from "../values/contacts";
import {
  cellIssue,
  presentCells,
  profiledColumns,
  quoted,
  type Detector,
  type DetectorInput,
} from "./detector";

const DETECTOR = "phone-format";

/**
 * Phone numbers written in another format than most of the column. They are rewritten only
 * when their digit count fits the column's format, since an extra country code or a missing
 * digit cannot be resolved by a rule.
 */
export const phones: Detector = {
  name: DETECTOR,
  detect: (input) =>
    profiledColumns(input)
      .filter(
        ({ profile }) =>
          profile.inferredType === "phone" &&
          profile.matchShare >= input.config.dominantType.minShare,
      )
      .flatMap(({ column, profile }) => columnIssues(input, column, profile)),
};

function columnIssues(
  input: DetectorInput,
  column: Column,
  profile: ColumnProfile,
): Issue[] {
  const [dominant] = profile.formats;
  if (dominant === undefined) return [];
  const example = quoted(dominant.example);
  const slots = digitsOf(dominant.example).length;

  return presentCells(input, column).flatMap((cell) => {
    const base = {
      detector: DETECTOR,
      row: cell.row,
      column,
      from: cell.value,
    };
    const flag = (kind: "format" | "suspicious", problem: string) =>
      cellIssue({
        ...base,
        kind,
        confidence: input.config.contacts.invalidConfidence,
        message: `${quoted(cell.value)} ${problem}`,
      });

    if (!looksLikePhone(cell.text, PHONE_COLUMN_PARSING)) {
      return [flag("suspicious", "is not a phone number.")];
    }
    if (digitMask(cell.text) === dominant.format) return [];
    const digits = digitsOf(cell.text);
    const to = fillDigitMask(digits, dominant.format);
    if (to === null) {
      return [
        flag(
          "format",
          `has ${digits.length} digits, while numbers in this column's usual format, such as ${example}, have ${slots}.`,
        ),
      ];
    }
    return [
      cellIssue({
        ...base,
        kind: "format",
        confidence: input.config.contacts.phoneFixConfidence,
        message: `${quoted(cell.value)} is written differently from most phone numbers in this column, such as ${example}.`,
        fix: {
          to,
          rationale: `Writes the same digits like most numbers in this column, for example ${example}.`,
        },
      }),
    ];
  });
}
