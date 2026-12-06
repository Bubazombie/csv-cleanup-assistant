import { digitMask, isValidEmail, looksLikePhone } from "./contacts";
import { readDate, type DateOrder } from "./dates";
import { numberFormatLabel, numberFormatOf, parseNumber } from "./numbers";

export type ValueType =
  | "boolean"
  | "email"
  | "url"
  | "phone"
  | "postal-code"
  | "date"
  | "percentage"
  | "currency"
  | "integer"
  | "decimal"
  | "identifier"
  | "text";

export type HeaderHint = "phone" | "postal-code" | "identifier" | null;

export type ValueClass = {
  readonly type: ValueType;
  readonly format: string | null;
};

const BOOLEAN_PATTERN = /^(true|false|yes|no)$/i;
const URL_PATTERN = /^(?:https?:\/\/|www\.)\S+\.\S+$/i;
const POSTAL_CODE_PATTERN = /^\d{5}(?:-\d{4})?$/;
const ZIP_PLUS_FOUR_PATTERN = /^\d{5}-\d{4}$/;
const TOKEN_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._/#-]*$/;
const CODE_PATTERN = /^(?=.*\d)(?=.*[A-Za-z])[A-Za-z0-9][A-Za-z0-9._/#-]*$/;
const LEADING_ZERO_DIGITS = /^0\d+$/;

/**
 * Classifies one trimmed, non-missing value. Several types can read the same text, so the
 * checks run from the most specific type to the least, and the header hint settles digit
 * strings that could be a postal code, a phone number, an identifier or a count.
 */
export function classifyValue(
  text: string,
  hint: HeaderHint,
  dateOrder: DateOrder | null,
): ValueClass {
  if (BOOLEAN_PATTERN.test(text)) {
    return {
      type: "boolean",
      format: /^(true|false)$/i.test(text) ? "true/false" : "yes/no",
    };
  }
  if (text.includes("@") && isValidEmail(text))
    return { type: "email", format: null };
  if (URL_PATTERN.test(text)) return { type: "url", format: null };
  if (hint === "phone" && looksLikePhone(text, { allowPlainDigits: true })) {
    return { type: "phone", format: digitMask(text) };
  }
  if (hint === "postal-code" && POSTAL_CODE_PATTERN.test(text)) {
    return { type: "postal-code", format: digitMask(text) };
  }
  if (hint === "identifier" && TOKEN_PATTERN.test(text))
    return { type: "identifier", format: codeMask(text) };

  const date = readDate(text, dateOrder);
  if (date !== null) return { type: "date", format: date.format };

  const number = parseNumber(text);
  if (number !== null && !LEADING_ZERO_DIGITS.test(text)) {
    return {
      type: numberType(number),
      format: numberFormatLabel(numberFormatOf(number)),
    };
  }
  if (ZIP_PLUS_FOUR_PATTERN.test(text))
    return { type: "postal-code", format: digitMask(text) };
  if (looksLikePhone(text, { allowPlainDigits: false }))
    return { type: "phone", format: digitMask(text) };
  if (LEADING_ZERO_DIGITS.test(text) || CODE_PATTERN.test(text)) {
    return { type: "identifier", format: codeMask(text) };
  }
  return { type: "text", format: null };
}

function numberType(
  number: NonNullable<ReturnType<typeof parseNumber>>,
): ValueType {
  if (number.percent) return "percentage";
  if (number.symbol !== null) return "currency";
  return number.fraction === "" ? "integer" : "decimal";
}

/** Letters become A and digits N, so CO-1042 becomes AA-NNNN. */
function codeMask(text: string): string {
  return digitMask(text.replace(/[A-Za-z]/g, "A"));
}
