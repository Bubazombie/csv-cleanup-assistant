import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { runRules } from "../detectors/run-rules";
import { toCsv } from "../export/csv";
import { type Dataset } from "../model/dataset";
import { type Issue } from "../model/issue";
import { findNearDuplicates } from "../near-duplicates/find-near-duplicates";
import { parseCsv } from "../parse/parse-csv";
import { applyReview } from "../review/apply-review";
import { findSuggestionConflicts } from "../review/conflicts";
import { LISTINGS_MANIFEST, SAMPLE_PATH } from "./listings-manifest";

function parseSample(text: string): Dataset {
  const result = parseCsv(text);
  if (!result.ok)
    throw new Error(`The sample did not parse: ${result.error.kind}`);
  expect(result.value.issues).toEqual([]);
  expect(result.value.warnings).toEqual([]);
  return result.value.dataset;
}

/** Describes an issue in the manifest's terms: line, column name, detector, kind and fix. */
function describeIssue(dataset: Dataset, issue: Issue) {
  const row = dataset.rows.find(
    (candidate) => candidate.id === issue.rowIds[0],
  );
  const columnId = issue.cells[0]?.columnId;
  const change = issue.suggestion?.change;
  return {
    line: row?.line,
    column:
      dataset.columns.find((column) => column.id === columnId)?.name ?? null,
    detector: issue.detector,
    kind: issue.kind,
    fix:
      change === undefined
        ? null
        : change.type === "delete-row"
          ? "delete-row"
          : change.to,
  };
}

const ruleProblems = LISTINGS_MANIFEST.flatMap((problem) =>
  problem.handledBy === "rules"
    ? [
        {
          line: problem.line,
          column: problem.column,
          detector: problem.detector,
          kind: problem.kind,
          fix: problem.fix,
        },
      ]
    : [],
);

describe("the listings sample", () => {
  const dataset = parseSample(readFileSync(SAMPLE_PATH, "utf8"));
  const { issues } = runRules(dataset);
  const found = issues.map((issue) => describeIssue(dataset, issue));

  it("has about 80 listings in 17 columns", () => {
    expect(dataset.rows).toHaveLength(80);
    expect(dataset.columns.map((column) => column.name)).toEqual([
      "listing_id",
      "mls_number",
      "address",
      "city",
      "state",
      "zip",
      "list_price",
      "bedrooms",
      "bathrooms",
      "sqft",
      "price_per_sqft",
      "year_built",
      "status",
      "list_date",
      "listing_agent",
      "agent_email",
      "agent_phone",
    ]);
  });

  it("lets the rules find exactly the rule-level problems, with the planned fixes", () => {
    expect(found).toEqual(ruleProblems);
  });

  it("raises no issues on rows without planted problems", () => {
    const plantedLines = new Set(
      LISTINGS_MANIFEST.map((problem) => problem.line),
    );
    const cleanLines = dataset.rows
      .map((row) => row.line)
      .filter((line) => !plantedLines.has(line));

    expect(cleanLines).toHaveLength(38);
    expect(
      found.filter(
        (issue) => issue.line !== undefined && cleanLines.includes(issue.line),
      ),
    ).toEqual([]);
  });

  it("offers the near duplicates the model has to judge as candidates", () => {
    const lineOf = (rowId: string) =>
      dataset.rows.find((row) => row.id === rowId)?.line;
    const candidates = findNearDuplicates(dataset).map((pair) =>
      pair.rowIds.map(lineOf),
    );
    const planted = LISTINGS_MANIFEST.flatMap((problem) =>
      problem.handledBy === "model" && problem.pairedWith !== undefined
        ? [[problem.pairedWith, problem.line]]
        : [],
    );

    expect(planted).toHaveLength(2);
    expect(candidates).toEqual(expect.arrayContaining(planted));
  });

  it("produces suggestions that never conflict and leave only flags once all are accepted", () => {
    expect(findSuggestionConflicts(issues)).toEqual([]);

    const decisions = issues.flatMap((issue) =>
      issue.suggestion === null
        ? []
        : [{ suggestionId: issue.suggestion.id, status: "accepted" as const }],
    );
    const outcome = applyReview(dataset, issues, decisions, []);
    expect(outcome.skipped).toEqual([]);
    expect(outcome.dataset.rows).toHaveLength(78);

    const cleaned = parseSample(toCsv(outcome.dataset));
    expect(
      runRules(cleaned).issues.filter((issue) => issue.suggestion !== null),
    ).toEqual([]);
  });
});
