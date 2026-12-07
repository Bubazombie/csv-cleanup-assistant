import { type Session } from "@/core/model/session";

import { type ReviewOrigin } from "@/features/review/review-state";
import { type UploadError } from "@/features/upload/upload-error";

import { type OpenedFile } from "./opened-file";

/** The three steps of the page, each with only the state it needs. */
export type AppState =
  | {
      readonly step: "start";
      /** The name of the file being read, while it is read. */
      readonly reading: string | null;
      readonly error: UploadError | null;
    }
  | { readonly step: "preview"; readonly file: OpenedFile }
  | { readonly step: "review"; readonly origin: ReviewOrigin };

export type AppAction =
  | { type: "reading"; fileName: string }
  | { type: "failed"; error: UploadError }
  | { type: "opened"; file: OpenedFile }
  | { type: "choose-another" }
  | { type: "check"; file: OpenedFile }
  | { type: "restore"; session: Session }
  | { type: "start-over" };

export const INITIAL_APP_STATE: AppState = {
  step: "start",
  reading: null,
  error: null,
};

export function appReducer(state: AppState, action: AppAction): AppState {
  switch (action.type) {
    case "reading":
      return { step: "start", reading: action.fileName, error: null };
    case "failed":
      return { step: "start", reading: null, error: action.error };
    case "opened":
      // A file that finishes reading after the user moved on is ignored.
      return state.step === "start" && state.reading !== null
        ? { step: "preview", file: action.file }
        : state;
    case "check":
      return { step: "review", origin: { kind: "fresh", file: action.file } };
    case "restore":
      return {
        step: "review",
        origin: { kind: "restored", session: action.session },
      };
    case "choose-another":
    case "start-over":
      return INITIAL_APP_STATE;
  }
}
