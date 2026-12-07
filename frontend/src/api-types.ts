export interface Filters {
  service: string
  from: string
  to: string
  q: string
}

export interface Service {
  id: string
  regions: string[]
}

export interface Metadata {
  from: string
  to: string
  services: Service[]
  sourceRows: number
}

export interface QualityNotice {
  date: string
  service: string
  kind: 'duplicate' | 'conflict' | 'missing-day' | 'invalid-row' | 'latency' | 'cost' | 'traffic'
  message: string
}

export interface Metrics {
  requests: number | null
  errors: number | null
  errorRate: number | null
  cost: number | null
  medianDailyP95: number | null
  expectedDays: number
  reportedDays: number
  trafficDays: number
  costDays: number
  latencyDays: number
}

export interface ServiceMetrics extends Metrics, Service {}
export interface TrendPoint {
  date: string
  requests: number | null
  errorRate: number | null
  expectedDays: number
  trafficDays: number
  cost: number | null
  costDays: number
  latency: Record<string, number | null>
}

export interface Insight {
  service: string
  previous: { from: string; to: string }
  recent: { from: string; to: string }
  errorRate: { before: number; after: number } | null
  latency: { before: number; after: number } | null
  severity: 'important' | 'warning'
  recentErrors: number | null
}

export interface Dashboard {
  filters: Filters
  summary: Metrics
  services: ServiceMetrics[]
  trend: TrendPoint[]
  insights: Insight[]
  incompleteComparisons: string[]
  quality: QualityNotice[]
}

export type ApiResponse<T> = { data: T } | { error: { code: string; message: string } }

