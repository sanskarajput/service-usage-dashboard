import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useState } from 'react'
import type { Dashboard } from '@/api-types'
import { Select } from '@/components/ui/select'
import { dollars, latency, number, percent, shortDate, shortNumber } from '@/lib/utils'

const chartOptions = [
  { value: 'errorRate', label: 'Error rate' },
  { value: 'requests', label: 'Requests' },
  { value: 'cost', label: 'Reported spend' },
  { value: 'latency', label: 'Daily p95 latency' },
] as const
type ChartMetric = typeof chartOptions[number]['value']

export default function Trends({ data }: { data: Dashboard }) {
  const [metric, setMetric] = useState<ChartMetric>('errorRate')
  const [latencyService, setLatencyService] = useState('')
  const selected = data.services.find(({ id }) => id === latencyService) ??
    data.services.find(({ id }) => id === data.insights[0]?.service) ?? data.services[0]
  const label = metric === 'latency' ? 'p95 latency' : chartOptions.find(option => option.value === metric)!.label
  const values = data.trend.map(point => ({
    ...point,
    value: metric === 'latency' ? point.latency[selected.id] : point[metric],
  }))
  const format = metric === 'errorRate' ? percent : metric === 'latency' ? latency : metric === 'cost' ? dollars : number
  const axis = metric === 'requests' ? shortNumber : format

  return <section className="panel trends">
    <div className="section-header trend-header">
      <div><h2>Performance over time</h2><p>Daily {label.toLowerCase()}{metric === 'latency' ? ` for ${selected.id}` : ' across the selected services'}.</p></div>
      <div className="trend-controls">
        <Select id="trend-metric" label="Trend metric" options={[...chartOptions]} value={metric} onChange={value => setMetric(value as ChartMetric)} />
        {metric === 'latency' && data.services.length > 1 && <Select id="latency-service" label="Latency chart service" options={data.services.map(({ id }) => ({ value: id, label: id }))} value={selected.id} onChange={setLatencyService} />}
      </div>
    </div>
    {values.some(point => point.value !== null) ? <div className="chart">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={values} margin={{ left: 0, right: 14, top: 12, bottom: 3 }} accessibilityLayer aria-label={`Daily ${label.toLowerCase()}`}>
          <CartesianGrid vertical={false} stroke="#e5eaf1" strokeDasharray="4 4" />
          <XAxis dataKey="date" tickFormatter={shortDate} minTickGap={30} tickMargin={10} axisLine={false} tickLine={false} />
          <YAxis tickFormatter={axis} width={74} tickMargin={8} axisLine={false} tickLine={false} />
          <Tooltip filterNull={false} content={({ active, payload }) => {
            const point = payload?.[0]?.payload as typeof values[number] | undefined
            return active && point ? <div className="chart-tooltip">
              <strong>{shortDate(point.date)}</strong><div>{label}: {format(point.value)}</div>
              {metric === 'cost' && <small>{point.costDays} / {point.expectedDays} services reported spend</small>}
              {metric === 'errorRate' && <small>{point.trafficDays} / {point.expectedDays} services reported usable request and error counts</small>}
            </div> : null
          }} />
          <Line dataKey="value" name={label} type="linear" stroke="#315ed4" strokeWidth={2.5} dot={values.filter(point => point.value !== null).length === 1} activeDot={{ r: 5 }} connectNulls={false} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div> : <div className="quiet chart-empty">No {label.toLowerCase()} observations for this selection.</div>}
  </section>
}

