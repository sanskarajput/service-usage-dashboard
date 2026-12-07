# Service usage dashboard

Review traffic, errors, latency, and spend across eight services. The supplied [dataset](backend/data.json) covers October 1–30, 2026.

## Run locally

With Node.js 20.19 or later, run this from the repository root.

```sh
npm start
```

Open [the dashboard](http://127.0.0.1:3001). The command installs dependencies from both lockfiles, builds the app, and starts Express. Press Ctrl+C to stop it. After the first build, `npm run serve` starts the existing build without reinstalling dependencies.

On Windows, stop any existing Vite dev or preview server for this project before running `npm start`. Vite can hold native dependencies open while npm is replacing them, which produces an `EPERM` error.

## Try it

1. Open the full October period. Search has an **Important warning** because its weekly error rate rose from 0.84% to 2.70% and its median daily p95 rose from 264 ms to 1,102 ms.
2. Set **Health status** to **Important warning** in the service table to isolate the highest-priority rows. Use **View service** in the warning to drill into Search.
3. Switch the chart to **Reported spend**. For Search, October 9 is a gap because that day's spend was invalid. The table shows usable days separately for error rate, latency, and spend.
4. Narrow the period to fewer than 14 days to see **Insufficient data**. Use **Reset** to restore the full period.

## How service health works

The comparison uses the last seven selected calendar days and the previous seven. Each metric requires usable observations on at least five days per window. The error rate threshold is a relative increase of at least 50% and an absolute increase of at least 0.25 percentage points. The latency threshold is a relative increase of at least 30% and an absolute increase of at least 50 ms.

| Status | Meaning |
| --- | --- |
| Important warning | Error rate and latency both crossed their thresholds. |
| Warning | One metric crossed its threshold. A coverage message lists services for which either comparison was unavailable. |
| Normal | Both comparisons were available and fell below their respective warning criteria. |
| Insufficient data | A complete comparison was unavailable and no observed metric crossed its threshold. |

Warnings prioritize services with two regressions, then by recent error count. These thresholds are review heuristics. The sample contains no service objectives.

## Project map

| Path | Responsibility |
| --- | --- |
| [backend/dataset.ts](backend/dataset.ts) | Validates and cleans the JSON snapshot. |
| [backend/metrics.ts](backend/metrics.ts) | Computes filtered totals, trends, coverage, and week-over-week warnings. |
| [backend/app.ts](backend/app.ts) | Serves the API, health route, and built dashboard. |
| [frontend/src/App.tsx](frontend/src/App.tsx) | Handles filters and fetches report data. Overview and Trends render the report. |

`GET /api/metadata` lists available dates and services. `GET /api/dashboard` accepts the optional filters `service`, `from`, `to`, and `q`. Dates are inclusive, and search matches service IDs or regions. Successful responses use `{ data }` and errors use `{ error: { code, message } }`.

The reporting view contains 239 of 240 expected service-days from 241 source rows. The loader deduplicates an exact Payments API row, resolves a conflict in favor of the canonical record, and identifies the missing Gateway day. Invalid cost or latency values stay unavailable while usable fields are preserved. Weighted error rate uses records with valid request and error counts. Spend includes valid reported USD values. Regional p95s cannot be pooled into a service-wide percentile, so those service-days have unavailable latency when multiple regional records are present.

## Checks

After `npm start` has installed dependencies, run `npm test` and `npm run build` from the root. To install without starting the app, run `npm run setup`.

The suite covers dataset cleanup, exact totals, filtered results, warning severity, sparse comparisons, spend gaps, HTTP validation, and the health route. The build type-checks both apps. For a production smoke check, start `npm run serve` and verify that `/`, `/health`, and `/api/dashboard` respond on the same origin.

## Deploy on Render

Push the project to your repository, then select **New → Blueprint** in Render and connect that repository. Render reads the root [render.yaml](render.yaml). It configures a single free Node web service that serves the dashboard and API at the same URL, using Render's injected port. The snapshot ships with the app and reloads on restart. The demo has no authentication, so the deployed dashboard is public. [Render Blueprint reference](https://render.com/docs/blueprint-spec)

For a manual Web Service, keep the root directory at the repository root.

| Setting | Value |
| --- | --- |
| Runtime | Node |
| Build command | `npm run setup && npm test && npm run build` |
| Start command | `npm run serve` |
| Health check path | `/health` |
| Environment | `HOST=0.0.0.0` and `NODE_VERSION=24.x` |

## What I’d change next

1. Add per-service reliability objectives so alerts reflect the impact on users and the service's error budget.
2. Show the regional breakdown of request volume and error contribution so responders can narrow down a regression.
3. Add data ingestion with freshness indicators so operators can tell when a source has stopped reporting and review new data without a redeploy.
