import { ANALYSIS_CONFIG } from "@/core/config";
import { type CellRef } from "@/core/model/dataset";
import { type Issue, type IssueKind, type Source } from "@/core/model/issue";
import { profileColumns } from "@/core/profile/profile-columns";
import { buildDataset } from "@/core/testing/build-dataset";

import { type OpenedFile } from "@/features/galley/opened-file";

/** Ten rows, issues on the first four, and one issue of every shape the review shows. */
export const dataset = buildDataset(
  ["address", "status", "price", "notes"],
  [
    ["12 Oak St", "active", "$450,000", ""],
    ["15 Elm St", "Sold", "", ""],
    ["12 Oak St", "active", "$450,000", ""],
    ["18 Ash St", "ACT", "1", "x,y"],
    ["21 Fir St", "Sold", "300000", ""],
    ["24 Yew St", "Active", "350000", ""],
    ["27 Pine St", "Sold", "320000", ""],
    ["30 Birch St", "Active", "410000", ""],
    ["33 Cedar St", "Sold", "290000", ""],
    ["36 Maple St", "Active", "380000", ""],
  ],
);

const cell = (rowId: `r${number}`, columnId: `c${number}`): CellRef => ({
  rowId,
  columnId,
});

function change(
  id: string,
  target: CellRef,
  from: string,
  to: string,
  kind: IssueKind,
  source: Source = "rule",
): Issue {
  return {
    id,
    kind,
    detector: id.split(":")[0] ?? id,
    source,
    confidence: 0.9,
    message: `${id} message.`,
    rowIds: [target.rowId],
    cells: [target],
    suggestion: {
      id: `${id}/fix`,
      change: { type: "set-cell", cell: target, from, to },
      rationale: `${id} rationale.`,
      source,
      confidence: 0.9,
    },
  };
}

export const statusFix = change(
  "variant:r0.c1",
  cell("r0", "c1"),
  "active",
  "Active",
  "inconsistent",
);
export const priceFix = change(
  "type-mismatch:r0.c2",
  cell("r0", "c2"),
  "$450,000",
  "450000",
  "format",
);
export const removal: Issue = {
  id: "exact-duplicate:r2",
  kind: "duplicate",
  detector: "exact-duplicate",
  source: "rule",
  confidence: 1,
  message: "Row 4 is an exact copy of row 2.",
  rowIds: ["r2", "r0"],
  cells: [],
  suggestion: {
    id: "exact-duplicate:r2/fix",
    change: { type: "delete-row", rowId: "r2" },
    rationale: "Keeps the first copy, row 2, and deletes this one.",
    source: "rule",
    confidence: 1,
  },
};
export const missingPrice: Issue = {
  id: "missing-value:r1.c2",
  kind: "missing",
  detector: "missing-value",
  source: "rule",
  confidence: 1,
  message: "Row 3, price: the value is missing.",
  rowIds: ["r1"],
  cells: [cell("r1", "c2")],
  suggestion: null,
};
export const ruleStatus = change(
  "variant:r3.c1",
  cell("r3", "c1"),
  "ACT",
  "Act",
  "inconsistent",
);
export const aiStatus = change(
  "ai-consistency:r3.c1",
  cell("r3", "c1"),
  "ACT",
  "Active",
  "inconsistent",
  "ai",
);
export const lowPrice: Issue = {
  id: "outlier:r3.c2",
  kind: "suspicious",
  detector: "outlier",
  source: "rule",
  confidence: 0.6,
  message: "Row 5, price: 1 is far below the other prices.",
  rowIds: ["r3"],
  cells: [cell("r3", "c2")],
  suggestion: null,
};
export const extraFields: Issue = {
  id: "extra-fields:r3",
  kind: "format",
  detector: "extra-fields",
  source: "rule",
  confidence: 1,
  message: "Row 5 has values after the last column.",
  rowIds: ["r3"],
  cells: [],
  suggestion: null,
};

/** The rule issues in file order; aiStatus arrives from the consistency check. */
export const ruleIssues: Issue[] = [
  statusFix,
  priceFix,
  missingPrice,
  removal,
  extraFields,
  ruleStatus,
  lowPrice,
];

export const openedFile: OpenedFile = {
  fileName: "homes.csv",
  fileBytes: 2048,
  dataset,
  profiles: profileColumns(dataset, ANALYSIS_CONFIG),
  ruleIssues,
  nearDuplicates: [],
};
