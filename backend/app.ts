import express from 'express'
import type { ErrorRequestHandler, Response } from 'express'
import type { ApiResponse, Dashboard, Filters, Metadata } from './api-types.js'
import { isDate } from './dataset.js'
import type { Dataset } from './dataset.js'
import { buildDashboard } from './metrics.js'

function fail(res: Response<ApiResponse<never>>, status: number, code: string, message: string) {
  return res.status(status).json({ error: { code, message } })
}

function readFilters(query: express.Request['query'], metadata: Metadata): Filters | string {
  const { from = metadata.from, to = metadata.to, service = '', q = '' } = query
  if (Object.keys(query).some(key => !['from', 'to', 'service', 'q'].includes(key))) {
    return 'Supported filters are from, to, service, and q.'
  }
  if (!isDate(from) || !isDate(to)) return 'Use valid YYYY-MM-DD dates.'
  if (from > to) return 'Start date must be on or before the end date.'
  if (from < metadata.from || to > metadata.to) return 'Select dates within the available period.'
  if (typeof service !== 'string' || (service && !metadata.services.some(item => item.id === service))) {
    return 'Select an available service.'
  }
  if (typeof q !== 'string' || q.length > 100) return 'Search must be text of at most 100 characters.'
  return { from, to, service, q: q.trim().toLowerCase() }
}

export function createApp(
  dataset: Dataset,
  allowedOrigins = ['http://localhost:5173', 'http://localhost:4173'],
  frontend?: string,
) {
  const app = express()
  app.disable('x-powered-by')
  const api = express.Router()
  api.use((req, res, next) => {
    const origin = req.get('Origin')
    res.vary('Origin')
    if (origin && allowedOrigins.includes(origin)) {
      res.set('Access-Control-Allow-Origin', origin)
    }
    res.set('Cache-Control', 'no-store')
    next()
  })
  api.get('/metadata', (_req, res) => res.json({ data: dataset.metadata } satisfies ApiResponse<Metadata>))
  api.get('/dashboard', (req, res) => {
    const filters = readFilters(req.query, dataset.metadata)
    if (typeof filters === 'string') return fail(res, 400, 'INVALID_FILTER', filters)
    return res.json({ data: buildDashboard(dataset, filters) } satisfies ApiResponse<Dashboard>)
  })
  api.use((_req, res) => fail(res, 404, 'NOT_FOUND', 'API route not found.'))
  app.use('/api', api)
  app.get('/health', (_req, res) => res.json({ status: 'ok' }))
  if (frontend) app.use(express.static(frontend))

  app.use((_req, res) => fail(res, 404, 'NOT_FOUND', 'Page not found.'))
  const onError: ErrorRequestHandler = (error, _req, res, next) => {
    if (res.headersSent) return next(error)
    console.error(error)
    fail(res, 500, 'INTERNAL_ERROR', 'Something went wrong while serving the request.')
  }
  app.use(onError)
  return app
}
