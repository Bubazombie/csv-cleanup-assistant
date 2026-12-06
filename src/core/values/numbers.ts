export type CurrencySymbol = "$" | "€" | "£";

export type ParsedNumber = {
  readonly value: number;
  readonly negative: boolean;
  readonly symbol: CurrencySymbol | null;
  readonly grouped: boolean;
  readonly percent: boolean;
  /** Integer digits as written, without grouping separators. */
  readonly integerDigits: string;
  /** Fraction digits as written, empty when there is no decimal point. */
  readonly fraction: string;
};

/** How a number is presented; decimals are not part of it, so 2 and 2.5 share a format. */
export type NumberFormat = {
  readonly symbol: CurrencySymbol | null;
  readonly grouped: boolean;
  readonly percent: boolean;
};

const NUMBER_PATTERN =
  /^([+-]?)([$€£]?)([+-]?)(\d{1,3}(?:,\d{3})+|\d*)(?:\.(\d+))?(%?)$/u;

/** Reads numbers written with an optional sign, currency symbol, thousands commas or percent sign. */
export function parseNumber(text: string): ParsedNumber | null {
  const match = NUMBER_PATTERN.exec(text);
  if (match === null) return null;
  const [
    ,
    leadingSign = "",
    symbol = "",
    innerSign = "",
    integerPart = "",
    fraction = "",
    percent = "",
  ] = match;
  const sign = leadingSign || innerSign;
  const hasDigits = integerPart !== "" || fraction !== "";
  const hasTwoSigns = leadingSign !== "" && innerSign !== "";
  const hasSymbolAndPercent = symbol !== "" && percent !== "";
  const hasInnerSignWithoutSymbol = innerSign !== "" && symbol === "";
  if (
    !hasDigits ||
    hasTwoSigns ||
    hasSymbolAndPercent ||
    hasInnerSignWithoutSymbol
  )
    return null;

  const integerDigits = integerPart.replaceAll(",", "");
  const magnitude = Number(`${integerDigits || "0"}.${fraction || "0"}`);
  return {
    value: sign === "-" ? -magnitude : magnitude,
    negative: sign === "-",
    symbol: symbol === "" ? null : (symbol as CurrencySymbol),
    grouped: integerPart.includes(","),
    percent: percent !== "",
    integerDigits,
    fraction,
  };
}

export function numberFormatOf(number: ParsedNumber): NumberFormat {
  return {
    symbol: number.symbol,
    grouped: number.grouped,
    percent: number.percent,
  };
}

/** A spreadsheet-style label such as `0`, `#,##0`, `$#,##0` or `0%`. */
export function numberFormatLabel(format: NumberFormat): string {
  return `${format.symbol ?? ""}${format.grouped ? "#,##0" : "0"}${format.percent ? "%" : ""}`;
}

export function parseNumberFormatLabel(label: string): NumberFormat | null {
  const match = /^([$€£]?)(#,##0|0)(%?)$/u.exec(label);
  if (match === null) return null;
  const [, symbol = "", digits, percent] = match;
  return {
    symbol: symbol === "" ? null : (symbol as CurrencySymbol),
    grouped: digits === "#,##0",
    percent: percent === "%",
  };
}

/**
 * Writes a number in another format. Digits are kept as written; a fraction of only zeros is
 * dropped when asked, so 450,000.00 can become 450000 in a whole-number column.
 */
export function renderNumber(
  number: ParsedNumber,
  format: NumberFormat,
  options: { dropZeroFraction: boolean },
): string {
  const integerDigits = format.grouped
    ? groupThousands(number.integerDigits || "0")
    : number.integerDigits || "0";
  const keepFraction =
    number.fraction !== "" &&
    !(options.dropZeroFraction && /^0+$/.test(number.fraction));
  return [
    number.negative ? "-" : "",
    format.symbol ?? "",
    integerDigits,
    keepFraction ? `.${number.fraction}` : "",
    format.percent ? "%" : "",
  ].join("");
}

function groupThousands(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}
