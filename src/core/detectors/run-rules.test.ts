import { describe, expect, it } from "vitest";

import { columnIndexOf, rowIndexOf } from "../model/ids";
import { IssueSchema } from "../model/issue";
import { buildDataset } from "../testing/build-dataset";
import { RULE_DETECTORS, runRules } from "./run-rules";

const dataset = buildDataset(
  ["city", "agent_email", "status", "sqft"],
  [
    ["Denver", "jane@example.com", "Active", "1800"],
    [" Boulder", " Bob@Example.com", "Active", "2100"],
    ["Denver", "jane@example.com", "active ", "N/A"],
    ["Golden", "kim@example.com", "Sold", "1650"],
    ["Denver", "jane@example.com", "Active", "1800"],
    ["Boulder", "lee@example.com", "Sold", "2400"],
    ["Golden", "kim@example.com", "Sold", "1950"],
    ["Boulder", "lee@example.com", "Active", "2250"],
  ],
);

describe("runRules", () => {
  const { profiles, issues } = runRules(dataset);
  const listed = issues.map((issue) => issue.id);

  it("returns a profile for every column", () => {
    expect(
      profiles.map((profile) => [profile.columnId, profile.inferredType]),
    ).toEqual([
      ["c0", "categorical"],
      ["c1", "email"],
      ["c2", "categorical"],
      ["c3", "integer"],
    ]);
  });

  it("lists issues by row, then column, then detector", () => {
    expect(listed).toEqual([
      "whitespace:r1.c0",
      "email-format:r1.c1",
      "inconsistent-variant:r2.c2",
      "missing-value:r2.c3",
      "exact-duplicate:r4",
    ]);
  });

  it("drops a whitespace fix when another rule already fixes the cell", () => {
    expect(listed).not.toContain("whitespace:r1.c1");
    expect(listed).not.toContain("whitespace:r2.c2");
    expect(
      issues.find((issue) => issue.id === "email-format:r1.c1")?.suggestion
        ?.change,
    ).toMatchObject({
      to: "bob@example.com",
    });
  });

  it("produces valid issues with unique IDs", () => {
    issues.forEach((issue) => expect(IssueSchema.parse(issue)).toEqual(issue));
    expect(new Set(listed).size).toBe(listed.length);
  });

  it("produces the same IDs when the same data is analysed again", () => {
    expect(runRules(structuredClone(dataset))).toEqual({ profiles, issues });
  });

  it("finds nothing in a clean dataset", () => {
    const clean = buildDataset(
      ["city", "beds"],
      [
        ["Denver", "3"],
        ["Boulder", "4"],
      ],
    );
    expect(runRules(clean).issues).toEqual([]);
  });

  it("names every detector once", () => {
    const names = RULE_DETECTORS.map((detector) => detector.name);
    expect(new Set(names).size).toBe(names.length);
  });
});

describe("index helpers", () => {
  it("reads positions back from IDs", () => {
    expect(rowIndexOf("r42")).toBe(42);
    expect(columnIndexOf("c7")).toBe(7);
  });
});
