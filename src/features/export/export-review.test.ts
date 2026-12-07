import { describe, expect, it } from "vitest";

import { type Issue } from "@/core/model/issue";
import { buildDataset } from "@/core/testing/build-dataset";

import { exportReview } from "./export-review";

const dataset = buildDataset(
  ["city", "status"],
  [
    ["Denver ", "active"],
    ["Boulder", "Sold"],
  ],
);

const fix: Issue = {
  id: "whitespace:r0.c0",
  kind: "format",
  detector: "whitespace",
  source: "rule",
  confidence: 1,
  message: "m",
  rowIds: ["r0"],
  cells: [{ rowId: "r0", columnId: "c0" }],
  suggestion: {
    id: "whitespace:r0.c0/fix",
    change: {
      type: "set-cell",
      cell: { rowId: "r0", columnId: "c0" },
      from: "Denver ",
      to: "Denver",
    },
    rationale: "Extra space.",
    source: "rule",
    confidence: 1,
  },
};

describe("exportReview", () => {
  it("builds the clean file and the change log from the approved changes", () => {
    const files = exportReview("homes.csv", dataset, [fix], {
      decisions: [{ suggestionId: "whitespace:r0.c0/fix", status: "accepted" }],
      manualEdits: [
        { cell: { rowId: "r1", columnId: "c1" }, value: "Pending" },
      ],
      reviewMarks: [],
    });

    expect(files.clean).toEqual({
      name: "homes-clean.csv",
      content: "city,status\r\nDenver,active\r\nBoulder,Pending\r\n",
    });
    expect(files.log.name).toBe("homes-changes.csv");
    expect(files.log.content.split("\r\n")).toEqual([
      "row,column,before,after,issue_kind,source,rationale",
      "2,city,Denver ,Denver,format,rule,Extra space.",
      "3,status,Sold,Pending,,manual,Edited by hand during review.",
      "",
    ]);
  });

  it("keeps the original values of open issues", () => {
    const files = exportReview("homes.csv", dataset, [fix], {
      decisions: [],
      manualEdits: [],
      reviewMarks: [],
    });

    expect(files.clean.content).toContain("Denver ,active");
    expect(files.log.content).toBe(
      "row,column,before,after,issue_kind,source,rationale\r\n",
    );
  });
});
