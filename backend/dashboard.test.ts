import assert from 'node:assert/strict'
import { once } from 'node:events'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { createApp } from './app.js'
import { cleanDataset, loadDataset } from './dataset.js'
import { buildDashboard, summarize } from './metrics.js'

const dataset = await loadDataset(resolve('data.json'))
const all = { service: '', from: '2026-10-01', to: '2026-10-30', q: '' }

test('accounts for source anomalies without inventing observations', () => {
  assert.equal(dataset.metadata.sourceRows, 241)
  assert.equal(dataset.metadata.services.length, 8)
  assert.equal(dataset.rows.length, 239)
  assert.deepEqual(dataset.quality.map(({ date, service, kind }) => [date, service, kind]), [
    ['2026-10-05', 'media-resize', 'latency'],
    ['2026-10-09', 'search', 'cost'],
    ['2026-10-12', 'payments-api', 'duplicate'],
    ['2026-10-15', 'auth-api', 'latency'],
    ['2026-10-19', 'payments-api', 'conflict'],
    ['2026-10-19', 'web-gateway', 'missing-day'],
  ])
  assert.equal(dataset.rows.find(row => row.date === '2026-10-19' && row.service === 'payments-api')?.requests, 95398)
  assert.equal(dataset.rows.find(row => row.date === '2026-10-09' && row.service === 'search')?.cost, null)
})

test('reconciles totals and detects the observed search regression', () => {
  const { summary, insights, trend } = buildDashboard(dataset, all)
  assert.equal(summary.requests, 44229319)
  assert.equal(summary.errors, 167518)
  assert.equal(summary.errorRate, 167518 / 44229319)
  assert.equal(summary.cost, 16713.25)
  assert.equal(summary.expectedDays, 240)
  assert.equal(summary.reportedDays, 239)
  assert.equal(summary.costDays, 238)
  assert.equal(summary.latencyDays, 237)
  assert.equal(trend.length, 30)
  assert.deepEqual(insights.map(insight => insight.service), ['search'])
  assert.equal(insights[0].severity, 'important')
  assert.deepEqual(insights[0].latency, { before: 264, after: 1102 })
  assert.deepEqual(insights[0].errorRate, { before: 13495 / 1605568, after: 42156 / 1564182 })
})

test('prioritizes a single regression as a warning and reports unavailable comparisons', () => {
  const rows = dataset.rows.map(row => row.service === 'search' ? { ...row, p95: null } : row)
  const report = buildDashboard({ ...dataset, rows }, { ...all, service: 'search' })
  assert.equal(report.insights[0].severity, 'warning')
  assert.equal(report.insights[0].latency, null)
  assert.deepEqual(report.incompleteComparisons, ['search'])

  const short = buildDashboard(dataset, { ...all, service: 'search', to: '2026-10-10' })
  assert.deepEqual(short.insights, [])
  assert.deepEqual(short.incompleteComparisons, ['search'])
  const gap = short.trend.find(point => point.date === '2026-10-09')
  assert.equal(gap?.cost, null)
  assert.equal(gap?.costDays, 0)
  assert.equal(gap?.expectedDays, 1)
  assert.ok(short.trend.some(point => point.cost !== null && point.costDays === 1))
})

test('applies filters consistently and preserves unavailable values', () => {
  const gap = buildDashboard(dataset, { service: 'web-gateway', from: '2026-10-19', to: '2026-10-19', q: '' })
  assert.equal(gap.summary.requests, null)
  assert.equal(gap.summary.expectedDays, 1)
  assert.equal(gap.trend[0].errorRate, null)
  assert.equal(gap.trend[0].latency['web-gateway'], null)
  assert.equal(gap.quality.length, 1)
  const region = buildDashboard(dataset, { ...all, from: '2026-10-30', q: 'ap-southeast' })
  assert.deepEqual(region.services.map(service => service.id), ['search'])
  assert.equal(region.summary.requests, 276439)
  assert.equal(region.trend[0].latency.search, 1389)
  assert.equal(region.insights.length, 0)
  assert.equal(buildDashboard(dataset, { ...all, q: 'none' }).services.length, 0)
})

test('keeps requests out of the error-rate denominator when errors are invalid', () => {
  const rows = cleanDataset([
    { date: '2026-10-01', service: 'x', region: 'r', requests: 10, errors: 11, cost_usd: 0, p95_ms: null },
    { date: '2026-10-02', service: 'x', region: 'r', requests: 20, errors: 2, cost_usd: 1.22, p95_ms: 20 },
  ]).rows
  const result = summarize(rows, 2)
  assert.equal(result.requests, 30)
  assert.equal(result.errorRate, 0.1)
  assert.equal(result.cost, 1.22)
  assert.equal(result.medianDailyP95, 20)
})

test('serves typed response envelopes and rejects invalid query inputs', async () => {
  const server = createApp(dataset).listen(0, '127.0.0.1')
  await once(server, 'listening')
  try {
    const address = server.address()
    assert.ok(address && typeof address !== 'string')
    const base = `http://127.0.0.1:${address.port}/api`
    const health = await fetch(new URL('/health', base))
    assert.equal(health.status, 200)
    assert.deepEqual(await health.json(), { status: 'ok' })
    const metadata = await fetch(`${base}/metadata`)
    assert.equal(metadata.status, 200)
    assert.equal((await metadata.json()).data.services.length, 8)
    const valid = await fetch(`${base}/dashboard?q=AP-SOUTHEAST&from=2026-10-30&to=2026-10-30`)
    assert.equal(valid.status, 200)
    assert.equal((await valid.json()).data.summary.requests, 276439)
    for (const query of ['from=2026-09-30', 'from=2026-02-30', 'from=2026-10-20&to=2026-10-10', 'service=none', 'q=a&q=b', 'unknown=a']) {
      const res = await fetch(`${base}/dashboard?${query}`)
      assert.equal(res.status, 400, query)
      assert.equal((await res.json()).error.code, 'INVALID_FILTER')
    }
    const unknown = await fetch(`${base}/unknown`)
    assert.equal(unknown.status, 404)
    assert.equal((await unknown.json()).error.code, 'NOT_FOUND')
    const origin = 'http://localhost:5173'
    const crossOrigin = await fetch(`${base}/metadata`, { headers: { Origin: origin } })
    assert.equal(crossOrigin.headers.get('Access-Control-Allow-Origin'), origin)
    const otherOrigin = await fetch(`${base}/metadata`, { headers: { Origin: 'http://localhost:7777' } })
    assert.equal(otherOrigin.headers.get('Access-Control-Allow-Origin'), null)
    assert.equal((await fetch(new URL('/', base))).status, 404)
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()))
  }
})

