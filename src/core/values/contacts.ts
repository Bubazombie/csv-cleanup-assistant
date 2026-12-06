const EMAIL_PATTERN =
  /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,}$/;

const PHONE_CHARACTERS = /^\+?[\d\s().-]+$/;
const PHONE_SEPARATORS = /[\s().-]/;
const MIN_PHONE_DIGITS = 7;
const MAX_PHONE_DIGITS = 15;

export function isValidEmail(text: string): boolean {
  return EMAIL_PATTERN.test(text) && !text.includes("..");
}

export function digitsOf(text: string): string {
  return text.replace(/\D/g, "");
}

/**
 * How the phone-format rule reads values in a phone column, plain digit strings included. The
 * formula rule reads values the same way, so a value one rule accepts as a phone number the
 * other does not flag as a formula.
 */
export const PHONE_COLUMN_PARSING = { allowPlainDigits: true } as const;

/** Plain digit strings count only when the column is known to hold phone numbers. */
export function looksLikePhone(
  text: string,
  options: { allowPlainDigits: boolean },
): boolean {
  const digitCount = digitsOf(text).length;
  const hasPhoneShape =
    text.startsWith("+") ||
    PHONE_SEPARATORS.test(text) ||
    options.allowPlainDigits;
  return (
    PHONE_CHARACTERS.test(text) &&
    hasPhoneShape &&
    digitCount >= MIN_PHONE_DIGITS &&
    digitCount <= MAX_PHONE_DIGITS
  );
}

/** Replaces every digit with N, so (303) 555-0100 becomes (NNN) NNN-NNNN. */
export function digitMask(text: string): string {
  return text.replace(/\d/g, "N");
}

/** Fills a digit mask, or returns null when the digit count does not fit it. */
export function fillDigitMask(digits: string, mask: string): string | null {
  const slots = mask.split("N").length - 1;
  if (digits.length !== slots) return null;
  let next = 0;
  return mask.replace(/N/g, () => digits.charAt(next++));
}
