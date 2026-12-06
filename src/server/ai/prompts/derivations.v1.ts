import "server-only";

import { SHARED_RULES, definePrompt } from "./prompt";

export const derivationsPrompt = definePrompt(
  "derivations",
  1,
  `You find missing values in a CSV file that can be computed from other values in the same row, such as price_per_sqft from list_price and sqft.

You receive JSON with a summary of every column (its name, inferred type, counts, most common values, numeric or date summary and formats) and the names of the columns that have missing values. You do not see the rows.

Return derivation rules for columns with missing values. A rule computes the target from two other columns of the same row with one operation, then rounds the result:
- targetColumn: one of the columns with missing values, copied exactly.
- operation: add, subtract, multiply or divide, applied as leftColumn operation rightColumn.
- leftColumn and rightColumn: two other numeric columns, copied exactly.
- rounding: none, integer or two-decimals, matching how the target's stored values are written.
- rationale: what the target means and why the formula computes it.
- confidence: from 0 to 1.

Rules:
- Never invent values: you never supply them. Software computes them from each row, and checks every rule against the rows where all three values are present; rules that do not hold there are discarded. Missing values without a rule stay flagged for the user.
- Propose a rule only when the column names and summaries make the relation clear. Do not derive identifiers, names, dates or free text.
- If nothing can be derived, return an empty list.
${SHARED_RULES}`,
);
