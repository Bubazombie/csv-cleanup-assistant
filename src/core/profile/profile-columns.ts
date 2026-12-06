import { type AnalysisConfig } from "../config";
import { cellValue, type Column, type Dataset } from "../model/dataset";
import {
  classifyValue,
  type HeaderHint,
  type ValueClass,
  type ValueType,
} from "../values/classify";
import {
  readDate,
  toDayNumber,
  toIsoDate,
  type DateOrder,
} from "../values/dates";
import { missingKind } from "../values/missing";
import { parseNumber } from "../values/numbers";
import {
  NUMERIC_COLUMN_TYPES,
  type ColumnProfile,
  type ColumnType,
} from "./column-profile";
import { countOccurrences, summarize } from "./statistics";

/** Typed column types from the most specific to the least; earlier types win ties. */
const TYPED_COLUMN_TYPES = [
  "boolean",
  "email",
  "url",
  "phone",
  "postal-code",
  "date",
  "percentage",
  "currency",
  "integer",
  "decimal",
  "identifier",
] as const satisfies readonly (ColumnType & ValueType)[];

export function profileColumns(
  dataset: Dataset,
  config: AnalysisConfig,
): ColumnProfile[] {
  return dataset.columns.map((column) =>
    profileColumn(dataset, column, config),
  );
}

export function headerHint(name: string, config: AnalysisConfig): HeaderHint {
  const hints = config.profile.headerHints;
  if (hints.phone.test(name)) return "phone";
  if (hints.postalCode.test(name)) return "postal-code";
  if (hints.identifier.test(name)) return "identifier";
  return null;
}

export function valueMatchesType(
  valueType: ValueType,
  columnType: ColumnType,
): boolean {
  if (valueType === columnType) return true;
  if (columnType === "decimal") return valueType === "integer";
  return (
    valueType === "text" &&
    (columnType === "categorical" || columnType === "text")
  );
}

/** The column order of numeric dates, settled only when the unambiguous dates agree. */
export function settleDateOrder(texts: readonly string[]): DateOrder | null {
  const evidence = new Set(
    texts.flatMap((text) => {
      const reading = readDate(text, null);
      return reading?.status === "resolved" && reading.evidence !== null
        ? [reading.evidence]
        : [];
    }),
  );
  const [order] = evidence;
  return evidence.size === 1 && order !== undefined ? order : null;
}

function profileColumn(
  dataset: Dataset,
  column: Column,
  config: AnalysisConfig,
): ColumnProfile {
  const values = dataset.rows.map((row) => cellValue(row, column.index));
  const present = values.filter(
    (value) => missingKind(value, config.missing.placeholderTokens) === null,
  );
  const texts = present.map((value) => value.trim());
  const hint = headerHint(column.name, config);
  const dateOrder = settleDateOrder(texts);
  const classified = texts.map((text) => ({
    text,
    valueClass: classifyValue(text, hint, dateOrder),
  }));
  const classes = classified.map(({ valueClass }) => valueClass);
  const distinctCount = new Set(present).size;
  const { type, share } = inferType(classes, distinctCount, config);
  const formats = formatsOf(classified, type);

  return {
    columnId: column.id,
    inferredType: type,
    matchShare: share,
    valueCount: present.length,
    missingCount: values.length - present.length,
    distinctCount,
    topValues: countOccurrences(present).slice(0, config.profile.topValueCount),
    numericSummary: NUMERIC_COLUMN_TYPES.includes(type)
      ? summarize(numbersIn(texts))
      : null,
    dateSummary: type === "date" ? dateSummary(texts, dateOrder) : null,
    formats,
    dominantFormat: formats[0]?.format ?? null,
    dateOrder: type === "date" ? dateOrder : null,
  };
}

function inferType(
  classes: readonly ValueClass[],
  distinctCount: number,
  config: AnalysisConfig,
): { type: ColumnType; share: number } {
  const total = classes.length;
  if (total === 0) return { type: "text", share: 0 };
  const shareOf = (type: ColumnType) =>
    classes.filter((valueClass) => valueMatchesType(valueClass.type, type))
      .length / total;

  const best = TYPED_COLUMN_TYPES.map((type) => ({
    type,
    share: shareOf(type),
  })).reduce((top, candidate) =>
    candidate.share > top.share ? candidate : top,
  );
  if (best.share >= config.profile.minTypeShare) return best;

  const isCategorical =
    distinctCount <= config.profile.categoricalMaxDistinct &&
    distinctCount / total <= config.profile.categoricalMaxDistinctRatio;
  const type = isCategorical ? "categorical" : "text";
  return { type, share: shareOf(type) };
}

/** Formats of the values that match the type, most frequent first, each with its first value. */
function formatsOf(
  classified: readonly { text: string; valueClass: ValueClass }[],
  type: ColumnType,
): ColumnProfile["formats"] {
  const byFormat = new Map<
    string,
    { format: string; count: number; example: string }
  >();
  for (const { text, valueClass } of classified) {
    const { format } = valueClass;
    if (format === null || !valueMatchesType(valueClass.type, type)) continue;
    const entry = byFormat.get(format);
    if (entry === undefined)
      byFormat.set(format, { format, count: 1, example: text });
    else entry.count += 1;
  }
  return [...byFormat.values()].sort((a, b) => b.count - a.count);
}

function numbersIn(texts: readonly string[]): number[] {
  return texts.flatMap((text) => {
    const number = parseNumber(text);
    return number === null ? [] : [number.value];
  });
}

function dateSummary(
  texts: readonly string[],
  order: DateOrder | null,
): ColumnProfile["dateSummary"] {
  const days = texts.flatMap((text) => {
    const reading = readDate(text, order);
    return reading?.status === "resolved" ? [toDayNumber(reading.date)] : [];
  });
  const summary = summarize(days);
  return summary === null
    ? null
    : {
        min: toIsoDate(summary.min),
        q1: toIsoDate(summary.q1),
        median: toIsoDate(summary.median),
        q3: toIsoDate(summary.q3),
        max: toIsoDate(summary.max),
      };
}
