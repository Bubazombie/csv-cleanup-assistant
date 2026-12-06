# 1. Immutable dataset with a separate review layer

- Status: accepted
- Date: 2026-12-06

## Context

Nothing may change without the user's explicit approval, and every change has to be reversible and explained in a change log. Suggestions come from rules and from a model, several can target the same cell, and the user can accept, reject or edit each one, or type a value by hand. The working session is saved in the browser and must survive a reload.

## Decision

The parsed `Dataset` is never modified. Everything the user decides lives beside it in a review layer: `Decision`s keyed by suggestion, `ManualEdit`s keyed by cell, and `ReviewMark`s for flag-only issues. `applyReview` is a pure function that reads the dataset, the issues and that layer and returns a new dataset, the `ChangeLog` and the approved changes it could not apply.

Precedence per cell is fixed: a manual edit, then an edited suggestion, then an accepted one. Deleting a row discards the other changes to that row, and the log says how many. IDs come only from positions in the file and from what a detector targets, so the same file always yields the same IDs and a saved review layer still matches a fresh analysis.

## Consequences

- Undo, redo and "start over" are changes to the review layer only; the original data is always at hand for comparison and export of the log.
- The change log is derived, never edited by hand, so it cannot drift from the data.
- The review layer is small, which keeps the saved session light, but it is only meaningful together with the same file. Restoring a session validates both with Zod.
- Changes that cannot apply (a deleted row, an unknown cell, an overridden suggestion) are returned with a reason so the UI can show them instead of losing them.
- Applying the review copies the rows each time. At 10,000 rows by 50 columns this is cheap, and it keeps the function pure and easy to test.
