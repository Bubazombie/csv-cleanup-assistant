import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { countOf } from "@/features/galley/format";

export type SavedReviewSummary = {
  readonly fileName: string;
  readonly total: number;
  readonly resolved: number;
};

/**
 * Offers the review saved in this browser. Discarding asks for confirmation in place, with
 * focus on the confirming button.
 */
export function SavedReviewCard({
  summary,
  onContinue,
  onDiscard,
}: {
  summary: SavedReviewSummary;
  onContinue: () => void;
  onDiscard: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const confirm = useRef<HTMLButtonElement>(null);
  const discard = useRef<HTMLButtonElement>(null);
  const answered = useRef(false);

  useEffect(() => {
    if (confirming) confirm.current?.focus();
    else if (answered.current) discard.current?.focus();
  }, [confirming]);

  const issues = countOf(summary.total, "issue", "issues");
  return (
    <section
      aria-labelledby="saved-title"
      className="flex enter flex-wrap items-center gap-x-6 gap-y-3 rounded-card bg-selected px-5 py-4.5"
    >
      <div className="min-w-0 grow basis-80">
        <h2 id="saved-title" className="m-0 text-17 font-semibold">
          {confirming
            ? `Discard your review of ${summary.fileName}?`
            : "Continue where you left off"}
        </h2>
        <p className="mt-1 text-15 leading-body text-muted">
          {confirming
            ? `Your decisions on its ${issues} will be deleted from this browser. The file itself is not changed.`
            : `${summary.fileName}, ${summary.resolved} of ${issues} resolved. Saved in this browser.`}
        </p>
      </div>
      {confirming ? (
        <div className="flex enter flex-wrap gap-2">
          <Button
            ref={confirm}
            variant="dark"
            onClick={onDiscard}
            className="min-h-11 px-4.5 font-medium"
          >
            Discard it
          </Button>
          <Button
            variant="light"
            onClick={() => {
              answered.current = true;
              setConfirming(false);
            }}
            className="min-h-11 px-4 font-medium"
          >
            Keep it
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button
            variant="dark"
            onClick={onContinue}
            className="min-h-11 px-4.5 font-medium"
          >
            Continue review
          </Button>
          <Button
            ref={discard}
            variant="light"
            onClick={() => setConfirming(true)}
            className="min-h-11 px-4 font-medium"
          >
            Discard
          </Button>
        </div>
      )}
    </section>
  );
}
