import { describe, expect, it } from "vitest";

import { ANALYSIS_CONFIG } from "../config";
import { ANALYSIS_REQUEST_LIMITS } from "../limits";
import { analysisContext } from "../testing/analysis-context";
import {
  ConsistencyFindingsSchema,
  ConsistencyInputSchema,
  buildConsistencyInput,
  consistencyIssues,
  type ConsistencyFindings,
} from "./consistency";

const statuses = [
  "Active",
  "Active",
  "Sold",
  "ACT",
  "Sold",
  "Closed",
  "Active",
  "N/A",
  "Sold",
  "Active",
];
const context = analysisContext(
  ["status", "note"],
  statuses.map((status, index) => [status, `free text ${index}`]),
);
const input = buildConsistencyInput(
  context.dataset,
  context.profiles,
  ANALYSIS_CONFIG,
);

const group = (
  overrides: Partial<ConsistencyFindings["groups"][number]>,
): ConsistencyFindings["groups"][number] => ({
  column: "status",
  canonical: "Active",
  variants: ["ACT"],
  rationale: "ACT is the MLS abbreviation for Active.",
  confidence: 0.9,
  ...overrides,
});

describe("buildConsistencyInput", () => {
  it("sends each categorical column with its distinct values and counts, most frequent first", () => {
    expect(input).toEqual({
      columns: [
        {
          name: "status",
          values: [
            { value: "Active", count: 4 },
            { value: "Sold", count: 3 },
            { value: "ACT", count: 1 },
            { value: "Closed", count: 1 },
          ],
        },
      ],
    });
    expect(ConsistencyInputSchema.parse(input)).toEqual(input);
  });

  it("caps the values per column, leaves out long values and skips columns with one value", () => {
    const capped = buildConsistencyInput(
      context.dataset,
      context.profiles,
      ANALYSIS_CONFIG,
      { ...ANALYSIS_REQUEST_LIMITS, maxDistinctValues: 2, maxValueLength: 5 },
    );
    expect(capped.columns[0]?.values.map(({ value }) => value)).toEqual([
      "Sold",
      "ACT",
    ]);

    const single = analysisContext(
      ["status"],
      Array.from({ length: 6 }, () => ["Active"]),
    );
    expect(
      buildConsistencyInput(single.dataset, single.profiles, ANALYSIS_CONFIG),
    ).toEqual({ columns: [] });
  });

  it("caps the number of columns", () => {
    const wide = analysisContext(
      ["a", "b"],
      Array.from({ length: 8 }, (_, index) => [
        index % 2 ? "x" : "y",
        index % 2 ? "p" : "q",
      ]),
    );
    expect(
      buildConsistencyInput(wide.dataset, wide.profiles, ANALYSIS_CONFIG, {
        ...ANALYSIS_REQUEST_LIMITS,
        maxColumns: 1,
      }).columns.map(({ name }) => name),
    ).toEqual(["a"]);
  });
});

describe("consistencyIssues", () => {
  it("suggests the canonical value on every cell holding a variant", () => {
    const { issues, dropped } = consistencyIssues(context, input, {
      groups: [
        group({}),
        group({ canonical: "Sold", variants: ["Closed", "Sold"] }),
      ],
    });

    expect(dropped).toBe(0);
    expect(issues).toEqual([
      {
        id: "ai-consistency:r3.c0",
        kind: "inconsistent",
        detector: "ai-consistency",
        source: "ai",
        confidence: 0.9,
        message:
          'Row 5, status: "ACT" means the same as "Active", the spelling used in 4 rows.',
        rowIds: ["r3"],
        cells: [{ rowId: "r3", columnId: "c0" }],
        suggestion: {
          id: "ai-consistency:r3.c0/fix",
          change: {
            type: "set-cell",
            cell: { rowId: "r3", columnId: "c0" },
            from: "ACT",
            to: "Active",
          },
          rationale: "ACT is the MLS abbreviation for Active.",
          source: "ai",
          confidence: 0.9,
        },
      },
      expect.objectContaining({ id: "ai-consistency:r5.c0" }),
    ]);
  });

  it("drops groups that name unknown columns or values, so nothing new is ever written", () => {
    const { issues, dropped } = consistencyIssues(context, input, {
      groups: [
        group({ column: "Status" }),
        group({ column: "note" }),
        group({ canonical: "Listed" }),
        group({ variants: ["ACT", "Actv"] }),
        group({ variants: ["Active"] }),
        group({ variants: [] }),
        group({ canonical: "N/A", variants: ["ACT"] }),
      ],
    });

    expect(issues).toEqual([]);
    expect(dropped).toBe(7);
  });

  it("matches values exactly as written", () => {
    const spaced = analysisContext(
      ["city"],
      ["Denver", "Denver", "Denver ", "Boulder", "Boulder", "Denver"].map(
        (city) => [city],
      ),
    );
    const sent = buildConsistencyInput(
      spaced.dataset,
      spaced.profiles,
      ANALYSIS_CONFIG,
    );

    const { issues } = consistencyIssues(spaced, sent, {
      groups: [
        group({ column: "city", canonical: "Denver", variants: ["Denver "] }),
      ],
    });
    expect(issues.map((issue) => issue.cells)).toEqual([
      [{ rowId: "r2", columnId: "c0" }],
    ]);
  });
});

describe("ConsistencyFindingsSchema", () => {
  it("rejects confidence outside 0 to 1 and empty rationales", () => {
    expect(
      ConsistencyFindingsSchema.safeParse({
        groups: [group({ confidence: 1.5 })],
      }).success,
    ).toBe(false);
    expect(
      ConsistencyFindingsSchema.safeParse({
        groups: [group({ rationale: "" })],
      }).success,
    ).toBe(false);
  });
});
