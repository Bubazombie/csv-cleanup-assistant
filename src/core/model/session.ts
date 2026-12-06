import * as z from "zod";

import { DatasetSchema } from "./dataset";
import { IssueSchema } from "./issue";
import { DecisionSchema, ManualEditSchema, ReviewMarkSchema } from "./review";

/** The working session saved in the browser; validated again whenever it is restored. */
export const SessionSchema = z.object({
  version: z.literal(1),
  fileName: z.string().min(1),
  dataset: DatasetSchema,
  issues: z.array(IssueSchema),
  decisions: z.array(DecisionSchema),
  manualEdits: z.array(ManualEditSchema),
  reviewMarks: z.array(ReviewMarkSchema),
});

export type Session = z.infer<typeof SessionSchema>;
