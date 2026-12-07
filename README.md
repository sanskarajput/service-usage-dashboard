# Service usage dashboard

An internal operations dashboard for reviewing traffic, errors, latency, and spend across eight services. The supplied [dataset](backend/data.json) covers October 1–30, 2026. The dashboard flags week-over-week deterioration and lets reviewers drill into a service from the attention list or service table.

## Run locally

Use Node.js 20.19 or later. Start each app in a separate terminal from the repository root.

**Backend · Express API**

```sh
cd backend
npm ci
npm run dev
```

**Frontend · React dashboard**

```sh
cd frontend
npm ci
npm run dev
```

Open [the dashboard](http://localhost:5173). Select **View service** on the `search` alert and switch the trend to **Daily p95 latency** to investigate. **Reset** restores the full period and all eight services.

## Architecture

| Directory | Responsibility |
| --- | --- |
| `backend/` | Express and TypeScript. `dataset.ts` validates and prepares the JSON at startup, `metrics.ts` computes the filtered report, and `app.ts` handles HTTP requests. |
| `frontend/` | React, TypeScript, Vite, Tailwind CSS, local shadcn/ui components, and Recharts. The cards, attention list, chart, and table use the same API result. |

Each app has its own package manifest, lockfile, and API types. The browser calls Express directly over HTTP. The API uses an in-memory view of the supplied file.

## REST API

- `GET /api/metadata` returns available dates, service options, and the source row count.
- `GET /api/dashboard` returns KPIs, daily trends, service metrics, insights, and quality notices. Optional filters are `service`, `from`, `to`, and `q`. Dates are inclusive `YYYY-MM-DD` values within the dataset. Search matches service IDs or regions by case-insensitive substring.

Success responses use `{ data }`. Errors use `{ error: { code, message } }`. Valid filters with no matches return an empty result.

## Metrics and attention rules

| Metric | Definition and use |
| --- | --- |
| Requests | Sum of available request counts. Shows traffic and gives context for error volume. |
| Errors and weighted error rate | Sum errors and requests from records with both valid counts, then divide errors by requests. A zero or unavailable denominator yields an unavailable rate. |
| Daily p95 and median daily p95 | The chart uses the selected service's available daily p95. The table takes the median of those daily values within the range. This shows typical daily tail latency. Regional percentiles cannot be pooled into one service-wide percentile. |
| Reported spend | Sum of valid USD amounts in cents. The coverage label shows how many selected service-days contributed a cost. |
| Reporting coverage | One expected service-day per selected service and date. Missing observations stay unavailable. Reported totals can be partial. |

**Needs attention** compares the last seven selected calendar days with the preceding seven. Each metric requires five eligible days in both windows. Error rate flags at an increase of at least 50% and 0.25 percentage points. Median daily p95 flags at an increase of at least 30% and 50 ms. Flagged services are ordered by recent error count. Over the full period, `search` is flagged because its weekly error rate rose from 0.84% to 2.70% and median daily p95 rose from 264 ms to 1,102 ms.

## Data quality

The source file is unchanged. The reporting view contains 239 of 240 expected service-days from 241 source rows.

| Source finding | Reporting behavior |
| --- | --- |
| Exact `payments-api` duplicate on Oct 12 | Count the observation once. |
| Conflicting `Payments-API` record and missing `web-gateway` on Oct 19 | Keep the canonical `payments-api` record and exclude the conflicting record. Show the gateway day as missing. |
| Missing p95 for `media-resize` on Oct 5 and `auth-api` on Oct 15 | Preserve usable fields and leave latency unavailable. |
| Negative `search` cost on Oct 9 | Exclude the cost from spend and preserve traffic and latency. |

The loader rejects malformed JSON or a dataset with no valid row identifiers. It skips invalid identifiers, preserves independently usable fields, and excludes a conflicting group if it has no unique canonical observation. Quality notices follow the selected filters.

## Checks and production build

After installing both apps, run from the repository root.

```sh
npm --prefix backend test
npm --prefix backend run build
npm --prefix frontend run build
```

The five backend tests cover source quality, exact totals, regression detection, missing observations, and HTTP validation and CORS. The build commands type-check both apps. For a local check of the built apps, run `npm --prefix backend start` and `npm --prefix frontend run preview` in separate terminals. Open [the frontend preview](http://localhost:4173).

For deployment, serve `frontend/dist/` on a static web server and run the compiled backend separately. Keep `backend/data.json` with the backend.

| Setting | Default and purpose |
| --- | --- |
| `VITE_API_URL` | `http://127.0.0.1:3001`. Set before building the frontend to point it at a different API origin. |
| `FRONTEND_ORIGINS` | `http://localhost:5173,http://localhost:4173`. Comma-separated frontend origins allowed by the backend. |
| `HOST` and `PORT` | `127.0.0.1` and `3001`. Address and port for the Express listener. |

## Assumptions and limitations

Each service is expected to report each day in the file's period. The attention rules are review heuristics because the dataset contains no service targets. Comparisons require at least 14 selected days. Aggregate trends can hide changes in smaller services, so the dashboard supports service-level drill-down. The API serves a static snapshot and reloads it on restart. The project uses no database, authentication, or external services.
