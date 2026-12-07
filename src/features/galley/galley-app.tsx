"use client";

import { useCallback, useEffect, useReducer, useRef, useState } from "react";

import { AppBar } from "@/components/ui/app-bar";
import { Toast } from "@/components/ui/toast";
import { PreviewScreen } from "@/features/preview/preview-screen";
import { ReviewScreen } from "@/features/review/review-screen";
import { useSavedReview } from "@/features/session/use-saved-review";
import { openFile } from "@/features/upload/open-file";
import { StartScreen } from "@/features/upload/start-screen";
import { uploadErrorMessage } from "@/features/upload/upload-error";

import { appReducer, INITIAL_APP_STATE } from "./app-state";
import { countOf } from "./format";
import { browserServices, type Services } from "./services";
import { useAnnouncer } from "./use-announcer";

export const NOT_SAVING_MESSAGE =
  "This browser is not saving your review, so it will be lost if you close or reload this tab.";

/** The one page of the app: start, preview and review, as a state machine. */
export function GalleyApp({ services }: { services?: Services }) {
  const [svc] = useState(() => services ?? browserServices());
  const [state, dispatch] = useReducer(appReducer, INITIAL_APP_STATE);
  const [announcement, announce] = useAnnouncer();
  const { saved, forget } = useSavedReview(svc.sessionStore);
  const [toast, setToast] = useState<string | null>(null);
  const warnedNotSaving = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);

  const showToast = useCallback(
    (message: string) => {
      setToast(message);
      announce(message);
    },
    [announce],
  );
  const warnNotSaving = useCallback(() => {
    if (warnedNotSaving.current) return;
    warnedNotSaving.current = true;
    showToast(NOT_SAVING_MESSAGE);
  }, [showToast]);
  const hideToast = useCallback(() => setToast(null), []);

  useEffect(() => {
    if (saved.status === "unavailable") warnNotSaving();
  }, [saved.status, warnNotSaving]);

  // After a step changes at the user's request, focus goes to the new step's heading.
  useEffect(() => {
    if (moved.current) heading.current?.focus();
  }, [state.step]);

  const go = (action: Parameters<typeof dispatch>[0]) => {
    moved.current = true;
    dispatch(action);
  };

  const open = async (file: File) => {
    dispatch({ type: "reading", fileName: file.name });
    announce(`Reading ${file.name}`);
    const result = await openFile(file, svc.prepareFile);
    if (!result.ok) {
      dispatch({ type: "failed", error: result.error });
      announce(uploadErrorMessage(result.error));
      return;
    }
    const { dataset } = result.value;
    go({ type: "opened", file: result.value });
    announce(
      `${file.name} is open. ${countOf(dataset.rows.length, "row", "rows")}, ${countOf(dataset.columns.length, "column", "columns")}.`,
    );
  };

  const openSample = async () => {
    dispatch({ type: "reading", fileName: "listings.csv" });
    try {
      await open(await svc.loadSample());
    } catch {
      const error = { kind: "unreadable", fileName: "listings.csv" } as const;
      dispatch({ type: "failed", error });
      announce(uploadErrorMessage(error));
    }
  };

  const discardSaved = async () => {
    const cleared = await svc.sessionStore.clear();
    if (!cleared.ok) warnNotSaving();
    forget();
    announce("The saved review was discarded.");
    heading.current?.focus();
  };

  const startOver = async () => {
    go({ type: "start-over" });
    forget();
    const cleared = await svc.sessionStore.clear();
    if (!cleared.ok) warnNotSaving();
  };

  return (
    <div
      className={`flex flex-col text-ink ${state.step === "review" ? "h-dvh min-h-160" : "min-h-dvh"}`}
    >
      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>
      {state.step === "start" && (
        <>
          <AppBar taglineOnNarrow />
          <StartScreen
            heading={heading}
            reading={state.reading}
            error={
              state.error === null ? null : uploadErrorMessage(state.error)
            }
            saved={saved.status === "found" ? saved.summary : null}
            onFile={(file) => void open(file)}
            onSample={() => void openSample()}
            onContinue={() => {
              if (saved.status === "found")
                go({ type: "restore", session: saved.session });
            }}
            onDiscard={() => void discardSaved()}
          />
        </>
      )}
      {state.step === "preview" && (
        <>
          <AppBar taglineOnNarrow />
          <PreviewScreen
            file={state.file}
            heading={heading}
            onCheck={() => go({ type: "check", file: state.file })}
            onChooseAnother={() => go({ type: "choose-another" })}
          />
        </>
      )}
      {state.step === "review" && (
        <ReviewScreen
          origin={state.origin}
          services={svc}
          heading={heading}
          announce={announce}
          showToast={showToast}
          onNotSaving={warnNotSaving}
          onStartOver={() => void startOver()}
        />
      )}
      {toast !== null && <Toast message={toast} onDone={hideToast} />}
    </div>
  );
}
