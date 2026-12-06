import "server-only";

/** Model settings that are not secrets. The model name and timeout can be overridden by environment variables. */
export const AI_CONFIG = {
  defaultModel: "claude-sonnet-5-5",
  /** One attempt; the SDK retries 429, 5xx and timeouts up to `maxRetries` times. */
  defaultTimeoutMs: 45_000,
  maxRetries: 2,
  /** The whole task, retries included. Kept below the routes' maxDuration so they answer 504 themselves. */
  taskDeadlineMs: 100_000,
  /** Room for adaptive thinking plus the findings; the findings themselves are small. */
  maxOutputTokens: 16_000,
  /** The tasks are classification-like, where low effort keeps answers quick at little cost to quality. */
  effort: "low",
} as const;

/** Seconds; route segment config must be a literal, so the routes repeat it and a test keeps them equal. */
export const ROUTE_MAX_DURATION_SECONDS = 120;
