import { describe, expect, it } from "vitest";

import { type Session } from "@/core/model/session";
import { buildDataset } from "@/core/testing/build-dataset";

import { appReducer, INITIAL_APP_STATE, type AppState } from "./app-state";
import { type OpenedFile } from "./opened-file";

const file: OpenedFile = {
  fileName: "a.csv",
  fileBytes: 10,
  dataset: buildDataset(["a"], [["1"]]),
  profiles: [],
  ruleIssues: [],
  nearDuplicates: [],
};

describe("appReducer", () => {
  it("goes from reading to preview to review", () => {
    const reading = appReducer(INITIAL_APP_STATE, {
      type: "reading",
      fileName: "a.csv",
    });
    const preview = appReducer(reading, { type: "opened", file });
    const review = appReducer(preview, { type: "check", file });

    expect(reading).toEqual({ step: "start", reading: "a.csv", error: null });
    expect(preview).toEqual({ step: "preview", file });
    expect(review).toEqual({
      step: "review",
      origin: { kind: "fresh", file },
    });
  });

  it("shows an error and clears it when another file is read", () => {
    const error = { kind: "not-csv", fileName: "a.txt" } as const;
    const failed = appReducer(INITIAL_APP_STATE, { type: "failed", error });

    expect(failed).toEqual({ step: "start", reading: null, error });
    expect(appReducer(failed, { type: "reading", fileName: "b.csv" })).toEqual({
      step: "start",
      reading: "b.csv",
      error: null,
    });
  });

  it("ignores a file that finishes reading when none is being read", () => {
    expect(appReducer(INITIAL_APP_STATE, { type: "opened", file })).toBe(
      INITIAL_APP_STATE,
    );
  });

  it("restores a saved review and returns to the start", () => {
    const session = { fileName: "a.csv" } as unknown as Session;
    const restored = appReducer(INITIAL_APP_STATE, {
      type: "restore",
      session,
    });
    const preview: AppState = { step: "preview", file };

    expect(restored).toEqual({
      step: "review",
      origin: { kind: "restored", session },
    });
    expect(appReducer(restored, { type: "start-over" })).toBe(
      INITIAL_APP_STATE,
    );
    expect(appReducer(preview, { type: "choose-another" })).toBe(
      INITIAL_APP_STATE,
    );
  });
});
