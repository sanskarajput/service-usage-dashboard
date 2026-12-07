import { Activity, CalendarDays, CircleAlert, RotateCcw, Search } from 'lucide-react'
import { lazy, Suspense, useEffect, useState } from 'react'
import type { ApiResponse, Dashboard, Filters, Metadata } from '@/api-types'
import { Attention, Breakdown, Kpis, Quality } from '@/components/Overview'
import { Button } from '@/components/ui/button'
import { Select } from '@/components/ui/select'
import { shortDate } from '@/lib/utils'

const Trends = lazy(() => import('@/components/Trends'))
const apiOrigin = (import.meta.env.VITE_API_URL || 'http://127.0.0.1:3001').replace(/\/$/, '')

type Result<T> = { data?: T; error?: string }

async function fetchApi<T>(path: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(`${apiOrigin}${path}`, { signal }).catch((error: unknown) => {
    if (signal.aborted) throw error
    throw new Error('Could not reach the dashboard API. Check that the backend is running and try again.')
  })
  if (!response.headers.get('content-type')?.includes('application/json')) {
    throw new Error('The dashboard API is unavailable.')
  }
  const result = await response.json() as ApiResponse<T>
  if ('error' in result) throw new Error(result.error.message)
  if (!response.ok) throw new Error('The dashboard API is unavailable.')
  return result.data
}

function useApi<T>(path: string | null, attempt: number): Result<T> {
  const [result, setResult] = useState<Result<T> & { path: string; attempt: number }>()
  useEffect(() => {
    if (!path) return
    const controller = new AbortController()
    fetchApi<T>(path, controller.signal)
      .then(data => {
        if (!controller.signal.aborted) setResult({ path, attempt, data })
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setResult({ path, attempt, error: error instanceof Error ? error.message : 'Unexpected error.' })
        }
      })
    return () => controller.abort()
  }, [path, attempt])
  return result && result.path === path && result.attempt === attempt ? result : {}
}

const defaults = (metadata: Metadata): Filters => ({ service: '', from: metadata.from, to: metadata.to, q: '' })

export function App() {
  const [attempt, setAttempt] = useState(0)
  const metadata = useApi<Metadata>('/api/metadata', attempt)
  return <>
    <header className="topbar">
      <div className="shell topbar-inner"><span className="brand-icon"><Activity size={22} strokeWidth={2.3} /></span><span>Operations</span></div>
    </header>
    <main className="shell main">
      <header className="page-heading">
        <div><h1>Service usage dashboard</h1><p>Review service performance, traffic, and spend.</p></div>
        {metadata.data && <span className="period"><CalendarDays size={16} />{shortDate(metadata.data.from)} – {shortDate(metadata.data.to)}, {metadata.data.to.slice(0, 4)}</span>}
      </header>
      {metadata.error ? <ErrorState message={metadata.error} retry={() => setAttempt(attempt + 1)} />
        : metadata.data ? <Workspace metadata={metadata.data} /> : <Loading />}
    </main>
  </>
}

function Workspace({ metadata }: { metadata: Metadata }) {
  const [filters, setFilters] = useState(() => defaults(metadata))
  const [query, setQuery] = useState('')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const timer = window.setTimeout(() => setFilters(previous => ({ ...previous, q: query.trim() })), 250)
    return () => window.clearTimeout(timer)
  }, [query])

  const validDates = filters.from >= metadata.from && filters.to <= metadata.to && filters.from <= filters.to && !!filters.to
  const result = useApi<Dashboard>(
    validDates ? `/api/dashboard?${new URLSearchParams({ ...filters })}` : null, attempt,
  )
  function reset() {
    setQuery('')
    setFilters(defaults(metadata))
  }
  function selectService(id: string) {
    setFilters(previous => ({ ...previous, service: id }))
  }

  return <>
    <section className="panel filters" aria-label="Dashboard filters">
      <div className="filter"><label htmlFor="service">Service</label><Select id="service" value={filters.service || '*'} options={[{ value: '*', label: 'All services' }, ...metadata.services.map(({ id }) => ({ value: id, label: id }))]} onChange={value => selectService(value === '*' ? '' : value)} /></div>
      <div className="filter"><label htmlFor="from">From</label><input className="field" type="date" id="from" min={metadata.from} max={metadata.to} value={filters.from} onChange={event => setFilters({ ...filters, from: event.target.value })} /></div>
      <div className="filter"><label htmlFor="to">To</label><input className="field" type="date" id="to" min={metadata.from} max={metadata.to} value={filters.to} onChange={event => setFilters({ ...filters, to: event.target.value })} /></div>
      <div className="filter search"><label htmlFor="search">Search</label><div className="search-wrap"><Search size={16} /><input className="field" type="search" id="search" maxLength={100} placeholder="Service or region" value={query} onChange={event => setQuery(event.target.value)} /></div></div>
      <Button onClick={reset}><RotateCcw size={15} /> Reset</Button>
    </section>
    {!validDates ? <div className="panel state" role="status"><CircleAlert size={22} /><h2>Check the date range</h2><p>Choose a start and end date within the available period, in chronological order.</p></div>
      : result.error ? <ErrorState message={result.error} retry={() => setAttempt(attempt + 1)} />
      : !result.data ? <Loading />
      : <Results data={result.data} onService={selectService} reset={reset} />}
  </>
}

function Results({ data, onService, reset }: { data: Dashboard; onService: (id: string) => void; reset: () => void }) {
  return <>
    <Quality notices={data.quality} />
    {!data.summary.reportedDays ? <div className="panel state" role="status">
      <Search size={22} /><h2>No observations</h2><p>{data.services.length ? 'No service records are available for the selected dates.' : 'No service matches the selected filters.'}</p><Button onClick={reset}>Reset filters</Button>
    </div> : <>
      <Kpis summary={data.summary} />
      <Attention data={data} onService={onService} />
      <Suspense fallback={<div className="panel state" role="status">Loading trend chart…</div>}><Trends data={data} /></Suspense>
      <Breakdown data={data} onService={onService} />
    </>}
  </>
}

function Loading() {
  return <div className="panel state" role="status"><Activity size={21} /><p>Loading dashboard…</p></div>
}

function ErrorState({ message, retry }: { message: string; retry: () => void }) {
  return <div className="panel state" role="alert"><CircleAlert size={22} /><h2>Couldn’t load the dashboard</h2><p>{message}</p><Button onClick={retry}>Try again</Button></div>
}

