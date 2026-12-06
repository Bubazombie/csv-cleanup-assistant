import { describe, expect, it } from "vitest";

import { analysisContext } from "../testing/analysis-context";
import {
  ValidationFindingsSchema,
  ValidationsInputSchema,
  buildValidationsInput,
  evaluateRule,
  validationIssues,
  type ValidationRule,
} from "./validations";

const TODAY = "2026-12-06";

/** 20 rows, so a rule may flag at most 2 before it is discarded as unreliable. */
const rows = Array.from({ length: 20 }, (_, index) => [
  String(1950 + index),
  `2025-0${(index % 9) + 1}-15`,
  String(2 + (index % 3)),
  String(1 + (index % 2)),
  String(400000 + index * 10000),
  String(1000 + index * 50),
  String(Math.round((400000 + index * 10000) / (1000 + index * 50))),
  "note",
]);
rows[3] = ["2090", "2025-03-15", "3", "2", "430000", "1150", "374", "note"];
rows[5] = ["1955", "2027-01-15", "2", "4", "450000", "1250", "360", "note"];
rows[7] = ["", "N/A", "2", "1", "470000", "1350", "999", "note"];
const context = analysisContext(
  [
    "year_built",
    "list_date",
    "bedrooms",
    "bathrooms",
    "list_price",
    "sqft",
    "price_per_sqft",
    "remarks",
  ],
  rows,
);
const input = buildValidationsInput(context.dataset, context.profiles, TODAY);

const common = { rationale: "Explained.", confidence: 0.8 };
const yearRule: ValidationRule = {
  kind: "date-range",
  column: "year_built",
  earliest: "1800-01-01",
  maxDaysAfterToday: 0,
  ...common,
};

function flaggedLines(rule: ValidationRule): number[] | null {
  return (
    evaluateRule(context, TODAY, rule)?.map((flag) => flag.row.line) ?? null
  );
}

describe("buildValidationsInput", () => {
  it("sends the injected day and the column summaries", () => {
    expect(input.today).toBe(TODAY);
    expect(input.columns.map((column) => column.name)).toHaveLength(8);
    expect(ValidationsInputSchema.parse(input)).toEqual(input);
  });
});

describe("evaluateRule", () => {
  it("checks years against a date range relative to today", () => {
    expect(flaggedLines(yearRule)).toEqual([5]);
    expect(flaggedLines({ ...yearRule, earliest: "1960-06-01" })).toEqual([
      2, 3, 4, 5, 6, 7, 8, 10, 11,
    ]);
  });

  it("checks dates against a date range relative to today", () => {
    const dateRule: ValidationRule = {
      ...yearRule,
      column: "list_date",
      earliest: "2025-02-01",
    };
    expect(flaggedLines(dateRule)).toEqual([2, 7, 11, 20]);
    expect(flaggedLines({ ...dateRule, maxDaysAfterToday: 60 })).toEqual([
      2, 11, 20,
    ]);
  });

  it("checks numbers against a range", () => {
    expect(
      flaggedLines({
        kind: "numeric-range",
        column: "bathrooms",
        min: 1,
        max: 3,
        ...common,
      }),
    ).toEqual([7]);
  });

  it("compares two columns of the same row", () => {
    const rule: ValidationRule = {
      kind: "comparison",
      left: "bathrooms",
      operator: "<=",
      right: "bedrooms",
      ...common,
    };
    expect(flaggedLines(rule)).toEqual([7]);
    expect(flaggedLines({ ...rule, operator: "<" })).toEqual([7, 11, 17]);
    expect(flaggedLines({ ...rule, operator: ">" })).toHaveLength(19);
    expect(flaggedLines({ ...rule, operator: ">=" })).toHaveLength(17);
  });

  it("compares dates with dates", () => {
    const dated = analysisContext(
      ["listed", "sold"],
      [
        ["2025-01-10", "2025-02-01"],
        ["2025-03-10", "2025-02-01"],
        ["2025-04-10", ""],
      ],
    );
    expect(
      evaluateRule(dated, TODAY, {
        kind: "comparison",
        left: "listed",
        operator: "<=",
        right: "sold",
        ...common,
      })?.map((flag) => flag.problem),
    ).toEqual(['"2025-03-10" should be at most sold, which is "2025-02-01".']);
  });

  it("checks an arithmetic relation within a tolerance", () => {
    const rule: ValidationRule = {
      kind: "arithmetic",
      target: "price_per_sqft",
      operation: "divide",
      left: "list_price",
      right: "sqft",
      tolerance: 0.02,
      ...common,
    };
    const flags = evaluateRule(context, TODAY, rule);
    expect(flags?.map((flag) => flag.row.line)).toEqual([9]);
    expect(flags?.[0]?.problem).toBe(
      "999 does not match list_price / sqft = 470000 / 1350 = 348.148148148.",
    );
    expect(flags?.[0]?.columns.map((column) => column.name)).toEqual([
      "price_per_sqft",
      "list_price",
      "sqft",
    ]);
  });

  it("returns null for rules that do not fit the dataset", () => {
    const misfits: ValidationRule[] = [
      { kind: "numeric-range", column: "rooms", min: 0, max: 9, ...common },
      { kind: "numeric-range", column: "bedrooms", min: 9, max: 0, ...common },
      { ...yearRule, column: "yr" },
      { ...yearRule, earliest: "2025-02-30" },
      { ...yearRule, column: "remarks" },
      {
        kind: "comparison",
        left: "bedrooms",
        operator: "<",
        right: "bedrooms",
        ...common,
      },
      {
        kind: "comparison",
        left: "beds",
        operator: "<",
        right: "bedrooms",
        ...common,
      },
      {
        kind: "arithmetic",
        target: "sqft",
        operation: "add",
        left: "sqft",
        right: "list_price",
        tolerance: 0,
        ...common,
      },
      {
        kind: "arithmetic",
        target: "x",
        operation: "add",
        left: "sqft",
        right: "list_price",
        tolerance: 0,
        ...common,
      },
    ];
    expect(misfits.map((rule) => evaluateRule(context, TODAY, rule))).toEqual(
      misfits.map(() => null),
    );
    expect(evaluateRule(context, "2026-13-01", yearRule)).toBeNull();
  });
});

