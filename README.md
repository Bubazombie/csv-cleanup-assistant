# Galley

Galley proofreads a CSV file. It finds duplicates, inconsistent values, missing data and suspicious records with deterministic rules and four model checks, and lets you accept, reject or edit every suggested change before you export a clean file and a log of the changes. Nothing in the file changes without your approval, the file never leaves the browser, and the model receives only summaries of the columns and the candidate duplicate pairs.

Live demo: https://csv-cleanup-assistant.vercel.app/

To try your own file, upload a CSV with a header row, up to 5 MB, 10,000 rows and 50 columns. The live demo allows about five full checks every 10 minutes from the same network.

## Run it locally

Requirements: Node 24 and npm.

```bash
npm install
cp .env.example .env.local
```

To work without a key, set `AI_PROVIDER=fake` in `.env.local`. The fake model answers deterministically from the request and covers the sample file. Then:

```bash
npm run dev
```

Open http://localhost:3000 and choose "Open the sample file".

To use the real model, set `AI_PROVIDER=anthropic` and `ANTHROPIC_API_KEY` in `.env.local`. The key stays on the server.

## Commands

| Command                 | What it does                                                                           |
| ----------------------- | -------------------------------------------------------------------------------------- |
| `npm run dev`           | Development server                                                                     |
| `npm run check`         | Format check, lint, typecheck, unit and integration tests with coverage                |
| `npm run test`          | Unit and integration tests                                                             |
| `npm run test:e2e`      | End-to-end tests on desktop and phone viewports, with the fake model                   |
| `npm run build`         | Production build                                                                       |
| `npm run start`         | Serve the production build                                                             |
| `npm run ai:live-check` | Manual check of the real model on the sample; calls the model provider and costs money |

## How it is built

- `src/core`: pure domain logic: parsing, profiles, rules, near duplicates, model inputs and findings, the review layer and the export.
- `src/server`: the model port, its adapters and the versioned prompts.
- `src/features`: the start, preview and review screens, the analysis client and the session saved in the browser.
- `src/components/ui`: components the screens share.

Significant decisions are recorded in `docs/adr`.

## Deployment

Production runs on Vercel. The four AI routes under `/api/analysis` are rate limited per IP at the edge by a Vercel Firewall rule (20 requests per 10 minutes), so over the limit the edge returns 429; the rule is configured in the Vercel dashboard, not in this repo.
