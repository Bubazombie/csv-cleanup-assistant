import { describe, expect, it } from "vitest";

import {
  API_ERROR_CODES,
  API_ERROR_MESSAGES,
  API_ERROR_STATUS,
  ApiErrorBodySchema,
  apiErrorBody,
} from "./api-error";

describe("api errors", () => {
  it("map every code to a status and a plain message that says what to do", () => {
    expect(API_ERROR_STATUS).toEqual({
      "invalid-request": 400,
      "too-large": 413,
      "rate-limited": 429,
      "model-error": 502,
      "invalid-model-output": 502,
      "not-configured": 503,
      timeout: 504,
    });
    for (const code of API_ERROR_CODES) {
      expect(API_ERROR_MESSAGES[code]).toMatch(/^[A-Z].*\.$/);
    }
  });

  it("builds bodies that the client can validate", () => {
    expect(ApiErrorBodySchema.parse(apiErrorBody("timeout"))).toEqual({
      error: {
        code: "timeout",
        message:
          "This step took too long. Try again, or analyze a smaller file.",
      },
    });
  });
});
