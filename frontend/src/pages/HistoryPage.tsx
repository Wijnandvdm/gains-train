import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import type { CalendarView, WorkoutSummary } from '../data/types'
import { DEFAULT_SETTINGS } from '../data/db'
import { useSettings } from '../settings'
import { LinePills, WeekMarker } from '../components/GainsLine'
import { BackIcon } from '../components/icons'
import { type GainsLine, nextMonday, onTheLine, previousMonday, weekOf } from '../data/line'
import { HISTORY } from '../copy'
import { useGainsLine } from '../line'
import { Spinner } from '../components/Spinner'
import {
  isValidMonth,
  type Month,
  monthGrid,
  monthLabel,
  monthOf,
  monthRange,
  shiftMonth,
  weekDays,
  weekdayLabels,
  weekLabel,
  yearMonths,
} from '../lib/calendar'
import { formatDay, formatVolume, parseLocalDate, plural } from '../lib/format'
import { useToday } from '../lib/today'
import { useHistoryPrs, useWorkoutSummaries } from '../workout/hooks'
import type { WorkoutPrs } from '../workout/prs'
import { PrCount } from '../components/workout/PrBadge'

export function HistoryPage() {
  // The period and the selected day live in the URL, so "back" from a workout returns right
  // here. A link with just a day (`?day=`) opens the period that day is in.
  const [params, setParams] = useSearchParams()
  const today = useToday()
  const view: CalendarView = useSettings()?.calendar_view ?? DEFAULT_SETTINGS.calendar_view
  const paramDay = params.get('day')
  const anchor = paramDay && /^\d{4}-\d{2}-\d{2}$/.test(paramDay) ? paramDay : today
  const period = periodOf(view, params, anchor)
  const { from, to } = period

  const { data: workouts = [], isPending } = useWorkoutSummaries(from, to)
  const line = useGainsLine()

  const byDay = new Map<string, WorkoutSummary[]>()
  for (const w of [...workouts].reverse()) {
    byDay.set(w.performed_on, [...(byDay.get(w.performed_on) ?? []), w])
  }

  // Selected day: from the URL, else today (in this period), else the period's latest workout.
  const within = (day: string | null) => day !== null && day >= from && day <= to
  const selected = within(paramDay)
    ? paramDay
    : within(today)
      ? today
      : (workouts[0]?.performed_on ?? null)
  // Tapping the period's name picks a month (then its year picks a year), instead of the days.
  const [picking, setPicking] = useState<Picking | null>(null)

  /** Show another period (`[param, value]`, e.g. ['month', '2026-09']), or select a day. */
  function go(update: { to?: [string, string]; day?: string }) {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        if (update.to) {
          for (const p of ['month', 'week', 'year']) next.delete(p)
          next.set(...update.to)
          next.delete('day')
        }
        if (update.day) next.set('day', update.day)
        return next
      },
      { replace: true },
    )
  }
  /** Open the month you picked: that month, its first week, or its year. */
  function goToMonth(month: Month) {
    setPicking(null)
    if (view === 'week') go({ to: ['week', weekOf(`${month}-01`)] })
    else if (view === 'year') go({ to: ['year', month.slice(0, 4)] })
    else go({ to: ['month', month] })
  }

  const finished = workouts.filter((w) => w.status === 'completed')
  const sets = finished.reduce((sum, w) => sum + w.set_count, 0)
  const volume = finished.reduce((sum, w) => sum + w.volume_kg, 0)

  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">History</h1>
        {(selected !== today || picking) && (
          <button
            type="button"
            className="btn py-1"
            onClick={() => {
              setPicking(null)
              setParams({ day: today }, { replace: true }) // the period today is in
            }}
          >
            Today
          </button>
        )}
      </div>

      {line && <LinePills line={line} />}

      <div className="card flex flex-col gap-3 p-3">
        {picking ? (
          <MonthPicker
            picking={picking}
            month={period.month}
            today={today}
            onPicking={setPicking}
            onPick={goToMonth}
            onYear={
              view === 'year'
                ? (year) => {
                    setPicking(null)
                    go({ to: ['year', String(year)] })
                  }
                : undefined
            }
          />
        ) : (
          <>
            <div className="flex items-center justify-between">
              <Arrow label={`Previous ${view}`} onClick={() => go({ to: period.shift(-1) })} />
              <h2 aria-live="polite">
                <button
                  type="button"
                  className="rounded-lg px-2 py-1 font-semibold capitalize tabular-nums hover:bg-neutral-100 dark:hover:bg-neutral-800"
                  aria-label={`${period.label}, pick a ${view === 'year' ? 'year' : 'month'}`}
                  onClick={() =>
                    setPicking(
                      view === 'year'
                        ? { years: yearsPage(Number(period.month.slice(0, 4)), today) }
                        : { year: Number(period.month.slice(0, 4)) },
                    )
                  }
                >
                  {period.label}
                </button>
              </h2>
              <Arrow
                label={`Next ${view}`}
                next
                disabled={to >= today}
                onClick={() => go({ to: period.shift(1) })}
              />
            </div>

            {view === 'year' ? (
              <YearGrid
                year={Number(from.slice(0, 4))}
                byDay={byDay}
                selected={selected}
                today={today}
                onSelect={(day) => go({ day })}
              />
            ) : (
              <CalendarGrid
                weeks={view === 'week' ? [weekDays(from)] : monthGrid(period.month)}
                byDay={byDay}
                selected={selected}
                today={today}
                line={line}
                onSelect={(day) => go({ day })}
              />
            )}
          </>
        )}
      </div>

      {isPending ? (
        <Spinner />
      ) : (
        <>
          <p className="text-sm text-neutral-500">
            {finished.length === 0
              ? `No rides this ${view} yet.`
              : `${finished.length} ${finished.length === 1 ? 'ride' : 'rides'} · ${sets} sets · ${formatVolume(volume)}`}
          </p>
          {selected && (
            <DayWorkouts
              day={selected}
              workouts={byDay.get(selected) ?? []}
              rides={ridesUpTo(line, selected, byDay.get(selected) ?? [])}
              target={line?.target ?? 0}
              isFuture={selected > today}
            />
          )}
        </>
      )}
    </section>
  )
}

