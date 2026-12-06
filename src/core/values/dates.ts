export type CalendarDate = {
  readonly year: number;
  readonly month: number;
  readonly day: number;
};

export type DateOrder = "month-first" | "day-first";

/**
 * A date read from text. A numeric date such as 03/04/2025 that is valid in both orders stays
 * ambiguous unless the column's order is known.
 */
export type DateReading =
  | {
      readonly status: "resolved";
      readonly date: CalendarDate;
      readonly format: string;
      /** The order this value proves on its own, such as 15/03/2025 proving day-first. */
      readonly evidence: DateOrder | null;
      /** The column order used to read a value that is ambiguous on its own. */
      readonly columnOrder: DateOrder | null;
    }
  | {
      readonly status: "ambiguous";
      readonly format: string;
      readonly asMonthFirst: CalendarDate;
      readonly asDayFirst: CalendarDate;
    };

const MONTHS = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
];

const ISO_PATTERN = /^(\d{4})-(\d{1,2})-(\d{1,2})$/;
const YEAR_FIRST_PATTERN = /^(\d{4})([/.])(\d{1,2})\2(\d{1,2})$/;
const NUMERIC_PATTERN = /^(\d{1,2})([/.-])(\d{1,2})\2(\d{4})$/;
const MONTH_NAME_FIRST_PATTERN = /^([A-Za-z]+)\.?\s+(\d{1,2}),?\s+(\d{4})$/;
const DAY_FIRST_MONTH_NAME_PATTERN = /^(\d{1,2})\s+([A-Za-z]+)\.?,?\s+(\d{4})$/;

export function readDate(
  text: string,
  order: DateOrder | null,
): DateReading | null {
  const iso = ISO_PATTERN.exec(text);
  if (iso !== null)
    return resolved(toDate(iso[1], iso[2], iso[3]), "YYYY-MM-DD");

  const yearFirst = YEAR_FIRST_PATTERN.exec(text);
  if (yearFirst !== null) {
    const separator = yearFirst[2] ?? "/";
    return resolved(
      toDate(yearFirst[1], yearFirst[3], yearFirst[4]),
      `YYYY${separator}MM${separator}DD`,
    );
  }

  const numeric = NUMERIC_PATTERN.exec(text);
  if (numeric !== null) return readNumericDate(numeric, order);

  const monthNameFirst = MONTH_NAME_FIRST_PATTERN.exec(text);
  if (monthNameFirst !== null) {
    return resolved(
      toDate(
        monthNameFirst[3],
        monthNumber(monthNameFirst[1]),
        monthNameFirst[2],
      ),
      "Month D, YYYY",
    );
  }

  const dayFirstMonthName = DAY_FIRST_MONTH_NAME_PATTERN.exec(text);
  if (dayFirstMonthName !== null) {
    return resolved(
      toDate(
        dayFirstMonthName[3],
        monthNumber(dayFirstMonthName[2]),
        dayFirstMonthName[1],
      ),
      "D Month YYYY",
    );
  }
  return null;
}

function readNumericDate(
  match: RegExpExecArray,
  order: DateOrder | null,
): DateReading | null {
  const [, first = "", separator = "/", second = "", year = ""] = match;
  const monthFirst = toDate(year, first, second);
  const dayFirst = toDate(year, second, first);
  const monthFirstLabel = `MM${separator}DD${separator}YYYY`;
  const dayFirstLabel = `DD${separator}MM${separator}YYYY`;

  if (monthFirst !== null && dayFirst !== null) {
    const columnOrder = first === second ? null : order;
    if (order === "month-first") {
      return resolved(monthFirst, monthFirstLabel, null, columnOrder);
    }
    if (order === "day-first") {
      return resolved(dayFirst, dayFirstLabel, null, columnOrder);
    }
    const bothLabels = `${monthFirstLabel} or ${dayFirstLabel}`;
    if (first === second) return resolved(monthFirst, bothLabels);
    return {
      status: "ambiguous",
      format: bothLabels,
      asMonthFirst: monthFirst,
      asDayFirst: dayFirst,
    };
  }
  if (monthFirst !== null)
    return resolved(monthFirst, monthFirstLabel, "month-first");
  if (dayFirst !== null) return resolved(dayFirst, dayFirstLabel, "day-first");
  return null;
}

function resolved(
  date: CalendarDate | null,
  format: string,
  evidence: DateOrder | null = null,
  columnOrder: DateOrder | null = null,
): DateReading | null {
  return date === null
    ? null
    : { status: "resolved", date, format, evidence, columnOrder };
}

function monthNumber(name: string | undefined): string | undefined {
  const lower = (name ?? "").toLowerCase();
  if (lower.length < 3) return undefined;
  const index = MONTHS.findIndex(
    (month) =>
      month === lower || (month.startsWith(lower) && lower.length <= 4),
  );
  return index < 0 ? undefined : String(index + 1);
}

function toDate(
  year?: string,
  month?: string,
  day?: string,
): CalendarDate | null {
  const date = { year: Number(year), month: Number(month), day: Number(day) };
  return isValidDate(date) ? date : null;
}

export function isValidDate({ year, month, day }: CalendarDate): boolean {
  return (
    Number.isInteger(year) &&
    year >= 1000 &&
    year <= 9999 &&
    Number.isInteger(month) &&
    month >= 1 &&
    month <= 12 &&
    Number.isInteger(day) &&
    day >= 1 &&
    day <= daysInMonth(year, month)
  );
}

function daysInMonth(year: number, month: number): number {
  const isLeapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  return (
    [31, isLeapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][
      month - 1
    ] ?? 0
  );
}

const RENDERABLE_FORMAT =
  /^(?:YYYY([-/.])MM\1DD|MM([-/.])DD\2YYYY|DD([-/.])MM\3YYYY)$/;

/** Writes a date in a numeric format label, or returns null for labels it cannot write. */
export function renderDate(date: CalendarDate, format: string): string | null {
  if (!RENDERABLE_FORMAT.test(format)) return null;
  return format
    .replace("YYYY", String(date.year))
    .replace("MM", String(date.month).padStart(2, "0"))
    .replace("DD", String(date.day).padStart(2, "0"));
}

export function toDayNumber({ year, month, day }: CalendarDate): number {
  return Date.UTC(year, month - 1, day) / 86_400_000;
}

export function toIsoDate(dayNumber: number): string {
  return new Date(Math.floor(dayNumber) * 86_400_000)
    .toISOString()
    .slice(0, 10);
}

export function formatIsoDate({ year, month, day }: CalendarDate): string {
  return [
    String(year),
    String(month).padStart(2, "0"),
    String(day).padStart(2, "0"),
  ].join("-");
}
