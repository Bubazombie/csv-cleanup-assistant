import * as z from "zod";

import { type Dataset } from "@/core/model/dataset";
import { IssueSchema } from "@/core/model/issue";
import { SessionSchema, type Session } from "@/core/model/session";
import { orderByPosition } from "@/core/review/order";
import { err, ok, type Result } from "@/lib/result";

/** The review saved in this browser only. Nothing in it is ever sent to the server. */
export type SessionStore = {
  /** The saved review, or null when there is none or it can no longer be read. */
  load(): Promise<Result<Session | null, "unavailable">>;
  save(session: Session): Promise<Result<null, "unavailable">>;
  clear(): Promise<Result<null, "unavailable">>;
};

const DATABASE = "galley";
const STORE = "sessions";
/** The file, its profiles and its rule issues: large, and the same for a whole review. */
const FILE_KEY = "file";
/** Model issues, check states and the user's decisions: small, and saved after every change. */
const PROGRESS_KEY = "progress";

type Store = IDBObjectStore;

/**
 * Keeps the session in IndexedDB, in two records so that a decision does not copy the whole
 * file again: copying a file at the limits takes a third of a second on the main thread. A
 * saved session that fails validation, such as one from an older version, is deleted rather
 * than restored.
 */
export function createSessionStore(
  factory: IDBFactory | null = globalThis.indexedDB ?? null,
): SessionStore {
  let database: Promise<IDBDatabase> | null = null;
  let savedDataset: Dataset | null = null;

  const transact = async <T>(
    mode: IDBTransactionMode,
    work: (store: Store) => Promise<T>,
  ): Promise<Result<T, "unavailable">> => {
    try {
      database ??= openDatabase(factory);
      const db = await database;
      const transaction = db.transaction(STORE, mode);
      const [value] = await Promise.all([
        work(transaction.objectStore(STORE)),
        completion(transaction),
      ]);
      return ok(value);
    } catch {
      database = null;
      savedDataset = null;
      return err("unavailable");
    }
  };

  const clear = async (): Promise<Result<null, "unavailable">> => {
    savedDataset = null;
    return transact("readwrite", async (store) => {
      await settle(store.clear());
      return null;
    });
  };

  return {
    load: async () => {
      const stored = await transact("readonly", (store) =>
        Promise.all([
          settle<unknown>(store.get(FILE_KEY)),
          settle<unknown>(store.get(PROGRESS_KEY)),
        ]),
      );
      if (!stored.ok) return stored;
      const [file, progress] = stored.value;
      if (file === undefined && progress === undefined) return ok(null);
      const session = assemble(file, progress);
      if (session !== null) {
        savedDataset = session.dataset;
        return ok(session);
      }
      const cleared = await clear();
      return cleared.ok ? ok(null) : cleared;
    },
    save: (session) =>
      transact("readwrite", async (store) => {
        const writes = [settle(store.put(progressOf(session), PROGRESS_KEY))];
        if (session.dataset !== savedDataset)
          writes.push(settle(store.put(fileOf(session), FILE_KEY)));
        await Promise.all(writes);
        savedDataset = session.dataset;
        return null;
      }),
    clear,
  };
}

function fileOf(session: Session) {
  return {
    version: session.version,
    fileName: session.fileName,
    fileBytes: session.fileBytes,
    dataset: session.dataset,
    profiles: session.profiles,
    ruleIssues: session.issues.filter((issue) => issue.source === "rule"),
  };
}

function progressOf(session: Session) {
  return {
    aiIssues: session.issues.filter((issue) => issue.source === "ai"),
    checks: session.checks,
    decisions: session.decisions,
    manualEdits: session.manualEdits,
    reviewMarks: session.reviewMarks,
    history: session.history,
  };
}

const FileRecordSchema = SessionSchema.pick({
  version: true,
  fileName: true,
  fileBytes: true,
  dataset: true,
  profiles: true,
}).extend({ ruleIssues: z.array(IssueSchema) });

const ProgressRecordSchema = SessionSchema.pick({
  checks: true,
  decisions: true,
  manualEdits: true,
  reviewMarks: true,
  history: true,
}).extend({ aiIssues: z.array(IssueSchema) });

/** Checks both records and puts them back together, or returns null if either is wrong. */
function assemble(file: unknown, progress: unknown): Session | null {
  const fileRecord = FileRecordSchema.safeParse(file);
  const progressRecord = ProgressRecordSchema.safeParse(progress);
  if (!fileRecord.success || !progressRecord.success) return null;
  const { ruleIssues, ...fileParts } = fileRecord.data;
  const { aiIssues, ...progressParts } = progressRecord.data;
  return {
    ...fileParts,
    ...progressParts,
    issues: orderByPosition([...ruleIssues, ...aiIssues]),
  };
}

function openDatabase(factory: IDBFactory | null): Promise<IDBDatabase> {
  if (factory === null)
    return Promise.reject(new Error("IndexedDB is not available"));
  const request = factory.open(DATABASE, 1);
  request.addEventListener("upgradeneeded", () => {
    request.result.createObjectStore(STORE);
  });
  return settle(request);
}

function settle<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.addEventListener("success", () => resolve(request.result));
    request.addEventListener("error", () => reject(request.error));
  });
}

function completion(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.addEventListener("complete", () => resolve());
    transaction.addEventListener("error", () => reject(transaction.error));
    transaction.addEventListener("abort", () => reject(transaction.error));
  });
}