/**
 * The period the calendar shows: from the URL (`month`, `week` or `year`), else the one the
 * anchor day is in. With its first and last day, its name, a month in it (for the picker),
 * and the URL of the period before or after.
 */
function periodOf(view: CalendarView, params: URLSearchParams, anchor: string) {
  if (view === 'week') {
    const param = params.get('week')
    const monday = param && /^\d{4}-\d{2}-\d{2}$/.test(param) ? weekOf(param) : weekOf(anchor)
    const days = weekDays(monday)
    return {
      from: monday,
      to: days[6]!,
      label: weekLabel(monday),
      month: monthOf(monday),
      shift: (by: number): [string, string] => [
        'week',
        by < 0 ? previousMonday(monday) : nextMonday(monday),
      ],
    }
  }
  if (view === 'year') {
    const param = params.get('year')
    const year = param && /^\d{4}$/.test(param) ? Number(param) : Number(anchor.slice(0, 4))
    return {
      from: `${year}-01-01`,
      to: `${year}-12-31`,
      label: String(year),
      month: `${year}-01`,
      shift: (by: number): [string, string] => ['year', String(year + by)],
    }
  }
  const month: Month = isValidMonth(params.get('month')) ? params.get('month')! : monthOf(anchor)
  return {
    ...monthRange(month),
    label: monthLabel(month),
    month,
    shift: (by: number): [string, string] => ['month', shiftMonth(month, by)],
  }
}

/** The page of twelve years that a year is on: the last page ends this year. */
function yearsPage(year: number, today: string): number {
  const thisYear = Number(today.slice(0, 4))
  return thisYear - 11 - Math.floor((thisYear - year) / 12) * 12
}

/** The month picker shows a year's months, or (from its year) twelve years to pick from. */
type Picking = { year: number } | { years: number }

function Arrow({
  label,
  next = false,
  disabled = false,
  onClick,
}: {
  label: string
  next?: boolean
  disabled?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      className="rounded-lg p-1.5 text-neutral-500 hover:bg-neutral-100 disabled:opacity-30 dark:hover:bg-neutral-800"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
    >
      <span className={`block ${next ? '-scale-x-100' : ''}`}>
        <BackIcon />
      </span>
    </button>
  )
}

