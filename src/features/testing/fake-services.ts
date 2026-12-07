import { readFileSync } from "node:fs";

import { type AnalysisTask } from "@/core/analysis/tasks";
import { type Session } from "@/core/model/session";
import { ok } from "@/lib/result";

import { type Services } from "@/features/galley/services";
import { type SessionStore } from "@/features/session/session-store";
import { prepareFile } from "@/features/upload/prepare-file";

export const usage = { inputTokens: 10, outputTokens: 5 };

/** A CSV file for tests. */
export function csvFile(text: string, name = "data.csv"): File {
  return new File([text], name, { type: "text/csv" });
}

export function sampleFile(): File {
  return csvFile(
    readFileSync("public/samples/listings.csv", "utf8"),
    "listings.csv",
  );
}

/** Model answers by task; a task left out finds nothing. A Response answers as it is. */
export type FakeAnswers = Partial<Record<AnalysisTask, unknown | Response>>;

const EMPTY_FINDINGS: Record<AnalysisTask, unknown> = {
  consistency: { groups: [] },
  duplicates: { judgements: [] },
  derivations: { derivations: [] },
  validations: { rules: [] },
};

export function fakeFetch(answers: FakeAnswers = {}): typeof globalThis.fetch {
  return (url) => {
    const task = String(url).split("/").pop() as AnalysisTask;
    const answer = answers[task];
    if (answer instanceof Response) return Promise.resolve(answer.clone());
    return Promise.resolve(
      Response.json({
        task,
        findings: answer ?? EMPTY_FINDINGS[task],
        usage,
      }),
    );
  };
}

/** A store in memory that records what was saved. */
export function memoryStore(initial: Session | null = null) {
  let saved = initial;
  const store: SessionStore & { current: () => Session | null } = {
    load: () => Promise.resolve(ok(saved)),
    save: (session) => {
      saved = session;
      return Promise.resolve(ok(null));
    },
    clear: () => {
      saved = null;
      return Promise.resolve(ok(null));
    },
    current: () => saved,
  };
  return store;
}

export function fakeServices(overrides: Partial<Services> = {}): Services {
  return {
    prepareFile: (request) => Promise.resolve(prepareFile(request)),
    loadSample: () => Promise.resolve(sampleFile()),
    fetch: fakeFetch(),
    sessionStore: memoryStore(),
    today: () => "2026-12-06",
    download: () => undefined,
    ...overrides,
  };
}
