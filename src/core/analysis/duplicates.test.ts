import { describe, expect, it } from "vitest";

import { ANALYSIS_REQUEST_LIMITS } from "../limits";
import { analysisContext } from "../testing/analysis-context";
import {
  DuplicatesInputSchema,
  buildDuplicatesInput,
  duplicateIssues,
  type DuplicateFindings,
} from "./duplicates";

const context = analysisContext(
  ["address", "price", "listed"],
  [
    ["2280 Cedar Ridge Dr", "549000", "2025-09-13"],
    ["915 Aspen Ave", "1459000", "2025-01-01"],
    ["2280 Cedar Ridge Drive", "549000", "2025-05-12"],
    ["915 Aspen Avenue", "1459000", "2025-06-03"],
  ],
);
const pairs = [
  { rowIds: ["r0", "r2"] as ["r0", "r2"], score: 0.9, matchingColumnIds: [] },
  { rowIds: ["r1", "r3"] as ["r1", "r3"], score: 0.9, matchingColumnIds: [] },
];
const input = buildDuplicatesInput(context.dataset, pairs);

type Judgement = DuplicateFindings["judgements"][number];
const judgement = (overrides: Partial<Judgement>): Judgement => ({
  firstRowId: "r0",
  secondRowId: "r2",
  sameRecord: true,
  keepRowId: "r0",
  rationale: "Same address, price and size; row 2 was listed later.",
  confidence: 0.85,
  ...overrides,
});

describe("buildDuplicatesInput", () => {
  it("sends the column names once and each pair with only its two rows", () => {
    expect(input).toEqual({
      columns: ["address", "price", "listed"],
      pairs: [
        {
          rows: [
            {
              rowId: "r0",
              values: ["2280 Cedar Ridge Dr", "549000", "2025-09-13"],
            },
            {
              rowId: "r2",
              values: ["2280 Cedar Ridge Drive", "549000", "2025-05-12"],
            },
          ],
        },
        expect.objectContaining({}),
      ],
    });
    expect(DuplicatesInputSchema.parse(input)).toEqual(input);
  });

  it("caps pairs, shortens long values and skips pairs with unknown rows", () => {
    const capped = buildDuplicatesInput(
      context.dataset,
      [{ rowIds: ["r0", "r99"], score: 1, matchingColumnIds: [] }, ...pairs],
      { ...ANALYSIS_REQUEST_LIMITS, maxPairs: 2, maxValueLength: 6 },
    );
    expect(capped.pairs).toHaveLength(1);
    expect(capped.pairs[0]?.rows[0].values[0]).toBe("2280 …");
  });

  it("rejects pairs whose rows do not have one value per column", () => {
    const [pair] = input.pairs;
    if (pair === undefined) throw new Error("No pair was built");
    const broken = {
      ...input,
      pairs: [{ rows: [{ ...pair.rows[0], values: ["x"] }, pair.rows[1]] }],
    };
    expect(DuplicatesInputSchema.safeParse(broken).success).toBe(false);
  });
});

describe("duplicateIssues", () => {
  it("suggests deleting the row the model did not keep", () => {
    const { issues, dropped } = duplicateIssues(context, input, {
      judgements: [
        judgement({}),
        judgement({
          firstRowId: "r1",
          secondRowId: "r3",
          keepRowId: "r3",
          rationale: "Same listing; row 5 is more recent.",
        }),
      ],
    });

    expect(dropped).toBe(0);
    expect(issues[0]).toEqual({
      id: "ai-duplicate:r2",
      kind: "duplicate",
      detector: "ai-duplicate",
      source: "ai",
      confidence: 0.85,
      message: "Row 4 describes the same record as row 2.",
      rowIds: ["r2", "r0"],
      cells: [],
      suggestion: {
        id: "ai-duplicate:r2/fix",
        change: { type: "delete-row", rowId: "r2" },
        rationale:
          "Keeps row 2 and deletes this one. Same address, price and size; row 2 was listed later.",
        source: "ai",
        confidence: 0.85,
      },
    });
    expect(issues[1]?.suggestion?.change).toEqual({
      type: "delete-row",
      rowId: "r1",
    });
  });

  it("accepts a pair named in either order and raises nothing for different records", () => {
    const { issues, dropped } = duplicateIssues(context, input, {
      judgements: [
        judgement({ firstRowId: "r2", secondRowId: "r0", keepRowId: "r2" }),
        judgement({
          firstRowId: "r1",
          secondRowId: "r3",
          keepRowId: "r1",
          sameRecord: false,
        }),
      ],
    });
    expect(issues.map((issue) => issue.id)).toEqual(["ai-duplicate:r0"]);
    expect(dropped).toBe(0);
  });

  it("drops judgements about pairs that were not sent or that keep a row outside the pair", () => {
    const { issues, dropped } = duplicateIssues(context, input, {
      judgements: [
        judgement({ secondRowId: "r1" }),
        judgement({ secondRowId: "r0" }),
        judgement({ keepRowId: "r1" }),
        judgement({ firstRowId: "r9", secondRowId: "r2", keepRowId: "r9" }),
      ],
    });
    expect(issues).toEqual([]);
    expect(dropped).toBe(4);
  });

  it("drops judgements whose rows are not in the dataset", () => {
    const stale = {
      ...input,
      pairs: [
        {
          rows: [
            { rowId: "r0" as const, values: ["a", "b", "c"] },
            { rowId: "r42" as const, values: ["a", "b", "c"] },
          ] as [
            { rowId: "r0"; values: string[] },
            { rowId: "r42"; values: string[] },
          ],
        },
      ],
    };
    const { dropped } = duplicateIssues(context, stale, {
      judgements: [judgement({ secondRowId: "r42" })],
    });
    expect(dropped).toBe(1);
  });
});