/**
 * Jump to another month: the months of a year (arrows for the year before and after), or tap
 * the year for twelve years at a time. Nothing after this month.
 */
function MonthPicker({
  picking,
  month,
  today,
  onPicking,
  onPick,
  onYear,
}: {
  picking: Picking
  month: Month
  today: string
  onPicking: (picking: Picking) => void
  onPick: (month: Month) => void
  /** Picking a year opens it (the year view), instead of its months. */
  onYear?: (year: number) => void
}) {
  const thisYear = Number(today.slice(0, 4))
  const cell = (pressed: boolean) =>
    `h-11 rounded-lg text-sm tabular-nums transition disabled:opacity-30 ${
      pressed
        ? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900'
        : 'hover:bg-neutral-100 dark:hover:bg-neutral-800'
    }`

  if ('year' in picking) {
    const { year } = picking
    return (
      <>
        <div className="flex items-center justify-between">
          <Arrow label="Previous year" onClick={() => onPicking({ year: year - 1 })} />
          <button
            type="button"
            className="rounded-lg px-2 py-1 font-semibold tabular-nums hover:bg-neutral-100 dark:hover:bg-neutral-800"
            aria-label={`${year}, pick a year`}
            // Pages of twelve years, the last one ending this year.
            onClick={() => onPicking({ years: yearsPage(year, today) })}
          >
            {year}
          </button>
          <Arrow
            label="Next year"
            next
            disabled={year >= thisYear}
            onClick={() => onPicking({ year: year + 1 })}
          />
        </div>
        <div className="grid grid-cols-3 gap-1" role="group" aria-label={`Months of ${year}`}>
          {yearMonths(year).map((m) => (
            <button
              key={m.month}
              type="button"
              aria-pressed={m.month === month}
              disabled={m.month > monthOf(today)}
              onClick={() => onPick(m.month)}
              className={`${cell(m.month === month)} ${m.month === monthOf(today) && m.month !== month ? 'font-bold underline decoration-2 underline-offset-4' : ''}`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </>
    )
  }

  const from = picking.years
  const years = Array.from({ length: 12 }, (_, i) => from + i)
  return (
    <>
      <div className="flex items-center justify-between">
        <Arrow label="Earlier years" onClick={() => onPicking({ years: from - 12 })} />
        <h2 className="font-semibold tabular-nums">
          {from} – {from + 11}
        </h2>
        <Arrow
          label="Later years"
          next
          disabled={from + 11 >= thisYear}
          onClick={() => onPicking({ years: from + 12 })}
        />
      </div>
      <div className="grid grid-cols-3 gap-1" role="group" aria-label="Years">
        {years.map((y) => (
          <button
            key={y}
            type="button"
            aria-pressed={String(y) === month.slice(0, 4)}
            disabled={y > thisYear}
            onClick={() => (onYear ? onYear(y) : onPicking({ year: y }))}
            className={cell(String(y) === month.slice(0, 4))}
          >
            {y}
          </button>
        ))}
      </div>
    </>
  )
}

function CalendarGrid({
  weeks,
  byDay,
  selected,
  today,
  line,
  onSelect,
}: {
  /** Weeks of days, Monday first (null pads the days outside a month). */
  weeks: (string | null)[][]
  byDay: Map<string, WorkoutSummary[]>
  selected: string | null
  today: string
  line: GainsLine | undefined
  onSelect: (day: string) => void
}) {
  const weekdays = weekdayLabels()
  return (
    <table className="w-full table-fixed border-separate border-spacing-0.5">
      <thead>
        <tr>
          {weekdays.map((d) => (
            <th
              key={d.long}
              scope="col"
              abbr={d.long}
              className="pb-1 text-xs font-medium text-neutral-500"
            >
              {d.short}
            </th>
          ))}
          <th scope="col" className="w-9 pb-1 text-xs font-medium text-neutral-500">
            Week
          </th>
        </tr>
      </thead>
      <tbody>
        {weeks.map((week, w) => (
          <tr key={w}>
            {week.map((day, i) => {
              if (!day) return <td key={i} />
              const dayWorkouts = byDay.get(day) ?? []
              const isSelected = day === selected
              const isToday = day === today
              const rides = ridesUpTo(line, day, dayWorkouts)
              const target = line?.target ?? 0
              const label = [
                formatDay(day),
                isToday ? 'today' : null,
                dayWorkouts.map((w) => w.name ?? 'Workout').join(', ') || 'no workout',
                rides > 0 && target > 0 ? `ride ${rides} of ${target} this week` : null,
              ]
                .filter(Boolean)
                .join(': ')
              return (
                <td key={i} className="p-0">
                  <button
                    type="button"
                    aria-label={label}
                    aria-pressed={isSelected}
                    disabled={day > today && dayWorkouts.length === 0}
                    onClick={() => onSelect(day)}
                    className={`flex h-11 w-full flex-col items-center justify-center gap-1 rounded-lg text-sm tabular-nums transition disabled:opacity-30 ${
                      isSelected
                        ? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900'
                        : 'hover:bg-neutral-100 dark:hover:bg-neutral-800'
                    } ${isToday && !isSelected ? 'font-bold underline decoration-2 underline-offset-4' : ''}`}
                  >
                    {dayWorkouts.length > 0 ? (
                      <span className="relative grid h-8 w-8 place-items-center font-semibold text-neutral-900 dark:text-neutral-100">
                        <RideRing
                          rides={rides}
                          target={target}
                          size={32}
                          className="absolute inset-0"
                        />
                        <span className="relative">{parseLocalDate(day).getDate()}</span>
                      </span>
                    ) : (
                      parseLocalDate(day).getDate()
                    )}
                  </button>
                </td>
              )
            })}
            <td className="p-0">
              <WeekColumn monday={weekOf(week.find(Boolean)!)} line={line} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/** A whole year: twelve small months, the days you trained filled in. Tap a day for its rides. */
function YearGrid({
  year,
  byDay,
  selected,
  today,
  onSelect,
}: {
  year: number
  byDay: Map<string, WorkoutSummary[]>
  selected: string | null
  today: string
  onSelect: (day: string) => void
}) {
  const weekdays = weekdayLabels()
  return (
    <div className="grid grid-cols-3 gap-x-3 gap-y-4">
      {yearMonths(year).map(({ month, label }) => (
        <table key={month} className="w-full table-fixed border-separate border-spacing-0">
          <caption className="pb-1 text-left text-xs font-semibold">{label}</caption>
          <thead>
            <tr>
              {weekdays.map((d) => (
                <th
                  key={d.long}
                  scope="col"
                  abbr={d.long}
                  className="text-[9px] font-normal text-neutral-500"
                >
                  {d.short}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {monthGrid(month).map((week, w) => (
              <tr key={w}>
                {week.map((day, i) => {
                  if (!day) return <td key={i} />
                  const dayWorkouts = byDay.get(day) ?? []
                  const trained = dayWorkouts.length > 0
                  const isSelected = day === selected
                  const isToday = day === today
                  const label = [
                    formatDay(day),
                    isToday ? 'today' : null,
                    dayWorkouts.map((w) => w.name ?? 'Workout').join(', ') || 'no workout',
                  ]
                    .filter(Boolean)
                    .join(': ')
                  return (
                    <td key={i} className="p-0">
                      <button
                        type="button"
                        aria-label={label}
                        aria-pressed={isSelected}
                        disabled={day > today && !trained}
                        onClick={() => onSelect(day)}
                        className={`grid h-5 w-full place-items-center rounded text-[10px] tabular-nums disabled:opacity-30 ${
                          isSelected
                            ? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900'
                            : trained
                              ? 'bg-done-600 font-semibold text-white dark:bg-done-700'
                              : ''
                        } ${isToday && !isSelected ? 'font-bold underline' : ''}`}
                      >
                        {parseLocalDate(day).getDate()}
                      </button>
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      ))}
    </div>
  )
}

/** The week's rides up to and including this day: 0 when the day has no finished ride. */
function ridesUpTo(line: GainsLine | undefined, day: string, workouts: WorkoutSummary[]): number {
  if (!workouts.some((w) => w.status === 'completed')) return 0
  return line?.weeks.get(weekOf(day))?.rides.filter((d) => d <= day).length ?? 0
}

/** The week's marker, with the track joining the weeks before and after while the line runs. */
function WeekColumn({ monday, line }: { monday: string; line: GainsLine | undefined }) {
  const at = (m: string) => line?.weeks.get(m)
  // The track joins two weeks when the first is on the line and the second goes on with it,
  // or is this week, with the train on its way.
  const joins = (a: string, b: string) =>
    onTheLine(at(a)) && (onTheLine(at(b)) || at(b)?.state === 'open')
  return (
    <WeekMarker
      week={at(monday)}
      target={line?.target ?? 0}
      fromAbove={joins(previousMonday(monday), monday)}
      onBelow={joins(monday, nextMonday(monday))}
    />
  )
}

/**
 * A day you trained: a ring in as many parts as your weekly target, filled with the week's
 * rides so far. The ride that reaches the week's goal closes the circle.
 */
function RideRing({
  rides,
  target,
  size,
  className = '',
}: {
  rides: number
  target: number
  size: number
  className?: string
}) {
  const stroke = size / 8
  const r = (size - stroke) / 2
  const around = 2 * Math.PI * r
  const parts = Math.max(target, 1)
  const gap = parts === 1 ? 0 : stroke / 2
  const part = around / parts - gap
  const filled = Math.min(rides, parts)
  // Dashes, starting at the top: the filled parts, then nothing for the rest of the way round.
  const dashes = Array.from({ length: filled }, (_, i) => [part, i < filled - 1 ? gap : around])
  return (
    <svg
      aria-hidden="true"
      data-rides={filled}
      viewBox={`0 0 ${size} ${size}`}
      width={size}
      height={size}
      className={`-rotate-90 ${className}`}
    >
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        strokeWidth={stroke}
        strokeDasharray={`${part} ${gap}`}
        className="fill-white stroke-neutral-200 dark:fill-neutral-900 dark:stroke-neutral-700"
      />
      {filled > 0 && (
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          strokeDasharray={dashes.flat().join(' ')}
          className="stroke-done-700 dark:stroke-done-600"
        />
      )}
    </svg>
  )
}

function DayWorkouts({
  day,
  workouts,
  rides,
  target,
  isFuture,
}: {
  day: string
  workouts: WorkoutSummary[]
  /** The week's rides up to this day (its ring in the calendar). */
  rides: number
  target: number
  isFuture: boolean
}) {
  const prs = useHistoryPrs()
  return (
    <div className="flex flex-col gap-2">
      <div>
        <h2 className="font-semibold">{formatDay(day)}</h2>
        {rides > 0 && target > 0 && (
          <p className="text-sm text-neutral-500">
            Ride {rides} of {target} this week
            {rides === target ? ': week goal reached' : rides > target ? ': a bonus ride' : ''}
          </p>
        )}
      </div>
      {workouts.length === 0 ? (
        <p className="text-sm text-neutral-500">{isFuture ? 'Not there yet.' : HISTORY.restDay}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {workouts.map((workout) => (
            <li key={workout.id}>
              <WorkoutCard workout={workout} prs={prs?.get(workout.id)} />
            </li>
          ))}
        </ul>
      )}
      {!isFuture && (
        // Trained but didn't log it: add it from memory.
        <Link to={`/history/new/${day}`} className="btn self-start">
          + Add a workout from memory
        </Link>
      )}
    </div>
  )
}

function WorkoutCard({ workout, prs }: { workout: WorkoutSummary; prs?: WorkoutPrs }) {
  const inProgress = workout.status === 'in_progress'
  return (
    <Link
      to={inProgress ? '/workout' : `/history/${workout.id}`}
      className="card flex flex-col gap-1 p-3 transition hover:border-train-500"
    >
      <span className="truncate font-medium">{workout.name ?? 'Workout'}</span>
      <span className="truncate text-sm text-neutral-500">
        {workout.exercise_names.join(' · ') || 'No exercises'}
      </span>
      <span className="flex items-center gap-3 text-sm">
        {inProgress ? (
          <span className="font-medium text-train-600 dark:text-train-500">In progress</span>
        ) : (
          <>
            <span>{plural(workout.set_count, 'set')}</span>
            <span className="text-neutral-500">{formatVolume(workout.volume_kg)}</span>
            {prs && <PrCount prs={prs} />}
          </>
        )}
      </span>
    </Link>
  )
}
