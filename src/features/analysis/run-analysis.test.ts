import { describe, expect, it, vi } from "vitest";

import { type AnalysisTask } from "@/core/analysis/tasks";
import { ANALYSIS_CONFIG } from "@/core/config";
import { runRules } from "@/core/detectors/run-rules";
import { buildDataset } from "@/core/testing/build-dataset";
import { apiErrorBody } from "@/lib/api-error";

import { runAnalysis, type ProgressEvent } from "./run-analysis";

const dataset = buildDataset(
  ["address", "status", "list_price", "sqft", "price_per_sqft", "year_built"],
  [
    ["12 Oak St", "Active", "400000", "2000", "200", "1990"],
    ["15 Elm St", "Active", "300000", "1500", "200", "1985"],
    ["18 Ash St", "Sold", "500000", "2500", "200", "2001"],
    ["21 Fir St", "ACT", "600000", "2400", "250", "1999"],
    ["24 Yew St", "Sold", "350000", "1400", "250", "1979"],
    ["27 Pine St", "active", "450000", "1800", "250", "2010"],
    ["30 Birch St", "Sold", "320000", "1600", "200", "1995"],
    ["33 Cedar St", "Active", "640000", "3200", "", "2005"],
    ["12 Oak Street", "Active", "400000", "2000", "200", "1990"],
  ],
);
const rules = runRules(dataset);
const config = {
  ...ANALYSIS_CONFIG,
  modelFindings: {
    ...ANALYSIS_CONFIG.modelFindings,
    validationMaxFlaggedShare: 0.5,
  },
};
const usage = { inputTokens: 900, outputTokens: 120 };
const common = { rationale: "Explained.", confidence: 0.9 };

const FINDINGS: Record<AnalysisTask, unknown> = {
  consistency: {
    groups: [
      {
        column: "status",
        canonical: "Active",
        variants: ["ACT", "active"],
        ...common,
      },
      { column: "status", canonical: "Open", variants: ["ACT"], ...common },
    ],
  },
  duplicates: {
    judgements: [
      {
        firstRowId: "r0",
        secondRowId: "r8",
        sameRecord: true,
        keepRowId: "r0",
        ...common,
      },
    ],
  },
  derivations: {
    derivations: [
      {
        targetColumn: "price_per_sqft",
        operation: "divide",
        leftColumn: "list_price",
        rightColumn: "sqft",
        rounding: "integer",
        ...common,
      },
    ],
  },
  validations: {
    rules: [
      { kind: "numeric-range", column: "sqft", min: 500, max: 3000, ...common },
    ],
  },
};

function taskOf(url: RequestInfo | URL): AnalysisTask {
  return String(url).split("/").pop() as AnalysisTask;
}

function serve(
  answer: (task: AnalysisTask) => Response = (task) =>
    Response.json({ task, findings: FINDINGS[task], usage }),
) {
  return vi.fn<typeof globalThis.fetch>((url) =>
    Promise.resolve(answer(taskOf(url))),
  );
}

