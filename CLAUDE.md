@AGENTS.md

# CSV Cleanup Assistant

Web app that takes a CSV upload, finds data-quality problems (duplicates, inconsistent values, missing data, suspicious records) with deterministic rules plus an LLM, and lets the user review, accept, reject or edit every suggested change before exporting a clean file and a change log.

## Non-negotiables

- Nothing changes without the user's explicit approval. The original dataset is immutable; edits live in a separate, reversible layer.
- The model never invents data. A missing value gets a suggestion only when it can be derived from other values in the same row, and the rationale says how. Otherwise it is flagged for manual review.
- Uploaded data is never stored or logged on the server. Cell values must not appear in logs, error reports or analytics. Only the summaries the analysis needs are sent to the model provider, and the UI says so before the analysis starts.
- The API key exists only in server-side environment variables. Never read, print or commit `.env*` files, except `.env.example`.
- Commits, code, comments, docs and UI copy carry no tool authorship attribution: no `Co-Authored-By` trailers, no "generated with" notes. Code comments and commit messages never name CLAUDE.md, Claude or Anthropic: refer to this file as "the agent guidelines" and to the LLM provider as "the model provider", including when giving the reason for a dependency. Identifiers, file names, imports, environment variables and setup docs may name the model provider where the product integrates it (for example the SDK package, the adapter module and `ANTHROPIC_API_KEY`).

## Commands

- `npm run dev`: development server
- `npm run check`: format check, lint, typecheck, unit and integration tests with coverage thresholds. Must pass before every commit.
- `npm run test`: unit and integration tests (Vitest)
- `npm run test:watch`: unit and integration tests in watch mode
- `npm run test:coverage`: unit and integration tests with coverage thresholds
- `npm run test:e2e`: end-to-end tests (Playwright, fake AI adapter)
- `npm run lint`: ESLint
- `npm run typecheck`: generate Next.js route types, then type-check with `tsc`
- `npm run format`: format all files (Prettier)
- `npm run format:check`: check formatting without writing
- `npm run build`: production build
- `npm run start`: serve the production build
- `npm run ai:live-check`: manual check of the real model on the sample: findings, tokens, duration and cost per task. Calls the model provider and costs money; needs `ANTHROPIC_API_KEY`. Not part of CI or the test suite.

Keep this list in sync with `package.json`.

## Stack

Next.js 16 (App Router), React 19, TypeScript (strict), Tailwind CSS v4, Node 24, npm, Zod, Papa Parse, Anthropic TypeScript SDK with structured outputs, Vitest with Testing Library, Playwright with axe, deployed on Vercel.

Before using a Next.js API, read the matching page in `node_modules/next/dist/docs/` (see AGENTS.md). For every other library, check its current documentation before writing code; do not rely on memory for APIs or versions.

## Architecture

```
src/
  app/            Routes, layouts and route handlers. Thin: validate input, call a use case, map the result.
  core/           Pure domain logic. No React, Next.js, network, storage, clock or randomness (inject them).
  server/         Server-only code (`import "server-only"`): use cases, AI port and adapters, prompts.
  features/       UI by feature (upload, preview, analysis, review, export): components, hooks, view state.
  components/ui/  Reusable, accessible primitives built on the design tokens.
  lib/            Small framework-agnostic helpers shared by client and server.
```

- Dependency rule: `core` may import only from `lib`. `server` and `features` may import `core` and `lib`. `features` never imports `server`.
- The AI provider sits behind an interface in `server/ai/`. Only its adapter imports the SDK. A fake adapter, selected with `AI_PROVIDER=fake`, serves tests and local work without a key.
- Limits (file size, rows, columns, requests) live in one config module and are enforced on both client and server.

Data flow: the browser parses the CSV without blocking the UI → `core` profiles the columns and runs the rule detectors → the client sends compact summaries (column profiles, distinct values, candidate duplicate pairs) to route handlers → the AI adapter returns structured findings → `core` validates them against the dataset and merges them into suggestions → the user reviews them → `core` applies the approved edits and builds the export and the change log.

