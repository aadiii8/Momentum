import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import type { CategoryBreakdownItem } from '@/domain/analytics'
import { formatDurationHms } from '@/domain/timer'

interface CategoryDistributionChartProps {
  items: readonly CategoryBreakdownItem[]
}

interface CategoryDatum {
  name: string
  minutes: number
  durationMs: number
  percentage: number
  color: string
}

function formatMinutesTick(minutes: number): string {
  if (minutes === 0) {
    return '0m'
  }
  if (minutes >= 60) {
    const hrs = Math.round((minutes / 60) * 10) / 10
    return `${hrs}h`
  }
  return `${Math.round(minutes)}m`
}

function CategoryTooltip({
  active,
  payload,
}: {
  active?: boolean
  payload?: Array<{ payload?: CategoryDatum }>
}) {
  const datum = payload?.[0]?.payload
  if (!active || !datum) {
    return null
  }
  return (
    <div className="rounded-[6px] border border-border bg-[#151519] px-3 py-2 text-[12px] text-foreground">
      <div className="flex items-center gap-2 font-medium">
        <span className="h-2 w-2 rounded-full" style={{ backgroundColor: datum.color }} />
        <span>{datum.name}</span>
      </div>
      <div className="mt-1 flex items-center gap-3 text-[11px] text-muted-foreground">
        <span className="font-mono tabular-nums text-foreground">
          {formatDurationHms(datum.durationMs)}
        </span>
        <span className="tabular-nums">{datum.percentage.toFixed(1)}%</span>
      </div>
    </div>
  )
}

/** Horizontal Recharts distribution chart showing tracked minutes per category. */
export function CategoryDistributionChart({ items }: CategoryDistributionChartProps) {
  if (items.length === 0) {
    return (
      <div className="flex h-56 items-center justify-center rounded-[5px] border border-border bg-[#0e0e11] px-4 text-center text-[12px] text-muted-foreground">
        No category time distribution to visualize for this period.
      </div>
    )
  }

  const chartData: CategoryDatum[] = items.slice(0, 8).map((item) => ({
    name: item.isArchived ? `${item.name} (Archived)` : item.name,
    minutes: Math.round((item.durationMs / 60_000) * 10) / 10,
    durationMs: item.durationMs,
    percentage: item.percentage,
    color: item.color,
  }))

  return (
    <div className="h-56 w-full min-w-0">
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <BarChart
          data={chartData}
          layout="vertical"
          margin={{ top: 4, right: 16, left: 8, bottom: 0 }}
        >
          <CartesianGrid stroke="#1f1f25" strokeDasharray="3 3" horizontal={false} />
          <XAxis
            type="number"
            domain={[0, 'auto']}
            tickFormatter={formatMinutesTick}
            tick={{ fill: '#7e818c', fontSize: 11 }}
            axisLine={{ stroke: '#1f1f25' }}
            tickLine={false}
          />
          <YAxis
            type="category"
            dataKey="name"
            width={110}
            tick={{ fill: '#d4d4d8', fontSize: 11 }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip content={<CategoryTooltip />} cursor={{ fill: 'rgba(255,255,255,0.03)' }} />
          <Bar dataKey="minutes" radius={[0, 3, 3, 0]}>
            {chartData.map((entry, idx) => (
              <Cell key={`${entry.name}-${idx}`} fill={entry.color} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
