// @vitest-environment node
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";

import * as consistencyRoute from "@/app/api/analysis/consistency/route";
import * as derivationsRoute from "@/app/api/analysis/derivations/route";
import * as duplicatesRoute from "@/app/api/analysis/duplicates/route";
import * as validationsRoute from "@/app/api/analysis/validations/route";
import { ANALYSIS_TASKS, taskResponseSchema } from "@/core/analysis/tasks";
import { ApiErrorBodySchema, type ApiErrorCode } from "@/lib/api-error";
import { err, ok } from "@/lib/result";

import { AI_CONFIG, ROUTE_MAX_DURATION_SECONDS } from "../ai/config";
import {
  createAnthropicModel,
  createMessageWithSdk,
} from "../ai/anthropic-adapter";
import { createFakeModel } from "../ai/fake-adapter";
import { type AnalysisModel, type ModelErrorCode } from "../ai/port";
import { type TaskLogEntry } from "../analysis/run-task";
import { analysisRoute, type RouteDependencies } from "./analysis-route";

function fixtureText(name: string): string {
  return readFileSync(
    new URL(`../ai/prompts/fixtures/${name}`, import.meta.url),
    "utf8",
  );
}

const consistencyBody = fixtureText("consistency.input.json");

function post(
  body: string,
  headers: Record<string, string> = { "content-type": "application/json" },
): Request {
  return new Request("http://localhost/api/analysis/consistency", {
    method: "POST",
    headers,
    body,
  });
}

function routeWith(overrides: Partial<RouteDependencies>) {
  const log = vi.fn<(entry: TaskLogEntry) => void>();
  let tick = 0;
  const handler = analysisRoute("consistency", {
    model: () => ok(createFakeModel()),
    log,
    now: () => (tick += 250),
    ...overrides,
  });
  return { handler, log };
}

function failingModel(code: ModelErrorCode): AnalysisModel {
  const fail = () => Promise.resolve(err({ code }));
  return {
    consistency: fail,
    duplicates: fail,
    derivations: fail,
    validations: fail,
  };
}

async function expectError(response: Response, code: ApiErrorCode) {
  const body = ApiErrorBodySchema.parse(await response.json());
  expect(body.error.code).toBe(code);
  expect(body.error.message).toMatch(/\.$/);
  expect(response.headers.get("cache-control")).toBe("no-store");
}

describe("the analysis routes", () => {
  const routes = {
    consistency: consistencyRoute,
    duplicates: duplicatesRoute,
    derivations: derivationsRoute,
    validations: validationsRoute,
  };

  it("set a max duration well below the 300 s platform limit and above the task deadline", () => {
    for (const task of ANALYSIS_TASKS) {
      expect(routes[task].maxDuration).toBe(ROUTE_MAX_DURATION_SECONDS);
    }
    expect(ROUTE_MAX_DURATION_SECONDS).toBeLessThanOrEqual(150);
    expect(ROUTE_MAX_DURATION_SECONDS * 1000).toBeGreaterThan(
      AI_CONFIG.taskDeadlineMs,
    );
  });

  it.each(ANALYSIS_TASKS)(
    "%s answers the fixture input with validated findings from the fake model",
    async (task) => {
      const handler = analysisRoute(task, {
        model: () => ok(createFakeModel()),
        log: () => undefined,
      });
      const response = await handler(
        new Request(`http://localhost/api/analysis/${task}`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: fixtureText(`${task}.input.json`),
        }),
      );

      expect(response.status).toBe(200);
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(taskResponseSchema(task).parse(await response.json())).toEqual(
        expect.objectContaining({ task }),
      );
    },
  );
});

