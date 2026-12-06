import "server-only";

import * as z from "zod";

import { err, ok, type Result } from "@/lib/result";

import { AI_CONFIG } from "./ai/config";

/** Unset and empty variables are treated alike, so a blank line in an env file means "use the default". */
const blankAsUnset = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === "" ? undefined : value), schema);

const shared = {
  AI_MODEL: blankAsUnset(z.string().min(1).default(AI_CONFIG.defaultModel)),
  AI_TIMEOUT_MS: blankAsUnset(
    z.coerce.number().int().positive().default(AI_CONFIG.defaultTimeoutMs),
  ),
};

const AiEnvSchema = z.discriminatedUnion("AI_PROVIDER", [
  z.object({ AI_PROVIDER: z.literal("fake"), ...shared }),
  z.object({
    AI_PROVIDER: z.literal("anthropic"),
    ANTHROPIC_API_KEY: blankAsUnset(z.string().min(1)),
    ...shared,
  }),
]);

export type AiEnv =
  | { provider: "fake"; model: string; timeoutMs: number }
  | { provider: "anthropic"; apiKey: string; model: string; timeoutMs: number };

/** Names the variables that are missing or invalid, never their values. */
export type EnvError = { kind: "not-configured"; variables: string[] };

export function readAiEnv(
  env: Readonly<Record<string, string | undefined>>,
): Result<AiEnv, EnvError> {
  const parsed = AiEnvSchema.safeParse(env);
  if (!parsed.success) {
    const variables = parsed.error.issues.map((issue) =>
      String(issue.path[0] ?? "AI_PROVIDER"),
    );
    return err({ kind: "not-configured", variables: [...new Set(variables)] });
  }
  const { data } = parsed;
  return ok(
    data.AI_PROVIDER === "fake"
      ? {
          provider: "fake",
          model: data.AI_MODEL,
          timeoutMs: data.AI_TIMEOUT_MS,
        }
      : {
          provider: "anthropic",
          apiKey: data.ANTHROPIC_API_KEY,
          model: data.AI_MODEL,
          timeoutMs: data.AI_TIMEOUT_MS,
        },
  );
}
