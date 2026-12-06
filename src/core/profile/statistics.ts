export type Summary = {
  readonly min: number;
  readonly q1: number;
  readonly median: number;
  readonly q3: number;
  readonly max: number;
};

export function summarize(values: readonly number[]): Summary | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return {
    min: valueAt(sorted, 0),
    q1: quantile(sorted, 0.25),
    median: quantile(sorted, 0.5),
    q3: quantile(sorted, 0.75),
    max: valueAt(sorted, sorted.length - 1),
  };
}

/** Linear interpolation between closest ranks, the default in R and NumPy. */
export function quantile(
  sorted: readonly number[],
  probability: number,
): number {
  const position = (sorted.length - 1) * probability;
  const lower = Math.floor(position);
  const upper = Math.ceil(position);
  const lowerValue = valueAt(sorted, lower);
  return (
    lowerValue + (valueAt(sorted, upper) - lowerValue) * (position - lower)
  );
}

function valueAt(sorted: readonly number[], index: number): number {
  const value = sorted[index];
  if (value === undefined) {
    throw new RangeError(`No value at index ${index} of ${sorted.length}`);
  }
  return value;
}

/** Counts values, ordered by count and then by first appearance. */
export function countOccurrences(
  values: readonly string[],
): { value: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts]
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => b.count - a.count);
}
