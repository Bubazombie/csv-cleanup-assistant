import * as z from "zod";

import { AnalysisTaskSchema } from "../analysis/tasks";
import { ColumnProfileSchema } from "../profile/column-profile";
import { DatasetSchema } from "./dataset";
import { IssueSchema } from "./issue";
import { DecisionSchema, ManualEditSchema, ReviewMarkSchema } from "./review";

/** Where one model check stands. A skipped check is saved as done with nothing found. */
export const CheckStateSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("running") }),
  z.object({ status: z.literal("done"), found: z.int().nonnegative() }),
  z.object({ status: z.literal("failed"), message: z.string().min(1) }),
]);

export type CheckState = z.infer<typeof CheckStateSchema>;

/** The working session saved in the browser; validated again whenever it is restored. */
export const SessionSchema = z.object({
  version: z.literal(2),
  fileName: z.string().min(1),
  /** The size of the file as opened, in bytes. */
  fileBytes: z.int().nonnegative(),
  dataset: DatasetSchema,
  /** Saved so a restored review shows column types without profiling the data again. */
  profiles: z.array(ColumnProfileSchema),
  /** The rule Issues and the model Issues found so far, in review order. */
  issues: z.array(IssueSchema),
  checks: z.record(AnalysisTaskSchema, CheckStateSchema),
  decisions: z.array(DecisionSchema),
  manualEdits: z.array(ManualEditSchema),
  reviewMarks: z.array(ReviewMarkSchema),
  /** The Issue IDs each user action resolved, oldest first, so Undo works after a restore. */
  history: z.array(z.array(z.string().min(1)).min(1)),
});

export type Session = z.infer<typeof SessionSchema>;
