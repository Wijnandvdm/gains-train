// Loaded on demand (see ExerciseProgress): Recharts is most of the app's JavaScript,
// and only this chart needs it.
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import type { SessionPoint } from '../data/types'
import { defaultRange, inRange, rangeChoices, type TimeRange } from '../lib/timeRange'
import { useToday } from '../lib/today'
import {
  formatDay,
  formatE1rm,
  formatKg,
  formatSet,
  formatShortDay,
  formatVolume,
  formatWeight,
  localDateString,
  parseLocalDate,
  plural,
} from '../lib/format'

/** In the order of the buttons; the chart opens on the first (volume per set). */
const METRICS = {
  volume: {
    label: 'Volume per set',
    title: 'Volume per set (weight × reps, averaged over the session’s sets)',
    value: (p: SessionPoint) => p.volume_per_set_kg,
    format: formatVolume,
  },
  top: {
    label: 'Top weight',
    title: 'Heaviest set per session',
    value: (p: SessionPoint) => p.top_weight_kg,
    format: formatWeight,
  },
  e1rm: {
    label: 'Estimated 1RM',
    title: 'Estimated 1RM per session',
    value: (p: SessionPoint) => p.best_e1rm_kg,
    format: formatE1rm,
  },
} as const
type Metric = keyof typeof METRICS

export default function ProgressChart({ sessions }: { sessions: SessionPoint[] }) {
  const navigate = useNavigate()
  const [metric, setMetric] = useState<Metric>('volume')
  const { title, value, format } = METRICS[metric]
  // Time filters only once there's more than 3 months to filter; the table follows them.
  const today = useToday()
  const choices = rangeChoices(sessions[0]?.performed_on ?? today, today)
  const [picked, setPicked] = useState<TimeRange | null>(null)
  const range = picked ?? defaultRange(choices)
  const shown = sessions.filter((p) => inRange(p.performed_on, range, today))
  const points = shown.map((p) => ({ ...p, time: parseLocalDate(p.performed_on).getTime() }))
  // The point you tapped (or have the mouse or your finger on, as you slide along the line): its
  // numbers show under the chart, with a link to its workout. A tap selects and doesn't open,
  // since points sit close together on a phone.
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const selected = shown.find((p) => p.workout_id === selectedId)
  const select = (state: { isTooltipActive: boolean; activeTooltipIndex?: unknown }) => {
    const point = state.isTooltipActive ? points[Number(state.activeTooltipIndex)] : undefined
    if (point) setSelectedId(point.workout_id)
  }
  const dot = {
    fill: 'var(--color-train-600)',
    stroke: 'var(--chart-surface)',
    strokeWidth: 2,
  }

  return (
    <figure className="card flex flex-col gap-2 p-3">
      <div role="group" aria-label="Chart metric" className="flex flex-wrap gap-1.5">
        {(Object.keys(METRICS) as Metric[]).map((m) => (
          <button
            key={m}
            type="button"
            aria-pressed={metric === m}
            onClick={() => setMetric(m)}
            className={`chip text-xs ${metric === m ? 'chip-active' : ''}`}
          >
            {METRICS[m].label}
          </button>
        ))}
      </div>
      {choices.length > 0 && (
        <div role="group" aria-label="Time range" className="flex flex-wrap gap-1.5">
          {choices.map((r) => (
            <button
              key={r.label}
              type="button"
              aria-pressed={range.label === r.label}
              onClick={() => setPicked(r)}
              className={`chip text-xs ${range.label === r.label ? 'chip-active' : ''}`}
            >
              {r.label}
            </button>
          ))}
        </div>
      )}
      <figcaption className="text-sm font-medium">{title}</figcaption>

      {/* touch-pan-y: sliding a finger sideways follows the points; up and down still scrolls. */}
      <div className="h-56 touch-pan-y [&_*:focus]:outline-none" aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            data={points}
            margin={{ top: 8, right: 12, bottom: 0, left: 0 }}
            onClick={select}
            onMouseMove={select}
            onTouchMove={select}
          >
            <CartesianGrid stroke="var(--chart-grid)" strokeWidth={1} vertical={false} />
            <XAxis
              dataKey="time"
              type="number"
              scale="time"
              domain={['dataMin', 'dataMax']}
              tickFormatter={(t: number) => formatShortDay(localDateString(new Date(t)))}
              tick={{ fill: 'var(--color-neutral-500)', fontSize: 12 }}
              tickLine={false}
              axisLine={{ stroke: 'var(--chart-grid)' }}
              minTickGap={24}
            />
            <YAxis
              dataKey={value}
              domain={['auto', 'auto']}
              tickFormatter={(v: number) => formatKg(Math.round(v))}
              tick={{ fill: 'var(--color-neutral-500)', fontSize: 12 }}
              tickLine={false}
              axisLine={false}
              width={44}
            />
            {/* Only the vertical line: the numbers show under the chart. */}
            <Tooltip
              cursor={{ stroke: 'var(--color-neutral-400)', strokeWidth: 1 }}
              content={() => null}
            />
            <Line
              type="monotone"
              dataKey={value}
              stroke="var(--color-train-600)"
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
              dot={({ key, cx, cy, payload }) => (
                <circle
                  key={key}
                  cx={cx}
                  cy={cy}
                  r={(payload as SessionPoint).workout_id === selected?.workout_id ? 6 : 4}
                  {...dot}
                />
              )}
              activeDot={{ r: 6, ...dot }}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>

      {selected ? (
        <p className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-sm">
          <span>
            <span className="font-semibold">{format(value(selected))}</span>
            <span className="text-neutral-500">
              {' '}
              · {formatDay(selected.performed_on)} · top set{' '}
              {formatSet(selected.top_weight_kg, selected.top_weight_reps)} ·{' '}
              {plural(selected.set_count, 'set')}
            </span>
          </span>
          <Link to={`/history/${selected.workout_id}`} className="font-medium underline">
            Open workout →
          </Link>
        </p>
      ) : (
        <p className="text-sm text-neutral-500">Tap a point for its numbers and its workout.</p>
      )}

      {/* The same numbers as a table, for screen readers and anyone who prefers them. */}
      <details className="text-sm">
        <summary className="cursor-pointer text-neutral-500">Show as table</summary>
        <table className="mt-2 w-full tabular-nums">
          <thead className="text-left text-xs text-neutral-500">
            <tr>
              <th className="py-1 font-medium">Date</th>
              <th className="py-1 font-medium">Top set</th>
              <th className="py-1 text-right font-medium">{METRICS[metric].label}</th>
            </tr>
          </thead>
          <tbody>
            {[...shown].reverse().map((p) => (
              // Tap a row for its workout (the date is the link, for keyboards and screen readers).
              <tr
                key={p.workout_id}
                onClick={() => navigate(`/history/${p.workout_id}`)}
                className="cursor-pointer border-t border-neutral-200 hover:bg-neutral-50 dark:border-neutral-800 dark:hover:bg-neutral-800/50"
              >
                <td className="py-1">
                  <Link
                    to={`/history/${p.workout_id}`}
                    onClick={(e) => e.stopPropagation()}
                    className="underline decoration-neutral-300 underline-offset-2 dark:decoration-neutral-600"
                  >
                    {formatDay(p.performed_on)}
                  </Link>
                </td>
                <td className="py-1">{formatSet(p.top_weight_kg, p.top_weight_reps)}</td>
                <td className="py-1 text-right">{format(value(p))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  )
}
