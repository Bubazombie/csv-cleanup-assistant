// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { buildConsistencyInput } from "@/core/analysis/consistency";
import { buildDerivationsInput } from "@/core/analysis/derivations";
import { buildDuplicatesInput } from "@/core/analysis/duplicates";
import { withoutRedundant } from "@/core/analysis/merge";
import {
  ANALYSIS_TASKS,
  convertFindings,
  type AnalysisTask,
  type TaskInput,
} from "@/core/analysis/tasks";
import { buildValidationsInput } from "@/core/analysis/validations";
import { ANALYSIS_CONFIG } from "@/core/config";
import { runRules } from "@/core/detectors/run-rules";
import { type Dataset } from "@/core/model/dataset";
import { type Issue } from "@/core/model/issue";
import { findNearDuplicates } from "@/core/near-duplicates/find-near-duplicates";
import { parseCsv } from "@/core/parse/parse-csv";
import {
  LISTINGS_MANIFEST,
  SAMPLE_PATH,
} from "@/core/samples/listings-manifest";

import { createFakeModel } from "./fake-adapter";
import { type ModelResult } from "./port";

const TODAY = "2026-12-06";
const model = createFakeModel();
const signal = new AbortController().signal;

function loadSample(): Dataset {
  const parsed = parseCsv(readFileSync(SAMPLE_PATH, "utf8"));
  if (!parsed.ok) throw new Error("The sample did not parse");
  return parsed.value.dataset;
}

async function answer<T extends AnalysisTask>(task: T, input: TaskInput<T>) {
  const call: (
    input: TaskInput<T>,
    signal: AbortSignal,
  ) => Promise<ModelResult<T>> = model[task];
  const result = await call(input, signal);
  if (!result.ok) throw new Error(`The fake failed on ${task}`);
  return result.value;
}

describe("the fake model", () => {
  it("answers deterministically and reports no token usage", async () => {
    const input = {
      columns: [
        {
          name: "status",
          values: [
            { value: "Active", count: 3 },
            { value: "ACT", count: 1 },
          ],
        },
      ],
    };
    const first = await answer("consistency", input);
    expect(await answer("consistency", input)).toEqual(first);
    expect(first.usage).toEqual({ inputTokens: 0, outputTokens: 0 });
    expect(first.findings.groups).toEqual([
      expect.objectContaining({ canonical: "Active", variants: ["ACT"] }),
    ]);
  });

  it("groups values only when the canonical spelling is in the column", async () => {
    const { findings } = await answer("consistency", {
      columns: [
        {
          name: "city",
          values: [
            { value: "Ft Collins", count: 1 },
            { value: "Denver", count: 4 },
          ],
        },
      ],
    });
    expect(findings.groups).toEqual([]);
  });

  it("judges pairs by matching values, then keeps the more complete and more recent row", async () => {
    const { findings } = await answer("duplicates", {
      columns: ["address", "beds", "listed", "agent"],
      pairs: [
        {
          rows: [
            { rowId: "r1", values: ["12 Oak St", "3", "2025-01-02", "Kim"] },
            {
              rowId: "r7",
              values: ["12 Oak Street", "3", "2025-03-04", "Kim"],
            },
          ],
        },
        {
          rows: [
            { rowId: "r2", values: ["5 Elm Rd", "2", "2025-01-02", ""] },
            { rowId: "r8", values: ["5 Elm Road", "2", "2025-01-02", "Lee"] },
          ],
        },
        {
          rows: [
            { rowId: "r3", values: ["9 Ash Ln", "4", "2025-05-05", "Kim"] },
            { rowId: "r9", values: ["90 Ash Ln", "2", "2025-05-05", "Kim"] },
          ],
        },
      ],
    });
    expect(
      findings.judgements.map(({ sameRecord, keepRowId }) => [
        sameRecord,
        keepRowId,
      ]),
    ).toEqual([
      [true, "r7"],
      [true, "r8"],
      [false, "r3"],
    ]);
  });

  it("proposes derivations and validations only for columns that were sent", async () => {
    const derivations = await answer("derivations", {
      columns: [],
      columnsWithMissingValues: ["price_per_sqft"],
    });
    expect(derivations.findings.derivations).toEqual([]);

    const validations = await answer("validations", {
      today: TODAY,
      columns: [],
    });
    expect(validations.findings.rules).toEqual([]);
  });
});