describe("analysisRoute", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("logs only the task, prompt version, duration, token usage and error code", async () => {
    const { handler, log } = routeWith({});
    await handler(post(consistencyBody));

    expect(log).toHaveBeenCalledWith({
      task: "consistency",
      promptVersion: "consistency.v1",
      durationMs: 250,
      inputTokens: 0,
      outputTokens: 0,
      errorCode: null,
    });
    const logged = JSON.stringify(log.mock.calls);
    for (const value of ["Ft Collins", "Colorado", "Littleton", "ACT"]) {
      expect(logged).not.toContain(value);
    }
  });

  describe("400", () => {
    it.each([
      ["a body that is not JSON", post("{not json")],
      ["a body that misses the schema", post('{"columns":[{"name":"a"}]}')],
      ["an empty body", post("")],
      [
        "a body that is not sent as JSON",
        post(consistencyBody, { "content-type": "text/plain" }),
      ],
    ])("rejects %s", async (_, request) => {
      const { handler, log } = routeWith({});
      const response = await handler(request);
      expect(response.status).toBe(400);
      await expectError(response, "invalid-request");
      expect(log).not.toHaveBeenCalled();
    });
  });

  describe("413", () => {
    it("rejects a body whose declared length passes the limit before reading it", async () => {
      const { handler } = routeWith({ maxRequestBytes: 100 });
      const response = await handler(
        post(consistencyBody, {
          "content-type": "application/json",
          "content-length": "5000",
        }),
      );
      expect(response.status).toBe(413);
      await expectError(response, "too-large");
    });

    it("stops reading a body that passes the limit without declaring its length", async () => {
      const { handler } = routeWith({ maxRequestBytes: 1_000 });
      const chunks = Array.from({ length: 20 }, () => " ".repeat(100));
      const stream = new ReadableStream<Uint8Array>({
        pull(controller) {
          const chunk = chunks.shift();
          if (chunk === undefined) controller.close();
          else controller.enqueue(new TextEncoder().encode(chunk));
        },
      });
      const response = await handler(
        new Request("http://localhost/api/analysis/consistency", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: stream,
          duplex: "half",
        } as RequestInit),
      );
      expect(response.status).toBe(413);
      expect(chunks.length).toBeGreaterThan(5);
    });

    it("rejects input over the request caps", async () => {
      const columns = Array.from({ length: 51 }, (_, index) => ({
        name: `c${index}`,
        values: [
          { value: "a", count: 1 },
          { value: "b", count: 1 },
        ],
      }));
      const { handler } = routeWith({});
      const response = await handler(post(JSON.stringify({ columns })));
      expect(response.status).toBe(413);
      await expectError(response, "too-large");
    });
  });

  it.each([
    ["rate-limited", 429],
    ["model-error", 502],
    ["not-configured", 503],
    ["timeout", 504],
  ] as const)(
    "answers a model error %s with %i and logs its code",
    async (code, status) => {
      const { handler, log } = routeWith({
        model: () => ok(failingModel(code)),
      });
      const response = await handler(post(consistencyBody));
      expect(response.status).toBe(status);
      await expectError(response, code);
      expect(log).toHaveBeenCalledWith(
        expect.objectContaining({ errorCode: code, inputTokens: null }),
      );
    },
  );

  it("answers 502 when the model's output fails validation", async () => {
    const malformed = {
      ...JSON.parse(fixtureText("consistency.response.json")),
      content: [{ type: "text", text: '{"groups":[{"column":"status"}]}' }],
    };
    const { handler } = routeWith({
      model: () =>
        ok(
          createAnthropicModel(() => Promise.resolve(malformed), {
            model: "claude-sonnet-5-5",
            timeoutMs: 1_000,
          }),
        ),
    });
    const response = await handler(post(consistencyBody));
    expect(response.status).toBe(502);
    await expectError(response, "invalid-model-output");
  });

  it("answers 503 when no model is configured", async () => {
    const { handler, log } = routeWith({
      model: () => err({ kind: "not-configured", variables: ["AI_PROVIDER"] }),
    });
    const response = await handler(post(consistencyBody));
    expect(response.status).toBe(503);
    await expectError(response, "not-configured");
    expect(log).toHaveBeenCalledWith(
      expect.objectContaining({
        errorCode: "not-configured",
        promptVersion: "consistency.v1",
      }),
    );
  });

  it("answers 504 when the task passes its deadline", async () => {
    const hang = vi.fn<typeof globalThis.fetch>(
      (_, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () =>
            reject(init.signal?.reason),
          );
        }),
    );
    vi.stubGlobal("fetch", hang);
    const { handler } = routeWith({
      deadlineMs: 20,
      model: () =>
        ok(
          createAnthropicModel(createMessageWithSdk("test-key"), {
            model: "claude-sonnet-5-5",
            timeoutMs: 1_000,
          }),
        ),
    });
    const response = await handler(post(consistencyBody));

    expect(hang).toHaveBeenCalledTimes(1);
    expect(response.status).toBe(504);
    await expectError(response, "timeout");
  });
});
