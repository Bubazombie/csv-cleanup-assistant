// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

import { logToConsole } from "./run-task";

describe("logToConsole", () => {
  it("writes one JSON line per task run", () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    logToConsole({
      task: "duplicates",
      promptVersion: "duplicates.v1",
      durationMs: 1840,
      inputTokens: 1530,
      outputTokens: 233,
      errorCode: null,
    });
    expect(info).toHaveBeenCalledWith(
      '{"event":"analysis-task","task":"duplicates","promptVersion":"duplicates.v1","durationMs":1840,"inputTokens":1530,"outputTokens":233,"errorCode":null}',
    );
    info.mockRestore();
  });
});
