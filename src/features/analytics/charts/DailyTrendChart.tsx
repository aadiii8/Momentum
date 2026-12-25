import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import type { DailyAnalyticsBucket } from '@/domain/analytics'
import { formatDurationHms } from '@/domain/timer'

interface DailyTrendChartProps {
  data: readonly DailyAnalyticsBucket[]
}

interface ChartDatum {
  dateKey: string
  shortLabel: string
  productiveMinutes: number
  neutralMinutes: number
  breakMinutes: number
  productiveMs: number
  neutralMs: number
  breakMs: number
  totalTrackedMs: number
}

function formatShortDate(dateKey: string): string {
  const parts = dateKey.split('-')
  return `${parts[1] ?? ''}/${parts[2] ?? ''}`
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

interface TooltipPayloadItem {
  payload?: ChartDatum
}

function TrendTooltip({
  active,
  payload,
}: {
  active?: boolean
  payload?: TooltipPayloadItem[]
}) {
  const datum = payload?.[0]?.payload
  if (!active || !datum) {
    return null
  }
  return (
    <div className="rounded-[6px] border border-border bg-[#151519] px-3 py-2 text-[12px] text-foreground">
      <div className="mb-1.5 font-medium tabular-nums">{datum.dateKey}</div>
      <div className="space-y-1 text-[11px]">
        <div className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-muted-foreground">
            <span className="h-2 w-2 rounded-full bg-[#7b6cf6]" />
            Productive
          </span>
          <span className="font-mono tabular-nums">{formatDurationHms(datum.productiveMs)}</span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-muted-foreground">
            <span className="h-2 w-2 rounded-full bg-[#52525b]" />
            Neutral
          </span>
          <span className="font-mono tabular-nums">{formatDurationHms(datum.neutralMs)}</span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-muted-foreground">
            <span className="h-2 w-2 rounded-full bg-[#f59e0b]" />
            Break
          </span>
          <span className="font-mono tabular-nums">{formatDurationHms(datum.breakMs)}</span>
        </div>
        <div className="mt-1 flex items-center justify-between gap-4 border-t border-border pt-1 font-medium">
          <span>Total</span>
          <span className="font-mono tabular-nums">{formatDurationHms(datum.totalTrackedMs)}</span>
        </div>
      </div>
    </div>
  )
}

/** Stacked daily bar chart displaying Productive, Neutral, and Break minutes per day. */
export function DailyTrendChart({ data }: DailyTrendChartProps) {
  const hasAnyTime = data.some((d) => d.totalTrackedMs > 0)

  if (!hasAnyTime) {
    return (
      <div className="flex h-56 items-center justify-center rounded-[5px] border border-border bg-[#0e0e11] px-4 text-center text-[12px] text-muted-foreground">
        No tracked activity or focus sessions in this date range.
      </div>
    )
  }

  const chartData: ChartDatum[] = data.map((item) => ({
    dateKey: item.dateKey,
    shortLabel: formatShortDate(item.dateKey),
    productiveMinutes: Math.round((item.productiveMs / 60_000) * 10) / 10,
    neutralMinutes: Math.round((item.neutralMs / 60_000) * 10) / 10,
    breakMinutes: Math.round((item.breakMs / 60_000) * 10) / 10,
    productiveMs: item.productiveMs,
    neutralMs: item.neutralMs,
    breakMs: item.breakMs,
    totalTrackedMs: item.totalTrackedMs,
  }))

  return (
    <div className="h-56 w-full min-w-0">
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <BarChart data={chartData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
          <CartesianGrid stroke="#1f1f25" strokeDasharray="3 3" vertical={false} />
          <XAxis
            dataKey="shortLabel"
            tick={{ fill: '#7e818c', fontSize: 11 }}
            axisLine={{ stroke: '#1f1f25' }}
            tickLine={false}
          />
          <YAxis
            domain={[0, 'auto']}
            tickFormatter={formatMinutesTick}
            tick={{ fill: '#7e818c', fontSize: 11 }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip content={<TrendTooltip />} cursor={{ fill: 'rgba(255,255,255,0.03)' }} />
          <Bar dataKey="productiveMinutes" stackId="time" fill="#7b6cf6" radius={[0, 0, 0, 0]} />
          <Bar dataKey="neutralMinutes" stackId="time" fill="#52525b" radius={[0, 0, 0, 0]} />
          <Bar dataKey="breakMinutes" stackId="time" fill="#f59e0b" radius={[2, 2, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
