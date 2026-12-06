import * as z from "zod";

/** Every error an analysis route can return, shared by the route handlers and the client. */
export const API_ERROR_CODES = [
  "invalid-request",
  "too-large",
  "rate-limited",
  "model-error",
  "invalid-model-output",
  "not-configured",
  "timeout",
] as const;

export const ApiErrorCodeSchema = z.enum(API_ERROR_CODES);
export type ApiErrorCode = z.infer<typeof ApiErrorCodeSchema>;

export const API_ERROR_STATUS: Record<ApiErrorCode, number> = {
  "invalid-request": 400,
  "too-large": 413,
  "rate-limited": 429,
  "model-error": 502,
  "invalid-model-output": 502,
  "not-configured": 503,
  timeout: 504,
};

/** Plain messages that say what happened and what to do next. */
export const API_ERROR_MESSAGES: Record<ApiErrorCode, string> = {
  "invalid-request":
    "The analysis request was not valid. Reload the page and try again.",
  "too-large":
    "This file is too large to analyze in one request. Try a file with fewer columns or rows.",
  "rate-limited":
    "The analysis service is busy right now. Wait a minute and try again.",
  "model-error":
    "The analysis service could not finish this step. Try again in a moment.",
  "invalid-model-output":
    "The analysis service returned an answer that could not be checked, so it was not used. Try again.",
  "not-configured":
    "The analysis service is not set up on this server. The rule-based checks still work.",
  timeout: "This step took too long. Try again, or analyze a smaller file.",
};

export const ApiErrorBodySchema = z.object({
  error: z.object({ code: ApiErrorCodeSchema, message: z.string() }),
});

export type ApiErrorBody = z.infer<typeof ApiErrorBodySchema>;

export function apiErrorBody(code: ApiErrorCode): ApiErrorBody {
  return { error: { code, message: API_ERROR_MESSAGES[code] } };
}
