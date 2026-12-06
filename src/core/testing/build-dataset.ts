import { type Dataset, type Row } from "../model/dataset";
import { columnIdAt, rowIdAt } from "../model/ids";

/** Builds a Dataset for tests, numbering lines as in a file with no blank or multi-line rows. */
export function buildDataset(
  headers: readonly string[],
  rows: readonly (readonly string[])[],
): Dataset {
  return {
    columns: headers.map((header, index) => ({
      id: columnIdAt(index),
      index,
      header,
      name: header,
    })),
    rows: rows.map((values, index) => ({
      id: rowIdAt(index),
      index,
      line: index + 2,
      values: [...values],
    })),
  };
}

/** Deep-freezes a value so any mutation in the code under test throws. */
export function deepFreeze<T>(value: T): T {
  if (typeof value === "object" && value !== null) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

/** Returns a row by position, failing the test loudly when it does not exist. */
export function rowAt(dataset: Dataset, index: number): Row {
  const row = dataset.rows[index];
  if (row === undefined) {
    throw new RangeError(`The dataset has no row at index ${index}`);
  }
  return row;
}
