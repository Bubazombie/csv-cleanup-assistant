import { IDBFactory } from "fake-indexeddb";
import { beforeEach, describe, expect, it } from "vitest";

import { ANALYSIS_CONFIG } from "@/core/config";
import { type Issue } from "@/core/model/issue";
import { type Session } from "@/core/model/session";
import { profileColumns } from "@/core/profile/profile-columns";
import { buildDataset } from "@/core/testing/build-dataset";

import { createSessionStore } from "./session-store";

const dataset = buildDataset(["city"], [["Denver "], [""]]);

function issue(id: string, row: `r${number}`, source: "rule" | "ai"): Issue {
  return {
    id,
    kind: "missing",
    detector: id.split(":")[0] ?? id,
    source,
    confidence: 1,
    message: "m",
    rowIds: [row],
    cells: [{ rowId: row, columnId: "c0" }],
    suggestion: null,
  };
}

const session: Session = {
  version: 2,
  fileName: "homes.csv",
  fileBytes: 20,
  dataset,
  profiles: profileColumns(dataset, ANALYSIS_CONFIG),
  issues: [
    issue("ai-x:r0.c0", "r0", "ai"),
    issue("whitespace:r0.c0", "r0", "rule"),
    issue("missing:r1.c0", "r1", "rule"),
  ],
  checks: {
    consistency: { status: "done", found: 1 },
    duplicates: { status: "done", found: 0 },
    derivations: { status: "running" },
    validations: { status: "failed", message: "Try again." },
  },
  decisions: [],
  manualEdits: [{ cell: { rowId: "r1", columnId: "c0" }, value: "Golden" }],
  reviewMarks: [],
  history: [["missing:r1.c0"]],
};

let factory: IDBFactory;
beforeEach(() => {
  factory = new IDBFactory();
});

describe("createSessionStore", () => {
  it("has nothing to restore at first", async () => {
    expect(await createSessionStore(factory).load()).toEqual({
      ok: true,
      value: null,
    });
  });

  it("restores what it saved, with rule issues ahead of model issues at one place", async () => {
    await createSessionStore(factory).save(session);
    const restored = await createSessionStore(factory).load();

    expect(restored.ok && restored.value).toEqual({
      ...session,
      issues: [session.issues[1], session.issues[0], session.issues[2]],
    });
  });

  it("writes the file once and the progress on every save", async () => {
    const store = createSessionStore(factory);
    await store.save(session);
    await store.save({ ...session, fileName: "renamed.csv", history: [] });
    const restored = await createSessionStore(factory).load();

    expect(restored.ok && restored.value).toMatchObject({
      fileName: "homes.csv",
      history: [],
    });
  });

  it("forgets the saved review when cleared", async () => {
    const store = createSessionStore(factory);
    await store.save(session);
    await store.clear();

    expect(await store.load()).toEqual({ ok: true, value: null });
  });

  it("deletes a saved review it can no longer read", async () => {
    const store = createSessionStore(factory);
    await store.save({ ...session, fileBytes: -1 });

    expect(await store.load()).toEqual({ ok: true, value: null });
    await store.save(session);
    expect((await store.load()).ok).toBe(true);
  });

  it("deletes half a saved review", async () => {
    const store = createSessionStore(factory);
    await store.save(session);
    const request = factory.open("galley", 1);
    await new Promise((resolve) =>
      request.addEventListener("success", resolve),
    );
    const db = request.result;
    await new Promise((resolve) => {
      const transaction = db.transaction("sessions", "readwrite");
      transaction.objectStore("sessions").delete("progress");
      transaction.addEventListener("complete", resolve);
    });
    db.close();

    expect(await createSessionStore(factory).load()).toEqual({
      ok: true,
      value: null,
    });
  });

  it("reports that it is unavailable when the browser has no IndexedDB", async () => {
    const store = createSessionStore(null);

    expect(await store.load()).toEqual({ ok: false, error: "unavailable" });
    expect(await store.save(session)).toEqual({
      ok: false,
      error: "unavailable",
    });
    expect(await store.clear()).toEqual({ ok: false, error: "unavailable" });
  });
});
