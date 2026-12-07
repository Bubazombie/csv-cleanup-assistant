import { type RefObject } from "react";

import { Button } from "@/components/ui/button";
import { ChangeMarkLines, TONE_TINT } from "@/components/ui/change-mark";
import { GRID } from "@/components/ui/grid";

import { DropZone } from "./drop-zone";
import { SavedReviewCard, type SavedReviewSummary } from "./saved-review-card";

const PAGE =
  "mx-auto flex w-full max-w-280 flex-1 flex-col px-4 pt-8 pb-12 md:px-8";

export function StartScreen({
  heading,
  reading,
  error,
  saved,
  onFile,
  onSample,
  onContinue,
  onDiscard,
}: {
  heading: RefObject<HTMLHeadingElement | null>;
  reading: string | null;
  error: string | null;
  saved: SavedReviewSummary | null;
  onFile: (file: File) => void;
  onSample: () => void;
  onContinue: () => void;
  onDiscard: () => void;
}) {
  return (
    <main className={`${PAGE} gap-8 md:gap-10 md:pt-14 md:pb-16`}>
      {saved !== null && (
        <SavedReviewCard
          summary={saved}
          onContinue={onContinue}
          onDiscard={onDiscard}
        />
      )}
      <div className="max-w-190">
        <h1
          ref={heading}
          tabIndex={-1}
          className="m-0 text-34 leading-hero font-bold tracking-brand text-balance md:text-48"
        >
          Proofread a CSV before anyone relies on it.
        </h1>
        <p className="mt-4 text-18 leading-copy text-muted">
          Galley finds duplicates, inconsistent values, missing data and
          suspicious records, and suggests a fix wherever one is safe. Nothing
          in your file changes until you approve it.
        </p>
      </div>

      <ExampleRow />

      <div className="flex flex-wrap gap-8">
        <DropZone reading={reading} error={error} onFile={onFile} />
        <div className="flex grow-2 basis-75 flex-col gap-7">
          <div>
            <h2 className="m-0 text-18 font-semibold">No file at hand?</h2>
            <p className="mt-1.5 mb-3 text-16 leading-copy text-muted">
              Try 80 sample real-estate listings with problems planted on
              purpose.
            </p>
            <Button
              variant="outline"
              onClick={onSample}
              className="min-h-11 px-4.5 font-medium"
            >
              Open the sample file
            </Button>
          </div>
          <div>
            <h2 className="m-0 text-18 font-semibold">Where your data goes</h2>
            <p className="mt-1.5 text-16 leading-copy text-muted">
              The file stays in this browser tab. The AI checks receive
              summaries of your columns and the pairs of rows that look like
              duplicates, never the whole file. Nothing is stored on a server.
            </p>
          </div>
        </div>
      </div>

      <ol className="flex flex-wrap gap-x-12 gap-y-5 border-t border-line pt-6 text-16 leading-body text-muted">
        <li className="grow basis-55">
          <span className="font-semibold text-ink">1. Upload.</span> Galley
          reads the file and profiles every column.
        </li>
        <li className="grow basis-55">
          <span className="font-semibold text-ink">2. Review.</span> Every
          suggested change is marked in place, with its reason.
        </li>
        <li className="grow basis-55">
          <span className="font-semibold text-ink">3. Export.</span> Download
          the clean file and a log of every change.
        </li>
      </ol>
    </main>
  );
}

const EXAMPLE_MARK =
  "-mx-1.25 inline-flex flex-col gap-0.5 rounded-mark px-1.25 py-0.75 leading-mark";

/** One illustrative row that shows how changes are marked, before any file is opened. */
function ExampleRow() {
  return (
    <figure className="m-0 overflow-hidden rounded-panel border border-line">
      <div
        role="region"
        aria-label="Example row"
        tabIndex={0}
        className="overflow-x-auto"
      >
        <table className={`${GRID.table} min-w-215`}>
          <caption className="sr-only">
            An example row with two suggested changes
          </caption>
          <thead>
            <tr>
              <th scope="col" className={GRID.headLine}>
                Line
              </th>
              {["listing_id", "address", "city"].map((name) => (
                <th key={name} scope="col" className={GRID.headCell}>
                  {name}
                </th>
              ))}
              <th scope="col" className={`${GRID.headCell} ${GRID.numeric}`}>
                list_price
              </th>
              <th scope="col" className={GRID.headCell}>
                status
              </th>
              <th scope="col" className={`${GRID.headCell} ${GRID.numeric}`}>
                year_built
              </th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row" className={`${GRID.bodyLine} h-13 bg-white`}>
                11
              </th>
              <td className={`${GRID.cell} h-13`}>CO-1010</td>
              <td className={`${GRID.cell} h-13`}>3332 Bristlecone St</td>
              <td className={`${GRID.cell} h-13`}>Littleton</td>
              <td className={`${GRID.cell} ${GRID.numeric} h-13`}>
                <span className={`${EXAMPLE_MARK} ${TONE_TINT.rule}`}>
                  <ChangeMarkLines
                    after="1283000"
                    before="$1,283,000"
                    tone="rule"
                    size="cell"
                  />
                </span>
              </td>
              <td className={`${GRID.cell} h-13`}>
                <span className={`${EXAMPLE_MARK} ${TONE_TINT.ai}`}>
                  <ChangeMarkLines
                    after="Active"
                    before="ACT"
                    tone="ai"
                    size="cell"
                  />
                </span>
              </td>
              <td className={`${GRID.cell} ${GRID.numeric} h-13`}>1982</td>
            </tr>
          </tbody>
        </table>
      </div>
      <figcaption className="border-t border-line px-4 py-3 text-14 leading-body text-muted">
        In red, a rule writes the price the way the rest of the column does. In
        blue, the AI reads ACT as Active. You accept or reject each change.
      </figcaption>
    </figure>
  );
}
