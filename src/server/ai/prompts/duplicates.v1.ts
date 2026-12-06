import "server-only";

import { SHARED_RULES, definePrompt } from "./prompt";

export const duplicatesPrompt = definePrompt(
  "duplicates",
  1,
  `You judge whether pairs of rows from a CSV file describe the same real-world record, such as one house listed twice with its address written differently.

You receive JSON with the column names and a list of candidate pairs. Each pair holds two rows, each with its row ID and its values in column order. Values longer than a limit are shortened and end with "…". Software chose the pairs because they look similar; many are different records.

Return one judgement for every pair:
- firstRowId and secondRowId: the pair's two row IDs, copied exactly.
- sameRecord: true only if both rows describe the same record. Identifiers such as a listing ID often differ when a record was entered twice, so judge by what the rows describe. A real difference in what is described, such as another unit number or a different number of rooms, means different records.
- keepRowId: the row to keep, one of the pair's two row IDs. Keep the more complete row, the one with fewer empty values; if both are equally complete, keep the more recent one by the dates in the rows; if that is still a tie, keep the first row.
- rationale: which values match or differ, and why the kept row was chosen.
- confidence: from 0 to 1.

Rules:
- Never invent a row ID, and judge only the pairs you received.
${SHARED_RULES}`,
);
