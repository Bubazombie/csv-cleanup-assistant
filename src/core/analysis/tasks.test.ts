import * as z from "zod";
import { describe, expect, it } from "vitest";

import { analysisContext } from "../testing/analysis-context";
import {
  ANALYSIS_TASKS,
  TASK_SCHEMAS,
  convertFindings,
  parseFindings,
  taskResponseSchema,
} from "./tasks";
import { caseInsensitiveEnum, shorten } from "./shared";

describe("the task contract", () => {
  it("has schemas for every task", () => {
    expect(Object.keys(TASK_SCHEMAS)).toEqual([...ANALYSIS_TASKS]);
  });

  it.each(ANALYSIS_TASKS)(
    "describes the %s findings as a JSON schema with closed objects",
    (task) => {
      const schema = z.toJSONSchema(TASK_SCHEMAS[task].findings, {
        io: "output",
      });
      expect(schema).toMatchObject({
        type: "object",
        additionalProperties: false,
      });
      expect(JSON.stringify(schema)).not.toMatch(
        /"additionalProperties":(true|\{)/,
      );
    },
  );

  it("validates a successful response body", () => {
    const schema = taskResponseSchema("duplicates");
    const body = {
      task: "duplicates",
      findings: { judgements: [] },
      usage: { inputTokens: 1200, outputTokens: 80 },
    };
    expect(schema.parse(body)).toEqual(body);
    expect(schema.safeParse({ ...body, task: "derivations" }).success).toBe(
      false,
    );
    expect(
      schema.safeParse({ ...body, usage: { inputTokens: -1, outputTokens: 0 } })
        .success,
    ).toBe(false);
  });
});

describe("parseFindings and convertFindings", () => {
  it("validates findings for a task and converts them with that task's converter", () => {
    const context = analysisContext(
      ["status"],
      ["Active", "Active", "ACT", "Sold", "Sold", "Sold"].map((value) => [
        value,
      ]),
    );
    const input = {
      columns: [
        {
          name: "status",
          values: [
            { value: "Sold", count: 3 },
            { value: "Active", count: 2 },
            { value: "ACT", count: 1 },
          ],
        },
      ],
    };
    const parsed = parseFindings("consistency", {
      groups: [
        {
          column: "status",
          canonical: "Active",
          variants: ["ACT"],
          rationale: "Abbreviation.",
          confidence: 0.9,
        },
      ],
    });
    if (!parsed.success) throw new Error("The findings did not parse");

    expect(
      convertFindings("consistency", context, input, parsed.data).issues.map(
        (issue) => issue.id,
      ),
    ).toEqual(["ai-consistency:r2.c0"]);
    expect(parseFindings("consistency", { groups: "none" })).toEqual({
      success: false,
    });
  });
});

describe("schema helpers", () => {
  it("compares enum values in lowercase and still rejects other types", () => {
    const schema = caseInsensitiveEnum(["integer", "none"]);
    expect(schema.parse("INTEGER")).toBe("integer");
    expect(schema.safeParse(1).success).toBe(false);
  });

  it("shortens long values and marks the cut", () => {
    expect(shorten("abcdef", 4)).toBe("abc…");
    expect(shorten("abcd", 4)).toBe("abcd");
  });
});
