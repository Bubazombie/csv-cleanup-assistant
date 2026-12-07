import { useCallback, useEffect, useState } from "react";

import { type Session } from "@/core/model/session";
import { issueStatuses } from "@/core/review/issue-status";

import { type SavedReviewSummary } from "@/features/upload/saved-review-card";

import { type SessionStore } from "./session-store";

export type SavedReview =
  | { readonly status: "checking" }
  | { readonly status: "none" }
  | { readonly status: "unavailable" }
  | {
      readonly status: "found";
      readonly session: Session;
      readonly summary: SavedReviewSummary;
    };

/** Looks for a saved review once, and forgets it when it is discarded or replaced. */
export function useSavedReview(store: SessionStore) {
  const [saved, setSaved] = useState<SavedReview>({ status: "checking" });

  useEffect(() => {
    let current = true;
    void store.load().then((result) => {
      if (!current) return;
      if (!result.ok) setSaved({ status: "unavailable" });
      else if (result.value === null) setSaved({ status: "none" });
      else
        setSaved({
          status: "found",
          session: result.value,
          summary: summarize(result.value),
        });
    });
    return () => {
      current = false;
    };
  }, [store]);

  const forget = useCallback(
    () =>
      setSaved((current) =>
        current.status === "unavailable" ? current : { status: "none" },
      ),
    [],
  );
  return { saved, forget };
}

function summarize(session: Session): SavedReviewSummary {
  const statuses = issueStatuses(session.issues, session);
  const resolved = [...statuses.values()].filter(
    (status) => status !== "open",
  ).length;
  return {
    fileName: session.fileName,
    total: session.issues.length,
    resolved,
  };
}
