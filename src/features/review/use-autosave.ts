import { useEffect, useRef } from "react";

import { type SessionStore } from "@/features/session/session-store";

import { toSession, type ReviewState } from "./review-state";

const SAVE_DELAY_MS = 500;

/**
 * Saves the review in this browser shortly after each change, and at once when the page is
 * hidden. A failed save is reported, so the user learns once that nothing is being kept.
 */
export function useAutosave(
  state: ReviewState,
  store: SessionStore,
  onUnavailable: () => void,
) {
  const { issues, checks, review, history } = state;
  const latest = useRef(state);
  const report = useRef(onUnavailable);

  useEffect(() => {
    latest.current = state;
    report.current = onUnavailable;
  });

  useEffect(() => {
    const save = () => {
      void store.save(toSession(latest.current)).then((result) => {
        if (!result.ok) report.current();
      });
    };
    const timer = window.setTimeout(save, SAVE_DELAY_MS);
    window.addEventListener("pagehide", save);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pagehide", save);
    };
  }, [store, issues, checks, review, history]);
}
