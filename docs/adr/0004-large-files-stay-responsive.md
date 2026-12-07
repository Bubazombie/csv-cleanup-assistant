# 4. Large files stay responsive

- Status: accepted
- Date: 2026-12-06

## Context

A file at the limits has 10,000 rows and 50 columns. On a generated file of that size, parsing takes about 50 ms, the rules 1.0 to 2.6 s and the near-duplicate search about 650 ms; the rules found 24,364 issues. Rendering the review with every row and every issue froze the page for more than 30 s in a development build. Saving the session copies the dataset and every issue, about 340 ms of structured cloning on the main thread.

## Decision

- Parsing, the rules and the near-duplicate search run in a Web Worker created for each file. The page receives the parsed dataset, the profiles, the rule issues and the candidate pairs, and passes the pairs to `runAnalysis` so it does not search again.
- The review table is windowed: rows have a fixed height and only those in view, with a few around them, are in the DOM. The table states its full row count with `aria-rowcount`, and each row its position with `aria-rowindex`. Scrolling to a selection uses the row height, so it works for rows that are not rendered.
- The issue list renders 50 issues at a time, with buttons to show earlier and later issues, and moves its window to the selection when the selection leaves it. Buttons, rather than infinite scrolling, keep every issue reachable by keyboard and screen readers.
- The saved session is two IndexedDB records: the file, its profiles and its rule issues, written once per review, and the model issues, check states and decisions, written after each change.
- The review's core functions skip work that a file does not need, and take the statuses and conflicts their caller already computed.

## Consequences

Measured on a production build at the limits:

- Opening the file: no long task while the worker runs; one task of about 260 ms when the page receives its result.
- Opening the review: one task of 0.6 to 0.9 s, then about 80 ms each time a model check adds its issues, and about 250 ms for the first save.
- A decision: about 60 ms of main-thread work.

Small files behave as before: every issue of the sample is in the first page of the list, and its table fits in the window. A restored review of a large file that tries the near-duplicate check again searches for pairs on the main thread, because the pairs are not saved.