The working session (dataset, suggestions, decisions, manual edits) autosaves to IndexedDB in the browser only. "Start over" clears it.

## Domain vocabulary

Use these names in code: `Dataset`, `Column`, `Row`, `CellRef` (rowId, columnId), `Issue` (kind: `duplicate` | `inconsistent` | `missing` | `suspicious` | `format`), `Suggestion` (proposed change, rationale, source: `rule` | `ai`, confidence), `Change` (`set-cell` | `delete-row`: what a Suggestion proposes), `Decision` (`accepted` | `rejected` | `edited`), `ManualEdit`, `ReviewMark` (resolves a flag-only Issue, one without a Suggestion, without changing data; editing one of its cells also resolves it), `IssueStatus` (`open` | `decided` | `edited` | `reviewed`: derived from the Decisions, ManualEdits and ReviewMarks), `ChangeLog`.

## AI integration

- Send summaries, never the whole file. Split the analysis into small requests per task, so progress is visible and every request stays far below the platform timeout.
- Responses use the API's structured outputs (JSON schema) and are validated again with Zod. Findings that reference unknown rows, columns or values are dropped and counted.
- Model name, limits and timeouts come from config, never from literals. Retry only on 429 and 5xx, with backoff. User-facing errors are plain and say what to do next.
- Prompts live in versioned files next to the adapter, with their schemas. Every prompt change is covered by fixture tests: the prompt built from a fixture summary, and recorded model responses parsed by the schema.
- Tests never call the real API.

## UI and UX

- Build only what the approved design shows. Design tokens live in the Tailwind theme: no ad-hoc colors, spacing or font sizes.
- WCAG 2.2 AA: full keyboard support, visible focus, labelled controls, status changes announced through live regions, color never the only signal, reduced motion respected.
- Responsive from 360 px wide phones to wide desktops.
- Every async view has loading, empty, error and success states.
- UI copy in English, plain and specific. No hype words, no emoji.

## Code standards

- TypeScript strict. No `any`, no non-null assertions, no `@ts-ignore`. Validate every external input (files, requests, model output, stored sessions) with Zod at the boundary.
- SOLID, DRY and KISS: small pure functions, one responsibility per module, composition over flags. No speculative abstractions.
- Names say what things are. Comments explain why, never what. No commented-out code and no TODO comments.
- Domain functions return typed results; throw only for programmer errors. Never swallow an error.
- Every new dependency needs a reason in the commit body. Prefer the platform.

## Testing

- Every change ships with its tests in the same commit. Unit tests sit next to the code as `*.test.ts` or `*.test.tsx`.
- `core`: cover every rule, edge case and boundary (empty file, header only, single row, unicode, quoted delimiters, very long values). Coverage thresholds are enforced in the Vitest config, with `core` at 95% lines and branches.
- Route handlers: integration tests with the fake adapter, including invalid input, timeouts and malformed model output.
- Components: Testing Library queries by role and accessible name, user-event for interaction, axe for accessibility.
- E2E: the main journey (upload the sample, analyze, review, export) on desktop and mobile viewports, with axe checks.
- Run the whole suite before every commit, not only the tests you touched.

## Git

- Branch `main`. Conventional Commits (`feat`, `fix`, `test`, `refactor`, `docs`, `chore`, `ci`, `build`, `style`): imperative, lowercase subject of at most 72 characters, body explaining why when it is not obvious.
- One logical change per commit, and every commit passes `npm run check`. Never commit build output, secrets or `.env*` files except `.env.example`.
- Before each commit, review your own diff against this file and fix what you find.
- Never push, force-push, rewrite history or change git config unless asked.

## Workflow

- Read the relevant code and docs before changing anything. Find the root cause of a bug before touching code; never patch symptoms.
- Stay inside the task's scope. If something else needs attention, report it instead of changing it.
- Record significant technical decisions as short ADRs in `docs/adr/`.
- End every task with a report: what changed, the commits made, test results, and anything left open.
