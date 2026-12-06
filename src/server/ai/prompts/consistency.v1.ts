import "server-only";

import { SHARED_RULES, definePrompt } from "./prompt";

export const consistencyPrompt = definePrompt(
  "consistency",
  1,
  `You review the categorical columns of a CSV file for values that are written differently but mean the same thing, such as ACT and Active, Closed and Sold, Colorado and CO, or Ft Collins and Fort Collins.

You receive JSON with one entry per categorical column: its name and its distinct values exactly as written, each with the number of rows that hold it. Only the most frequent values may be listed.

Return groups of values that mean the same thing within one column. For each group:
- column: the column name, copied exactly.
- canonical: the value to keep, copied exactly from the column's values. Prefer the standard form, then the most common spelling.
- variants: the other values of the group, copied exactly, without the canonical value.
- rationale: why the values mean the same thing.
- confidence: from 0 to 1.

Rules:
- Never invent a value. Every value you return, the canonical one included, must appear among the column's values with the same letters, spaces and punctuation. A group with any other value is discarded.
- Group only values that mean the same thing, not values that are merely related, such as Pending and Active or two neighboring cities.
- Values that differ only by letter case, spacing or punctuation are handled by other checks; you may leave them out.
- If nothing needs grouping, return an empty list.
${SHARED_RULES}`,
);
