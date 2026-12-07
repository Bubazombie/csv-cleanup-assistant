import { type Dataset } from "@/core/model/dataset";
import { type Issue } from "@/core/model/issue";
import { type NearDuplicatePair } from "@/core/near-duplicates/find-near-duplicates";
import { type ColumnProfile } from "@/core/profile/column-profile";

/** A file that was read, parsed and checked by the rules, ready to preview and review. */
export type OpenedFile = {
  readonly fileName: string;
  readonly fileBytes: number;
  readonly dataset: Dataset;
  readonly profiles: readonly ColumnProfile[];
  /** Issues from parsing and from the rules, in the order they appear in the file. */
  readonly ruleIssues: readonly Issue[];
  /** Candidate pairs for the near-duplicate check, found with the rules off the main thread. */
  readonly nearDuplicates: readonly NearDuplicatePair[];
};
