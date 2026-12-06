# 3. The model proposes, the code executes

- Status: accepted
- Date: 2026-12-06

## Context

ADR 0002 gives the model the problems that need judgement about meaning. The model must never invent data, and uploaded data must not leave the browser except as the summaries the analysis needs. A model can still return a value that no row holds, name a column that does not exist, or state a rule that the data contradicts. Any value it writes directly into a cell is one the code cannot check.

## Decision

The model never receives the whole file and never returns a cell value. It returns structured findings that the code checks against the dataset and then carries out. The analysis is four small requests, one per task, each validated by a Zod schema on both sides of the request:

- **consistency**: each categorical column with its distinct values and counts, capped. The model returns groups of values that mean the same thing, each with a canonical value. Every value in a group, the canonical one included, must be one of the column's existing values, so a group can only map existing values onto other existing values.
- **duplicates**: the near-duplicate candidate pairs from the rules, each with only the values of its two rows. The model judges each pair and names the row to keep. A judgement about a pair that was not sent, or that keeps a row outside the pair, is dropped.
- **derivations**: the column profiles and the names of the columns with missing values. The model returns formulas from a closed set: one of add, subtract, multiply or divide on two other columns of the same row, then rounding. The code evaluates a formula only where the target is missing and both operands are present. Before that, it checks the formula against the rows where all three values are present; a formula that reproduces too few of them is unreliable and unused. Missing values without a derivation stay flagged.
- **validations**: the column profiles and an injected today. The model returns rules from a closed set: a numeric range, a date range relative to today (also for columns of years), a comparison between two columns, and an arithmetic relation with a relative tolerance. The code evaluates them over every row and raises flag-only Issues. A rule that flags more than a configured share of rows is unreliable and discarded.

Formulas are flat because structured outputs cannot express recursive schemas, and because a flat formula is easy to check and to explain in a rationale.

Input builders, finding schemas, evaluators and the conversion into Issues with source `ai` live in `src/core/analysis`, pure and tested. Conversions drop and count findings that reference unknown columns, rows or values, and count unreliable rules and formulas separately.

A model Issue that adds nothing to the rule Issues is left out and counted as redundant: one that proposes the same change as a rule Issue, or only flags a cell that a rule Issue already covers. A model suggestion for a cell that a rule only flags is kept, because it adds a fix (a derivable missing value). A different value for a cell that a rule already fixes is kept too, and the conflict finder presents the choice.

## Consequences

- Every suggested value is either one the column already holds or one the code computed from the same row, and every rationale for a computed value shows the formula, the row's numbers and how often the formula holds.
- The model's output is small and cheap: groups, judgements and rules rather than values for every row.
- Problems the closed sets cannot express, such as a text pattern or a formula over three columns, are out of reach until the sets grow; each addition needs an evaluator and tests.
- The year 2090 in the sample is flagged by both a validation rule and the outlier rule. The rule Issue is kept and the model finding is counted as redundant.
- The counts of dropped, unreliable and redundant findings show how well the model followed the contract, without logging any cell value.
