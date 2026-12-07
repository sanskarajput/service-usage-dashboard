import { Activity, ArrowDown, ArrowRight, CircleAlert, CircleCheck, Clock3, DollarSign, Info, TriangleAlert } from 'lucide-react'
import type { Dashboard, Metrics, ServiceMetrics } from '@/api-types'
import { useState } from 'react'
import { dollars, latency, number, percent, shortDate } from '@/lib/utils'

export function Quality({ notices }: { notices: Dashboard['quality'] }) {
  if (!notices.length) return null
  return (
    <details className="quality">
      <summary><TriangleAlert size={15} /> {notices.length} data quality notices <span className="quality-more">View details</span></summary>
      <ul>{notices.map(({ date, service, kind, message }) => (
        <li key={`${date}/${service}/${kind}`}>{date && <strong>{shortDate(date)} · </strong>}{service && <strong>{service} · </strong>}{message}</li>
      ))}</ul>
    </details>
  )
}

export function Kpis({ summary }: { summary: Metrics }) {
  const cards = [
    { icon: Activity, title: 'Total requests', value: number(summary.requests), caption: `${summary.reportedDays} of ${summary.expectedDays} service-days reported`, help: 'Sum of available request counts.' },
    { icon: CircleAlert, title: 'Weighted error rate', value: percent(summary.errorRate), caption: `${number(summary.errors)} errors recorded`, help: 'Total errors divided by total requests from records with both values.' },
    { icon: DollarSign, title: 'Reported spend', value: dollars(summary.cost), caption: `Cost available for ${summary.costDays} of ${summary.expectedDays} service-days`, help: 'Sum of valid USD values. Actual spend may differ when cost coverage is incomplete.' },
  ]
  return <section className="kpis" aria-label="Key metrics">
    {cards.map(({ icon: Icon, title, value, caption, help }) => (
      <div className="panel kpi" key={title}>
        <div className="kpi-heading"><span className="metric-icon"><Icon size={17} /></span><h2>{title}</h2><Help text={help} /></div>
        <div className="metric-value">{value}</div>
        <p>{caption}</p>
      </div>
    ))}
  </section>
}

function Help({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false)
  return <span className="help">
    <button type="button" aria-label={text} aria-expanded={expanded} onClick={() => setExpanded(!expanded)} onBlur={() => setExpanded(false)}><Info size={14} /></button>
    <span className={expanded ? 'help-text shown' : 'help-text'} aria-hidden="true">{text}</span>
  </span>
}

export function Attention({ data, onService }: { data: Dashboard; onService: (id: string) => void }) {
  const { insights, trend } = data
  return <section className="panel attention">
    <div className="section-header">
      <div><h2>Needs attention</h2><p>Week-over-week changes within the selected period.</p></div>
      <span className={insights.length ? 'pill warning' : 'pill'}>{insights.length} flagged</span>
    </div>
    {insights.length ? insights.map(insight => (
      <div className="insight" key={insight.service}>
        <span className="alert-icon"><TriangleAlert size={18} /></span>
        <div className="insight-copy">
          <h3>{insight.service} <span className="pill warning">Deteriorating</span></h3>
          <p>
            {insight.errorRate && <>Error rate <strong>{percent(insight.errorRate.before)} → {percent(insight.errorRate.after)}</strong></>}
            {insight.errorRate && insight.latency && <span className="insight-separator"> · </span>}
            {insight.latency && <>Median daily p95 <strong>{latency(insight.latency.before)} → {latency(insight.latency.after)}</strong></>}
          </p>
          <small>{shortDate(insight.previous.from)}–{shortDate(insight.previous.to)} vs. {shortDate(insight.recent.from)}–{shortDate(insight.recent.to)} · {number(insight.recentErrors)} errors in the latest week</small>
        </div>
        {data.filters.service !== insight.service && <button className="text-button" onClick={() => onService(insight.service)}>View service <ArrowRight size={15} /></button>}
      </div>
    )) : <div className="quiet">{trend.length < 14 ? <Clock3 size={17} /> : <CircleCheck size={17} />}
      {trend.length < 14 ? 'Select at least 14 days to compare two weeks.' : 'No services met the deterioration thresholds where coverage supported a comparison.'}
    </div>}
  </section>
}

const columns = [
  { key: 'id', label: 'Service' },
  { key: 'requests', label: 'Requests', format: number },
  { key: 'errors', label: 'Errors', format: number },
  { key: 'errorRate', label: 'Error rate', format: percent },
  { key: 'medianDailyP95', label: 'Median daily p95', format: latency },
  { key: 'cost', label: 'Spend', format: dollars },
  { key: 'reportedDays', label: 'Days reported', format: number },
] as const

export function Breakdown({ data, onService }: { data: Dashboard; onService: (id: string) => void }) {
  type Key = typeof columns[number]['key']
  const [sort, setSort] = useState<{ key: Key; desc: boolean }>({ key: 'errors', desc: true })
  const flagged = new Set(data.insights.map(insight => insight.service))
  const services = [...data.services].sort((a: ServiceMetrics, b: ServiceMetrics) => {
    const first = a[sort.key]
    const second = b[sort.key]
    if (first === null || second === null) {
      return (first === null ? 1 : 0) - (second === null ? 1 : 0) || a.id.localeCompare(b.id)
    }
    const cmp = typeof first === 'string' ? first.localeCompare(String(second)) : first - Number(second)
    return (sort.desc ? -cmp : cmp) || a.id.localeCompare(b.id)
  })
  return <section className="panel table-panel">
    <div className="section-header"><div><h2>Service breakdown</h2><p>Performance and reporting coverage by service.</p></div><span className="pill">{services.length} {services.length === 1 ? 'service' : 'services'}</span></div>
    <div role="region" aria-label="Scrollable service breakdown" tabIndex={0} className="table-scroll">
      <table>
        <thead><tr>{columns.map(({ key, label }) => (
          <th key={key} scope="col" aria-sort={sort.key === key ? sort.desc ? 'descending' : 'ascending' : undefined}>
            <button onClick={() => setSort({ key, desc: sort.key === key ? !sort.desc : key !== 'id' })}>
              {label} {sort.key === key && <ArrowDown size={13} className={sort.desc ? '' : 'ascending'} />}
            </button>
          </th>
        ))}</tr></thead>
        <tbody>{services.map(service => (
          <tr key={service.id}>
            <th scope="row">
              <button className="service-link" onClick={() => onService(service.id)}>{service.id}</button>
              {flagged.has(service.id) && <span className="table-flag" aria-label="Deteriorating"><TriangleAlert size={15} /></span>}
              <small>{service.regions.join(', ')}</small>
            </th>
            {columns.slice(1).map(column => 'format' in column && <td key={column.key}>
              {column.key === 'reportedDays' ? `${service.reportedDays} / ${service.expectedDays}` : column.format(service[column.key])}
            </td>)}
          </tr>
        ))}</tbody>
      </table>
    </div>
  </section>
}