describe("validationIssues", () => {
  it("raises a flag-only suspicious Issue for each row that breaks a rule", () => {
    const { issues, dropped, unreliable } = validationIssues(context, input, {
      rules: [
        {
          ...yearRule,
          rationale: "A house cannot be built after today.",
          confidence: 0.9,
        },
      ],
    });
    expect({ dropped, unreliable }).toEqual({ dropped: 0, unreliable: 0 });
    expect(issues).toEqual([
      {
        id: "ai-validation:r3.c0",
        kind: "suspicious",
        detector: "ai-validation",
        source: "ai",
        confidence: 0.9,
        message:
          "Row 5, year_built: the year 2090 is later than 2026, the year of today, 2026-12-06. A house cannot be built after today.",
        rowIds: ["r3"],
        cells: [{ rowId: "r3", columnId: "c0" }],
        suggestion: null,
      },
    ]);
  });

  it("discards rules that flag more than the configured share of rows, and drops misfits", () => {
    const { issues, dropped, unreliable } = validationIssues(context, input, {
      rules: [
        { ...yearRule, earliest: "1960-06-01" },
        { kind: "numeric-range", column: "nope", min: 0, max: 1, ...common },
      ],
    });
    expect(issues).toEqual([]);
    expect({ dropped, unreliable }).toEqual({ dropped: 1, unreliable: 1 });
  });

  it("names the day a later bound falls on", () => {
    const { issues } = validationIssues(context, input, {
      rules: [{ ...yearRule, column: "list_date", maxDaysAfterToday: 30 }],
    });
    expect(issues.map((issue) => issue.message)).toEqual([
      'Row 7, list_date: "2027-01-15" is after 2027-01-05, 30 days after today. Explained.',
    ]);
  });
});

describe("ValidationFindingsSchema", () => {
  it("accepts rule kinds in any letter case and rejects rules outside the closed set", () => {
    const parsed = ValidationFindingsSchema.parse({
      rules: [{ ...yearRule, kind: "Date-Range" }],
    });
    expect(parsed.rules[0]?.kind).toBe("date-range");
    expect(
      ValidationFindingsSchema.safeParse({
        rules: [{ kind: "regex", column: "a", pattern: ".*", ...common }],
      }).success,
    ).toBe(false);
    expect(
      ValidationFindingsSchema.safeParse({
        rules: [{ ...yearRule, earliest: "1 Jan 1800" }],
      }).success,
    ).toBe(false);
  });
});
