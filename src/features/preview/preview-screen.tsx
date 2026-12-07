import { type RefObject } from "react";

import { Button } from "@/components/ui/button";
import { GRID } from "@/components/ui/grid";
import { NUMERIC_COLUMN_TYPES } from "@/core/profile/column-profile";
import { countOf, formatFileSize, typeLabel } from "@/features/galley/format";
import { type OpenedFile } from "@/features/galley/opened-file";

const PREVIEW_ROWS = 6;

export function PreviewScreen({
  file,
  heading,
  onCheck,
  onChooseAnother,
}: {
  file: OpenedFile;
  heading: RefObject<HTMLHeadingElement | null>;
  onCheck: () => void;
  onChooseAnother: () => void;
}) {
  const { dataset, profiles } = file;
  const rows = dataset.rows.slice(0, PREVIEW_ROWS);
  const columns = dataset.columns.map((column) => {
    const type = profiles.find(
      (profile) => profile.columnId === column.id,
    )?.inferredType;
    return {
      column,
      type: type === undefined ? null : typeLabel(type),
      numeric: type !== undefined && NUMERIC_COLUMN_TYPES.includes(type),
    };
  });

  return (
    <main className="mx-auto flex w-full max-w-280 flex-1 enter flex-col gap-6 px-4 pt-8 pb-12 md:px-8 md:pt-10 md:pb-14">
      <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
        <div className="min-w-0 grow basis-80">
          <h1
            ref={heading}
            tabIndex={-1}
            className="m-0 font-mono text-26 font-medium tracking-heading wrap-anywhere"
          >
            {file.fileName}
          </h1>
          <p className="mt-1.5 text-16 text-muted">
            {countOf(dataset.rows.length, "row", "rows")},{" "}
            {countOf(dataset.columns.length, "column", "columns")},{" "}
            {formatFileSize(file.fileBytes)}.{" "}
            {rows.length === 1
              ? "This is the first row."
              : `These are the first ${rows.length} rows.`}
          </p>
        </div>
        <Button
          variant="ghost"
          onClick={onChooseAnother}
          className="min-h-11 px-3.5 text-15"
        >
          Choose another file
        </Button>
      </div>

      <div
        role="region"
        aria-label={`First rows of ${file.fileName}`}
        tabIndex={0}
        className="overflow-auto rounded-panel border border-line"
      >
        <table className={GRID.table}>
          <caption className="sr-only">
            The first rows of {file.fileName}
          </caption>
          <thead>
            <tr>
              <th scope="col" className={GRID.headLine}>
                Line
              </th>
              {columns.map(({ column, type, numeric }) => (
                <th
                  key={column.id}
                  scope="col"
                  className={`${GRID.headCell} ${numeric ? GRID.numeric : ""}`}
                >
                  <span className="block text-14 font-semibold">
                    {column.name}
                  </span>
                  {type !== null && (
                    <span className="mt-0.5 block text-12 font-normal text-muted">
                      {type}
                    </span>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <th scope="row" className={`${GRID.bodyLine} h-13 bg-white`}>
                  {row.line}
                </th>
                {columns.map(({ column, numeric }) => (
                  <td
                    key={column.id}
                    className={`${GRID.cell} h-13 ${numeric ? GRID.numeric : ""}`}
                  >
                    {row.values[column.index]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <section
        aria-labelledby="next-title"
        className="flex flex-wrap gap-x-10 gap-y-5 rounded-card bg-selected p-6"
      >
        <div className="min-w-0 grow-3 basis-105">
          <h2
            id="next-title"
            className="m-0 text-20 font-bold tracking-heading"
          >
            What happens when you check it
          </h2>
          <ol className="mt-3.5 flex flex-col gap-3 text-16 leading-body text-muted">
            <li>
              <span className="font-semibold text-ink">
                1. Rules check every value, here in your browser.
              </span>{" "}
              Formats, spacing, exact duplicates and outliers show up right
              away.
            </li>
            <li>
              <span className="font-semibold text-ink">
                2. Four AI checks run on an AI model provider.
              </span>{" "}
              They look for values that mean the same thing, rows that repeat
              with small differences, missing values that other columns can fill
              and values that can&apos;t be true.
            </li>
          </ol>
          {/* Must stay true to what the analysis routes receive: see src/core/analysis. */}
          <p className="mt-3.5 text-15 leading-copy text-muted">
            The AI checks receive summaries of your columns, including their
            most common values, and the pairs of rows that look like duplicates.
            The whole file stays in this tab, and nothing is stored.
          </p>
        </div>
        <div className="flex grow basis-55 items-end justify-end">
          <Button
            variant="dark"
            onClick={onCheck}
            className="inline-flex min-h-12 items-center justify-center px-6 text-16 font-semibold"
          >
            Check this file
          </Button>
        </div>
      </section>
    </main>
  );
}
