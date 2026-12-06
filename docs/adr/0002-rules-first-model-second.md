# 2. Rules first, model second

- Status: accepted
- Date: 2026-12-06

## Context

The app finds duplicates, inconsistent values, missing data and suspicious records. Many of these problems can be detected exactly: an identical row, a placeholder such as N/A, stray whitespace, a price written as $450,000 in a column of plain numbers. Others need judgement about meaning: ACT and Active, Closed and Sold, two rows describing the same house with differently written addresses, or a missing value that can be computed from other values in the row. Uploaded data must not leave the browser except as the summaries the analysis needs, and the model must never invent data.

## Decision

Deterministic rules in `src/core` run first, in the browser, on the whole dataset. Each rule proposes a suggestion only when the fix is unambiguous and otherwise flags the issue. Confidence is 1 for exact checks and lower for heuristics, and every threshold lives in the analysis config. The rules cover exact duplicates, missing values and placeholders, whitespace, variants that differ only by case, spacing or punctuation, type and format mismatches, numeric outliers, lost leading zeros, and email and phone formats.

The model runs second, on compact summaries the rules produce: column profiles with formats and top values, and near-duplicate candidate pairs found by blocking. It handles what needs meaning: semantic variants, judging candidate duplicates, values derivable from the same row (with the derivation as rationale), and suspicious values that only make sense in context. Its findings are validated against the dataset before they become suggestions.

## Consequences

- Most issues are found without a model call, instantly and for free, and the same file always gives the same rule findings.
- The model sees summaries, never the full file, which keeps requests small and limits what leaves the browser.
- Rules stay conservative: a value the rules cannot rewrite with certainty, such as a date that could be day-first or month-first in an unsettled column, is flagged rather than guessed.
- Some problems are found by both layers, for example a missing value the rules flag and the model can derive. The review shows both, and the conflict finder reports cells where suggestions disagree.
- The sample dataset's manifest records which planted problems each layer must catch, so a change to the rules shows up as a failing test.
