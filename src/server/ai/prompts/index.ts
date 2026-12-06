import "server-only";

import { type AnalysisTask } from "@/core/analysis/tasks";

import { consistencyPrompt } from "./consistency.v1";
import { derivationsPrompt } from "./derivations.v1";
import { duplicatesPrompt } from "./duplicates.v1";
import { type TaskPrompt } from "./prompt";
import { validationsPrompt } from "./validations.v1";

/** The prompt version each task uses now. */
export const PROMPTS: { readonly [T in AnalysisTask]: TaskPrompt<T> } = {
  consistency: consistencyPrompt,
  duplicates: duplicatesPrompt,
  derivations: derivationsPrompt,
  validations: validationsPrompt,
};
