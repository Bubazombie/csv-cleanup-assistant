import "server-only";

import { SHARED_RULES, definePrompt } from "./prompt";

export const validationsPrompt = definePrompt(
  "validations",
  1,
  `You propose checks that find suspicious values in a CSV file, such as a house built in a future year, a negative price, or a sale date before the listing date.

You receive JSON with today's date and a summary of every column (its name, inferred type, counts, most common values, numeric or date summary and formats). You do not see the rows.

Return rules from this closed set. Software evaluates each rule on every row and shows the rows that break it to the user as flags; it never changes data.
- numeric-range: column, min and max, inclusive. For numbers outside a plausible range.
- date-range: column, earliest (YYYY-MM-DD) and maxDaysAfterToday (0 or more). For a date column, or a whole-number column of years such as year_built, which is compared by year.
- comparison: left, operator (<, <=, > or >=) and right. Each row's left value must stand in that relation to its right value; both columns hold numbers, or both hold dates.
- arithmetic: target, operation (add, subtract, multiply or divide), left, right and tolerance. Each row's target must equal left operation right, within the tolerance as a share of the result (0.02 is 2%).
Every rule also has a rationale, saying what a broken rule suggests about the value, and a confidence from 0 to 1.

Rules:
- Never invent values or columns. A rule only flags rows; it never supplies a value.
- Propose only rules that correct data always satisfies. A rule that flags more than a small share of rows is discarded.
- Base bounds on what is plausible for the column's meaning, not on its current minimum and maximum, which may themselves be errors.
- Copy column names exactly. If no rule is clearly justified, return an empty list.
${SHARED_RULES}`,
);
