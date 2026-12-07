import { err, type Result } from "@/lib/result";

import { type OpenedFile } from "@/features/galley/opened-file";

import { type PrepareFile, type PrepareRequest } from "./prepare-file";
import { type UploadError } from "./upload-error";

/** Runs prepareFile in a Web Worker that lives for one file. */
export const prepareInWorker: PrepareFile = (request: PrepareRequest) =>
  new Promise((resolve) => {
    const worker = new Worker(new URL("./prepare.worker.ts", import.meta.url), {
      type: "module",
    });
    const finish = (result: Result<OpenedFile, UploadError>) => {
      worker.terminate();
      resolve(result);
    };
    worker.addEventListener(
      "message",
      (event: MessageEvent<Result<OpenedFile, UploadError>>) =>
        finish(event.data),
    );
    worker.addEventListener("error", () =>
      finish(err({ kind: "unreadable", fileName: request.fileName })),
    );
    worker.postMessage(request);
  });
