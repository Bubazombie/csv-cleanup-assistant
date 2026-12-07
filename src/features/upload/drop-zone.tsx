import { useEffect, useRef, useState } from "react";

import { limitsSummary } from "./upload-error";

const ERROR_ID = "file-error";
const TITLE_ID = "file-title";
const LIMITS_ID = "file-limits";

/**
 * The whole zone is the label of a visually hidden file input, so it opens the file picker on
 * click and on Enter or Space, and its focus ring follows the input's focus.
 */
export function DropZone({
  reading,
  error,
  onFile,
}: {
  reading: string | null;
  error: string | null;
  onFile: (file: File) => void;
}) {
  const [dragging, setDragging] = useState(false);
  const zone = useRef<HTMLLabelElement>(null);
  const latest = useRef({ reading, onFile });

  useEffect(() => {
    latest.current = { reading, onFile };
  });

  // Dropping is a pointer shortcut; the file input is the way in for every other user.
  useEffect(() => {
    const element = zone.current;
    if (element === null) return;
    const over = (event: DragEvent) => {
      event.preventDefault();
      setDragging(true);
    };
    const leave = (event: DragEvent) => {
      const next = event.relatedTarget;
      if (next instanceof Node && element.contains(next)) return;
      setDragging(false);
    };
    const drop = (event: DragEvent) => {
      event.preventDefault();
      setDragging(false);
      const file = event.dataTransfer?.files[0];
      if (file !== undefined && latest.current.reading === null)
        latest.current.onFile(file);
    };
    element.addEventListener("dragenter", over);
    element.addEventListener("dragover", over);
    element.addEventListener("dragleave", leave);
    element.addEventListener("drop", drop);
    return () => {
      element.removeEventListener("dragenter", over);
      element.removeEventListener("dragover", over);
      element.removeEventListener("dragleave", leave);
      element.removeEventListener("drop", drop);
    };
  }, []);

  return (
    <div className="flex grow-3 basis-105 flex-col gap-3">
      <label
        ref={zone}
        className={`relative flex min-h-55 cursor-pointer flex-col items-center justify-center rounded-card border-2 p-8 text-center focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ai hover:border-muted ${
          dragging
            ? "border-solid border-ai bg-selected"
            : "border-dashed border-disabled bg-white"
        }`}
      >
        {reading === null ? (
          <span className="flex flex-col items-center gap-3.5">
            <svg
              aria-hidden="true"
              width="36"
              height="36"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
              <path d="M14 3v5h5" />
              <path d="M12 17v-6" />
              <path d="M9.5 13.5 12 11l2.5 2.5" />
            </svg>
            <span id={TITLE_ID} className="text-20 font-semibold">
              {dragging ? "Drop the file to open it" : "Drop a CSV file here"}
            </span>
            <span className="inline-flex min-h-11 items-center rounded-control bg-ink px-5 font-medium text-white">
              Choose a file
            </span>
            <span id={LIMITS_ID} className="text-14 text-muted">
              {limitsSummary()}
            </span>
          </span>
        ) : (
          <span className="flex items-center gap-2.5 text-18 font-medium">
            <span className="size-3.5 spinner" aria-hidden="true" />
            <span id={TITLE_ID}>Reading {reading}</span>
          </span>
        )}
        <input
          type="file"
          accept=".csv,text/csv"
          aria-labelledby={TITLE_ID}
          aria-describedby={
            [
              reading === null ? LIMITS_ID : null,
              error === null ? null : ERROR_ID,
            ]
              .filter((id) => id !== null)
              .join(" ") || undefined
          }
          onChange={(event) => {
            const [file] = event.target.files ?? [];
            event.target.value = "";
            if (file !== undefined && reading === null) onFile(file);
          }}
          className="absolute size-px opacity-0"
        />
      </label>
      <p id={ERROR_ID} className="m-0">
        {error !== null && (
          <span className="flex enter items-start gap-2.5 rounded-panel bg-rule-tint px-3.5 py-3 text-15 leading-body text-ink">
            <svg
              aria-hidden="true"
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="mt-0.5 flex-none text-rule"
            >
              <circle cx="12" cy="12" r="9" />
              <path d="M12 7.5v5.5" />
              <path d="M12 16.5h.01" />
            </svg>
            <span>{error}</span>
          </span>
        )}
      </p>
    </div>
  );
}