describe("runAnalysis", () => {
  it("runs every task, checks the findings and merges them with the rule issues", async () => {
    const fetch = serve();
    const outcome = await runAnalysis({
      dataset,
      rules,
      today: "2026-12-06",
      fetch,
      config,
    });

    expect(outcome.issues.slice(0, rules.issues.length)).toEqual(rules.issues);
    expect(
      outcome.issues.slice(rules.issues.length).map((issue) => issue.id),
    ).toEqual([
      "ai-consistency:r3.c1",
      "ai-duplicate:r8",
      "ai-derivation:r7.c4",
      "ai-validation:r7.c3",
    ]);
    expect(outcome.tasks.consistency).toEqual({
      status: "done",
      usage,
      counts: { issues: 1, dropped: 1, unreliable: 0, redundant: 1 },
    });
    expect({
      dropped: outcome.dropped,
      unreliable: outcome.unreliable,
      redundant: outcome.redundant,
    }).toEqual({ dropped: 1, unreliable: 0, redundant: 1 });
  });

  it("posts each task's input as JSON to its route", async () => {
    const fetch = serve();
    await runAnalysis({ dataset, rules, today: "2026-12-06", fetch, config });

    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      "/api/analysis/consistency",
      "/api/analysis/duplicates",
      "/api/analysis/derivations",
      "/api/analysis/validations",
    ]);
    const validations = fetch.mock.calls[3]?.[1];
    expect(validations).toMatchObject({
      method: "POST",
      headers: { "content-type": "application/json" },
    });
    expect(JSON.parse(String(validations?.body))).toMatchObject({
      today: "2026-12-06",
    });
  });

  it("reports progress as each task starts and ends", async () => {
    const events: ProgressEvent[] = [];
    await runAnalysis({
      dataset,
      rules,
      today: "2026-12-06",
      fetch: serve(),
      onProgress: (event) => events.push(event),
    });

    expect(
      events.map(({ task, outcome }) => `${task}:${outcome.status}`),
    ).toEqual([
      "consistency:running",
      "duplicates:running",
      "derivations:running",
      "validations:running",
      "consistency:done",
      "duplicates:done",
      "derivations:done",
      "validations:done",
    ]);
  });

  it("reports each task's issues when it ends, so they can be shown at once", async () => {
    const events: ProgressEvent[] = [];
    const outcome = await runAnalysis({
      dataset,
      rules,
      today: "2026-12-06",
      fetch: serve(),
      config,
      onProgress: (event) => events.push(event),
    });

    const ended = events.flatMap((event) =>
      "issues" in event ? event.issues.map((issue) => issue.id) : [],
    );
    expect(ended).toEqual(
      outcome.issues.slice(rules.issues.length).map((issue) => issue.id),
    );
    const failedOrSkipped = events.filter(
      (event) => "issues" in event && event.outcome.status !== "done",
    );
    expect(failedOrSkipped).toEqual([]);
  });

  it("runs only the tasks asked for, such as one tried again", async () => {
    const fetch = serve();
    const outcome = await runAnalysis({
      dataset,
      rules,
      today: "2026-12-06",
      fetch,
      config,
      tasks: ["derivations"],
    });

    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      "/api/analysis/derivations",
    ]);
    expect(Object.keys(outcome.tasks)).toEqual(["derivations"]);
    expect(outcome.issues.slice(rules.issues.length)).toEqual([
      expect.objectContaining({ id: "ai-derivation:r7.c4" }),
    ]);
  });

  it("reports a skipped or failed task with no issues", async () => {
    const plain = buildDataset(["name"], [["Ann"], ["Bo"], ["Cy"]]);
    const events: ProgressEvent[] = [];
    await runAnalysis({
      dataset: plain,
      rules: runRules(plain),
      today: "2026-12-06",
      tasks: ["consistency", "validations"],
      fetch: serve(() =>
        Response.json(apiErrorBody("timeout"), { status: 504 }),
      ),
      onProgress: (event) => events.push(event),
    });

    expect(events).toEqual([
      { task: "consistency", outcome: { status: "skipped" }, issues: [] },
      { task: "validations", outcome: { status: "running" } },
      {
        task: "validations",
        outcome: expect.objectContaining({ status: "failed" }),
        issues: [],
      },
    ]);
  });

  it("uses near-duplicate pairs found earlier instead of searching again", async () => {
    const fetch = serve();
    await runAnalysis({
      dataset,
      rules,
      today: "2026-12-06",
      fetch,
      tasks: ["duplicates"],
      nearDuplicates: [],
    });

    expect(fetch).not.toHaveBeenCalled();
  });

  it("skips tasks with nothing to send", async () => {
    const plain = buildDataset(["name"], [["Ann"], ["Bo"], ["Cy"]]);
    const fetch = serve();
    const outcome = await runAnalysis({
      dataset: plain,
      rules: runRules(plain),
      today: "2026-12-06",
      fetch,
    });

    expect(outcome.tasks).toEqual({
      consistency: { status: "skipped" },
      duplicates: { status: "skipped" },
      derivations: { status: "skipped" },
      validations: expect.objectContaining({ status: "done" }),
    });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("reports a failed task with the server's message and goes on with the others", async () => {
    const fetch = serve((task) =>
      task === "derivations"
        ? Response.json(apiErrorBody("rate-limited"), { status: 429 })
        : Response.json({ task, findings: FINDINGS[task], usage }),
    );
    const outcome = await runAnalysis({
      dataset,
      rules,
      today: "2026-12-06",
      fetch,
      config,
    });

    expect(outcome.tasks.derivations).toEqual({
      status: "failed",
      error: {
        code: "rate-limited",
        message:
          "The analysis service is busy right now. Wait a minute and try again.",
      },
    });
    expect(outcome.tasks.validations?.status).toBe("done");
    expect(outcome.issues.map((issue) => issue.detector)).not.toContain(
      "ai-derivation",
    );
  });

  it("reports network failures and answers it cannot read", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>((url) => {
      switch (taskOf(url)) {
        case "consistency":
          return Promise.reject(new TypeError("Failed to fetch"));
        case "duplicates":
          return Promise.resolve(
            new Response("<html>Bad gateway</html>", { status: 502 }),
          );
        case "derivations":
          return Promise.resolve(
            Response.json({ task: "validations", findings: {}, usage }),
          );
        case "validations":
          return Promise.resolve(new Response("not json"));
      }
    });
    const outcome = await runAnalysis({
      dataset,
      rules,
      today: "2026-12-06",
      fetch,
    });

    expect(outcome.tasks.consistency).toEqual({
      status: "failed",
      error: {
        code: "network-error",
        message:
          "Could not reach the analysis service. Check your connection and try again.",
      },
    });
    for (const task of ["duplicates", "derivations", "validations"] as const) {
      expect(outcome.tasks[task]).toMatchObject({
        status: "failed",
        error: { code: "unexpected-response" },
      });
    }
    expect(outcome.issues).toEqual(rules.issues);
  });

  it.each([
    [
      "an HTML page",
      () =>
        new Response("<html><body>429 Too Many Requests</body></html>", {
          status: 429,
          headers: { "content-type": "text/html" },
        }),
    ],
    ["plain text", () => new Response("Too Many Requests", { status: 429 })],
    ["an empty body", () => new Response(null, { status: 429 })],
    [
      "JSON in another shape",
      () => Response.json({ message: "Rate limit exceeded" }, { status: 429 }),
    ],
    [
      "JSON with an error code the app does not define",
      () =>
        Response.json(
          { error: { code: "too_many_requests", message: "Slow down." } },
          { status: 429 },
        ),
    ],
    [
      "an app error that the app never sends with 429",
      () => Response.json(apiErrorBody("timeout"), { status: 429 }),
    ],
  ])("reports a 429 with %s as the edge rate limit", async (_body, answer) => {
    const outcome = await runAnalysis({
      dataset,
      rules,
      today: "2026-12-06",
      fetch: serve(answer),
      tasks: ["validations"],
    });

    expect(outcome.tasks.validations).toEqual({
      status: "failed",
      error: {
        code: "edge-rate-limited",
        message:
          "Too many checks were run from your network in the last few minutes. Wait a few minutes, then try again.",
      },
    });
  });

  it("reports an unreadable answer with another error status as unexpected", async () => {
    const outcome = await runAnalysis({
      dataset,
      rules,
      today: "2026-12-06",
      fetch: serve(() => new Response("Service Unavailable", { status: 503 })),
      tasks: ["validations"],
    });

    expect(outcome.tasks.validations).toMatchObject({
      status: "failed",
      error: { code: "unexpected-response" },
    });
  });

  it("cancels the tasks still running when the signal aborts", async () => {
    const controller = new AbortController();
    const fetch = vi.fn<typeof globalThis.fetch>(
      (url, init) =>
        new Promise((resolve, reject) => {
          const task = taskOf(url);
          if (task === "consistency") {
            resolve(Response.json({ task, findings: FINDINGS[task], usage }));
            return;
          }
          init?.signal?.addEventListener("abort", () =>
            reject(new DOMException("Aborted", "AbortError")),
          );
        }),
    );
    const outcome = runAnalysis({
      dataset,
      rules,
      today: "2026-12-06",
      fetch,
      signal: controller.signal,
      onProgress: ({ task, outcome: progress }) => {
        if (task === "consistency" && progress.status === "done")
          controller.abort();
      },
    });

    expect((await outcome).tasks).toEqual({
      consistency: expect.objectContaining({ status: "done" }),
      duplicates: { status: "cancelled" },
      derivations: { status: "cancelled" },
      validations: { status: "cancelled" },
    });
  });

  it("sends nothing when the signal has already aborted", async () => {
    const controller = new AbortController();
    controller.abort();
    const fetch = serve();
    const outcome = await runAnalysis({
      dataset,
      rules,
      today: "2026-12-06",
      fetch,
      signal: controller.signal,
    });

    expect(fetch).not.toHaveBeenCalled();
    expect(Object.values(outcome.tasks)).toEqual(
      Array.from({ length: 4 }, () => ({ status: "cancelled" })),
    );
    expect(outcome.issues).toEqual(rules.issues);
  });
});