describe("the rules plus the fake model on the listings sample", async () => {
  const dataset = loadSample();
  const { profiles, issues: ruleIssues } = runRules(dataset);
  const context = { dataset, profiles, config: ANALYSIS_CONFIG };
  const inputs: { [T in AnalysisTask]: TaskInput<T> } = {
    consistency: buildConsistencyInput(dataset, profiles, ANALYSIS_CONFIG),
    duplicates: buildDuplicatesInput(dataset, findNearDuplicates(dataset)),
    derivations: buildDerivationsInput(dataset, profiles),
    validations: buildValidationsInput(dataset, profiles, TODAY),
  };

  async function convertedTask<T extends AnalysisTask>(task: T) {
    const input: TaskInput<T> = inputs[task];
    const { findings } = await answer(task, input);
    return convertFindings(task, context, input, findings);
  }

  const converted: Issue[] = [];
  let dropped = 0;
  let unreliable = 0;
  for (const task of ANALYSIS_TASKS) {
    const conversion = await convertedTask(task);
    converted.push(...conversion.issues);
    dropped += conversion.dropped;
    unreliable += conversion.unreliable;
  }
  const merged = withoutRedundant(ruleIssues, converted);
  const redundantIssues = converted.filter(
    (issue) => !merged.issues.includes(issue),
  );

  const lineOf = (rowId: string) =>
    dataset.rows.find((row) => row.id === rowId)?.line;
  const columnOf = (issue: Issue) =>
    dataset.columns.find((column) => column.id === issue.cells[0]?.columnId)
      ?.name ?? null;
  const summarize = (issue: Issue) => {
    const change = issue.suggestion?.change;
    return {
      line:
        change?.type === "delete-row"
          ? lineOf(change.rowId)
          : lineOf(issue.rowIds[0] ?? "r0"),
      column: columnOf(issue),
      detector: issue.detector,
      fix:
        change === undefined
          ? null
          : change.type === "delete-row"
            ? "delete-row"
            : change.to,
    };
  };

  it("keeps every finding within the contract", () => {
    expect({ dropped, unreliable }).toEqual({ dropped: 0, unreliable: 0 });
  });

  it("produces every model-level planted problem, kept or counted as redundant as planned", () => {
    const expected = (redundant: boolean) =>
      LISTINGS_MANIFEST.flatMap((problem) =>
        problem.handledBy === "model" &&
        problem.detector !== null &&
        problem.redundant === redundant
          ? [
              {
                line: problem.deletes ?? problem.line,
                column: problem.column,
                detector: problem.detector,
                fix: problem.fix,
              },
            ]
          : [],
      );
    const sorted = <T extends { line?: number }>(items: T[]) =>
      [...items].sort((a, b) => (a.line ?? 0) - (b.line ?? 0));

    expect(sorted(merged.issues.map(summarize))).toEqual(
      sorted(expected(false)),
    );
    expect(
      redundantIssues
        .map(summarize)
        .filter((issue) =>
          expected(true).some((planted) => planted.line === issue.line),
        ),
    ).toEqual(expected(true));
  });

  it("leaves missing values that nothing in the row determines to the rules", () => {
    const leftFlagged = LISTINGS_MANIFEST.filter(
      (problem) => problem.handledBy === "model" && problem.detector === null,
    );
    expect(leftFlagged).toHaveLength(2);
    for (const problem of leftFlagged) {
      expect(
        converted
          .map(summarize)
          .filter(
            (issue) =>
              issue.line === problem.line && issue.column === problem.column,
          ),
      ).toEqual([]);
    }
  });

  it("raises nothing, kept or redundant, on rows without planted problems", () => {
    const plantedLines = new Set(
      LISTINGS_MANIFEST.flatMap((problem) => [
        problem.line,
        ...(problem.handledBy === "model" && problem.pairedWith !== undefined
          ? [problem.pairedWith]
          : []),
      ]),
    );
    const linesTouched = converted.flatMap((issue) => issue.rowIds.map(lineOf));
    expect(
      linesTouched.filter(
        (line) => line === undefined || !plantedLines.has(line),
      ),
    ).toEqual([]);
  });
});
