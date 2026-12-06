import { type Row } from "../model/dataset";
import { issueIdFor, suggestionIdFor } from "../model/ids";
import { type Issue } from "../model/issue";
import { type Detector } from "./detector";

const DETECTOR = "exact-duplicate";

/** Rows whose values are identical as written. The first copy is kept, so its later copies are the issues. */
export const exactDuplicates: Detector = {
  name: DETECTOR,
  detect: ({ dataset }) => {
    const firstCopies = new Map<string, Row>();
    return dataset.rows.flatMap((row) => {
      const key = JSON.stringify(row.values);
      const first = firstCopies.get(key);
      if (first === undefined) {
        firstCopies.set(key, row);
        return [];
      }
      return [duplicateIssue(row, first)];
    });
  },
};

function duplicateIssue(row: Row, first: Row): Issue {
  const id = issueIdFor(DETECTOR, [row.id]);
  return {
    id,
    kind: "duplicate",
    detector: DETECTOR,
    source: "rule",
    confidence: 1,
    message: `Row ${row.line} is an exact copy of row ${first.line}.`,
    rowIds: [row.id, first.id],
    cells: [],
    suggestion: {
      id: suggestionIdFor(id),
      change: { type: "delete-row", rowId: row.id },
      rationale: `Keeps the first copy, row ${first.line}, and deletes this one.`,
      source: "rule",
      confidence: 1,
    },
  };
}
