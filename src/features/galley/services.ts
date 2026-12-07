import { type PrepareFile } from "@/features/upload/prepare-file";
import { prepareInWorker } from "@/features/upload/prepare-in-worker";
import {
  createSessionStore,
  type SessionStore,
} from "@/features/session/session-store";

/** What the app needs from the outside world, so tests can replace each part. */
export type Services = {
  readonly prepareFile: PrepareFile;
  readonly loadSample: () => Promise<File>;
  readonly fetch: typeof globalThis.fetch;
  readonly sessionStore: SessionStore;
  /** Today's date in ISO form, which validation checks treat as the present. */
  readonly today: () => string;
  readonly download: (fileName: string, content: string) => void;
};

export const SAMPLE_URL = "/samples/listings.csv";

export function browserServices(): Services {
  return {
    prepareFile: prepareInWorker,
    loadSample: async () => {
      const response = await fetch(SAMPLE_URL);
      if (!response.ok) throw new Error(`Sample answered ${response.status}`);
      const blob = await response.blob();
      return new File([blob], "listings.csv", { type: "text/csv" });
    },
    fetch: (...args) => globalThis.fetch(...args),
    sessionStore: createSessionStore(),
    today: () => localDate(new Date()),
    download: downloadText,
  };
}

/** The user's calendar date, not UTC's: late in the evening they differ. */
export function localDate(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Saves text as a file through a temporary link; the data never leaves the browser. */
function downloadText(fileName: string, content: string) {
  const url = URL.createObjectURL(
    new Blob([content], { type: "text/csv;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}
