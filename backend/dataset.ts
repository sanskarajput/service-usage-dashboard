import { readFile } from 'node:fs/promises'
import type { Metadata, QualityNotice } from './api-types.js'

export interface RecordRow {
  date: string
  service: string
  region: string
  requests: number | null
  errors: number | null
  p95: number | null
  cost: number | null
}

export interface Dataset {
  metadata: Metadata
  rows: RecordRow[]
  quality: QualityNotice[]
}

export function isDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const parsed = new Date(value)
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}

export function dateRange(from: string, to: string): string[] {
  const dates: string[] = []
  const cursor = new Date(from)
  const end = new Date(to)
  while (cursor <= end) {
    dates.push(cursor.toISOString().slice(0, 10))
    cursor.setUTCDate(cursor.getUTCDate() + 1)
  }
  return dates
}

const count = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
const nonnegative = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0
const identifier = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(value.trim())

export async function loadDataset(path: string): Promise<Dataset> {
  return cleanDataset(JSON.parse((await readFile(path, 'utf8')).replace(/^\uFEFF/, '')))
}

export function cleanDataset(input: unknown): Dataset {
  if (!Array.isArray(input) || input.length === 0) throw new Error('Expected a nonempty dataset array.')
  const quality: QualityNotice[] = []
  const groups = new Map<string, { rawName: string; row: RecordRow }[]>()
  const regions = new Map<string, Set<string>>()
  const dates: string[] = []

  for (const value of input) {
    const raw: Record<string, unknown> = value && typeof value === 'object' ? value : {}
    const date = isDate(raw.date) ? raw.date : ''
    const service = identifier(raw.service) ? raw.service.trim().toLowerCase() : ''
    if (!date || !service || !identifier(raw.region)) {
      quality.push({ date, service, kind: 'invalid-row', message: 'Skipped a row with an invalid date, service, or region.' })
      continue
    }

    const region = raw.region.trim().toLowerCase()
    const requests = count(raw.requests) ? raw.requests : null
    const errors = count(raw.errors) && requests !== null && raw.errors <= requests ? raw.errors : null
    const row: RecordRow = {
      date, service, region, requests, errors,
      p95: nonnegative(raw.p95_ms) ? raw.p95_ms : null,
      cost: nonnegative(raw.cost_usd) ? raw.cost_usd : null,
    }
    const key = JSON.stringify([date, service, region])
    const group = groups.get(key) ?? []
    group.push({ rawName: String(raw.service), row })
    groups.set(key, group)
    const serviceRegions = regions.get(service) ?? new Set<string>()
    serviceRegions.add(region)
    regions.set(service, serviceRegions)
    dates.push(date)
  }

  const sortedDates = dates.sort()
  const from = sortedDates[0]
  const to = sortedDates.at(-1)
  if (!from || !to) throw new Error('No records have valid dates and service identifiers.')
  const rows: RecordRow[] = []
  const recordedDays = new Set<string>()
  for (const group of groups.values()) {
    const { date, service } = group[0].row
    const signatures = new Set(group.map(({ row }) => JSON.stringify(row)))
    const canonical = group.filter(({ rawName }) => rawName === service)
    const canonicalSignatures = new Set(canonical.map(({ row }) => JSON.stringify(row)))
    if (group.length > signatures.size) {
      quality.push({ date, service, kind: 'duplicate', message: 'Repeated equivalent records counted once.' })
    }
    if (signatures.size > 1) {
      quality.push({
        date, service, kind: 'conflict',
        message: canonicalSignatures.size === 1
          ? 'Conflicting service labels. Kept the canonical record and excluded the conflicting record.'
          : 'Conflicting records for the same service and region. Excluded this group.',
      })
      if (canonicalSignatures.size !== 1) continue
    }
    const row = (canonical[0] ?? group[0]).row
    rows.push(row)
    recordedDays.add(JSON.stringify([date, service]))
    if (row.requests === null || row.errors === null) quality.push({ date, service, kind: 'traffic', message: 'Request or error count is unavailable.' })
    if (row.p95 === null) quality.push({ date, service, kind: 'latency', message: 'Daily p95 latency is unavailable.' })
    if (row.cost === null) quality.push({
      date, service, kind: 'cost', message: 'Reported cost is missing or invalid and was excluded from spend.',
    })
  }

  const services = [...regions].sort(([a], [b]) => a.localeCompare(b))
    .map(([id, names]) => ({ id, regions: [...names].sort() }))
  for (const date of dateRange(from, to)) {
    for (const { id } of services) {
      if (!recordedDays.has(JSON.stringify([date, id]))) {
        quality.push({ date, service: id, kind: 'missing-day', message: 'No usable service record for this day.' })
      }
    }
  }

  return {
    metadata: { from, to, services, sourceRows: input.length },
    rows,
    quality: quality.sort((a, b) => a.date.localeCompare(b.date) || a.service.localeCompare(b.service)),
  }
}
