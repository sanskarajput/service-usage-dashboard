import type { Dashboard, Filters, Insight, Metrics, ServiceMetrics } from './api-types.js'
import { dateRange } from './dataset.js'
import type { Dataset, RecordRow } from './dataset.js'

function total(values: number[]): number | null {
  return values.length ? values.reduce((sum, value) => sum + value, 0) : null
}

function median(values: number[]): number | null {
  if (!values.length) return null
  const sorted = [...values].sort((a, b) => a - b)
  return (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.floor(sorted.length / 2)]) / 2
}

function serviceDayCount(rows: RecordRow[]): number {
  return new Set(rows.map(({ service, date }) => JSON.stringify([service, date]))).size
}

function dailyLatencies(rows: RecordRow[]): number[] {
  // Regional p95s cannot be combined into a service-wide p95.
  const days = new Map<string, RecordRow[]>()
  for (const row of rows) {
    const key = JSON.stringify([row.service, row.date])
    const day = days.get(key) ?? []
    day.push(row)
    days.set(key, day)
  }
  return [...days.values()].flatMap(([row, ...others]) => row.p95 !== null && !others.length ? [row.p95] : [])
}

export function summarize(rows: RecordRow[], expectedDays: number): Metrics {
  const paired = rows.filter(row => row.requests !== null && row.errors !== null)
  const denominator = total(paired.map(row => row.requests!))
  const errors = total(paired.map(row => row.errors!))
  const costRows = rows.filter(row => row.cost !== null)
  const costCents = total(costRows.map(row => Math.round(row.cost! * 100)))
  const latency = dailyLatencies(rows)
  return {
    requests: total(rows.flatMap(row => row.requests === null ? [] : [row.requests])),
    errors,
    errorRate: denominator && errors !== null ? errors / denominator : null,
    cost: costCents === null ? null : costCents / 100,
    medianDailyP95: median(latency),
    expectedDays,
    reportedDays: serviceDayCount(rows),
    trafficDays: serviceDayCount(paired),
    costDays: serviceDayCount(costRows),
    latencyDays: latency.length,
  }
}

function increased(before: number | null, after: number | null, multiplier: number, delta: number) {
  if (before === null || after === null || after < before * multiplier || after - before < delta) return null
  return { before, after }
}

function assessServices(rows: RecordRow[], dates: string[], services: ServiceMetrics[]) {
  const insights: Insight[] = []
  const incompleteComparisons: string[] = []
  if (dates.length < 14) return { insights, incompleteComparisons: services.map(({ id }) => id) }
  const previous = { from: dates.at(-14)!, to: dates.at(-8)! }
  const recent = { from: dates.at(-7)!, to: dates.at(-1)! }
  for (const { id } of services) {
    const forService = rows.filter(row => row.service === id)
    const before = summarize(forService.filter(row => row.date >= previous.from && row.date <= previous.to), 7)
    const after = summarize(forService.filter(row => row.date >= recent.from && row.date <= recent.to), 7)
    const comparableErrors = Math.min(before.trafficDays, after.trafficDays) >= 5 &&
      before.errorRate !== null && after.errorRate !== null
    const comparableLatency = Math.min(before.latencyDays, after.latencyDays) >= 5
    if (!comparableErrors || !comparableLatency) incompleteComparisons.push(id)
    const errorRate = comparableErrors
      ? increased(before.errorRate, after.errorRate, 1.5, 0.0025) : null
    const latency = comparableLatency
      ? increased(before.medianDailyP95, after.medianDailyP95, 1.3, 50) : null
    if (errorRate || latency) {
      insights.push({ service: id, previous, recent, errorRate, latency, recentErrors: after.errors,
        severity: errorRate && latency ? 'important' : 'warning' })
    }
  }
  insights.sort((a, b) => Number(b.severity === 'important') - Number(a.severity === 'important') ||
    (b.recentErrors ?? 0) - (a.recentErrors ?? 0) || a.service.localeCompare(b.service))
  return { insights, incompleteComparisons }
}

export function buildDashboard(dataset: Dataset, filters: Filters): Dashboard {
  const matching = dataset.metadata.services.filter(({ id, regions }) =>
    (!filters.service || id === filters.service) &&
    (!filters.q || id.includes(filters.q) || regions.some(region => region.includes(filters.q))),
  )
  const serviceIds = new Set(matching.map(service => service.id))
  const dates = dateRange(filters.from, filters.to)
  const rows = dataset.rows.filter(row => serviceIds.has(row.service) && row.date >= filters.from && row.date <= filters.to)
  const services = matching.map(service => ({
    ...service, ...summarize(rows.filter(row => row.service === service.id), dates.length),
  }))
  return {
    filters,
    summary: summarize(rows, dates.length * services.length),
    services,
    trend: dates.map(date => {
      const daily = rows.filter(row => row.date === date)
      const { requests, errorRate, cost, expectedDays, trafficDays, costDays } = summarize(daily, services.length)
      return {
        date, requests, errorRate, cost, expectedDays, trafficDays, costDays,
        latency: Object.fromEntries(services.map(({ id }) => [id, median(dailyLatencies(daily.filter(row => row.service === id)))])),
      }
    }),
    ...assessServices(rows, dates, services),
    quality: dataset.quality.filter(({ date, service }) =>
      (!date || (date >= filters.from && date <= filters.to)) &&
      (!service || serviceIds.has(service)),
    ),
  }
}
