import * as z from "zod";

import { ANALYSIS_CONFIG, type AnalysisConfig } from "../config";
import {
  ColumnIdSchema,
  RowIdSchema,
  cellValue,
  type Column,
  type Dataset,
  type Row,
} from "../model/dataset";
import { missingKind } from "../values/missing";
import { parseNumber } from "../values/numbers";
import { fingerprint, normalizeWhitespace } from "../values/text";

/** A candidate pair for the model to judge; exact duplicates are left to the rules. */
export const NearDuplicatePairSchema = z.object({
  rowIds: z.tuple([RowIdSchema, RowIdSchema]),
  /** Mean similarity over the columns where either row has a value, from 0 to 1. */
  score: z.number().min(0).max(1),
  matchingColumnIds: z.array(ColumnIdSchema),
});

export type NearDuplicatePair = z.infer<typeof NearDuplicatePairSchema>;

type Comparable = { key: string; text: string; number: number | null };
type Entry = { row: Row; values: (Comparable | null)[] };

/**
 * Returns the most similar pairs of rows that are not exact copies. Rows are compared only
 * when they share a normalized value in a high-cardinality column (blocking), which keeps the
 * work near-linear at the row limit.
 */
export function findNearDuplicates(
  dataset: Dataset,
  config: AnalysisConfig = ANALYSIS_CONFIG,
): NearDuplicatePair[] {
  const settings = config.nearDuplicates;
  const entries: Entry[] = dataset.rows.map((row) => ({
    row,
    values: dataset.columns.map((column) =>
      comparable(
        cellValue(row, column.index),
        config.missing.placeholderTokens,
      ),
    ),
  }));

  const candidates = new Map<string, [Entry, Entry]>();
  for (const column of dataset.columns) {
    const blocks = blocksOf(entries, column);
    if (!isDistinctEnough(blocks, settings.blockingMinDistinctRatio)) continue;
    for (const block of blocks.values()) {
      if (block.length > settings.maxBlockSize) continue;
      block.forEach((first, position) => {
        for (const second of block.slice(position + 1)) {
          candidates.set(`${first.row.index}:${second.row.index}`, [
            first,
            second,
          ]);
        }
      });
    }
  }

  return [...candidates.values()]
    .filter(
      ([first, second]) =>
        JSON.stringify(first.row.values) !== JSON.stringify(second.row.values),
    )
    .map(([first, second]) => ({
      first,
      second,
      ...compareRows(first, second, dataset.columns),
    }))
    .filter(({ score }) => score >= settings.minScore)
    .sort(
      (a, b) =>
        b.score - a.score ||
        a.first.row.index - b.first.row.index ||
        a.second.row.index - b.second.row.index,
    )
    .slice(0, settings.maxPairs)
    .map(({ first, second, score, matchingColumnIds }) => ({
      rowIds: [first.row.id, second.row.id],
      score,
      matchingColumnIds,
    }));
}

function comparable(
  value: string,
  placeholderTokens: readonly string[],
): Comparable | null {
  if (missingKind(value, placeholderTokens) !== null) return null;
  const text = normalizeWhitespace(value).toLowerCase();
  return {
    key: fingerprint(text),
    text,
    number: parseNumber(text)?.value ?? null,
  };
}

function blocksOf(
  entries: readonly Entry[],
  column: Column,
): Map<string, Entry[]> {
  const blocks = new Map<string, Entry[]>();
  for (const entry of entries) {
    const value = at(entry.values, column.index);
    if (value === null || value.key === "") continue;
    blocks.set(value.key, [...(blocks.get(value.key) ?? []), entry]);
  }
  return blocks;
}

/** Shared values in low-cardinality columns, such as a city, say little about duplication. */
function isDistinctEnough(
  blocks: Map<string, Entry[]>,
  minRatio: number,
): boolean {
  const valueCount = [...blocks.values()].reduce(
    (sum, block) => sum + block.length,
    0,
  );
  return valueCount > 1 && blocks.size / valueCount >= minRatio;
}

function compareRows(
  first: Entry,
  second: Entry,
  columns: readonly Column[],
): { score: number; matchingColumnIds: Column["id"][] } {
  const similarities = columns.flatMap((column) => {
    const a = at(first.values, column.index);
    const b = at(second.values, column.index);
    if (a === null && b === null) return [];
    return [
      {
        columnId: column.id,
        similarity: a === null || b === null ? 0 : valueSimilarity(a, b),
      },
    ];
  });
  const total = similarities.reduce(
    (sum, { similarity }) => sum + similarity,
    0,
  );
  return {
    score:
      similarities.length === 0
        ? 0
        : Math.round((total / similarities.length) * 1000) / 1000,
    matchingColumnIds: similarities
      .filter(({ similarity }) => similarity === 1)
      .map(({ columnId }) => columnId),
  };
}

function valueSimilarity(a: Comparable, b: Comparable): number {
  if (a.key === b.key) return 1;
  if (a.number !== null && b.number !== null)
    return a.number === b.number ? 1 : 0;
  return diceCoefficient(a.text, b.text);
}

/** Overlap of character pairs, which tolerates abbreviations such as St and Street. */
export function diceCoefficient(a: string, b: string): number {
  const first = bigrams(a);
  const second = bigrams(b);
  const total = a.length - 1 + (b.length - 1);
  if (first.size === 0 || second.size === 0) return a === b ? 1 : 0;
  let shared = 0;
  for (const [pair, count] of first)
    shared += Math.min(count, second.get(pair) ?? 0);
  return (2 * shared) / total;
}

function bigrams(text: string): Map<string, number> {
  const counts = new Map<string, number>();
  for (let index = 0; index < text.length - 1; index += 1) {
    const pair = text.slice(index, index + 2);
    counts.set(pair, (counts.get(pair) ?? 0) + 1);
  }
  return counts;
}

/** Entry values are built from the dataset's columns, so every column index exists. */
function at<T>(items: readonly T[], index: number): T {
  const item = items[index];
  if (item === undefined) throw new RangeError(`No item at index ${index}`);
  return item;
}
