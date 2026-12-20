/** Month grids for the calendar. Months are "YYYY-MM", days "YYYY-MM-DD" (local dates). */
import { DATE_LOCALE, localDateString, parseLocalDate } from './format'

export type Month = string

export function monthOf(isoDate: string): Month {
  return isoDate.slice(0, 7)
}

function parts(month: Month): [number, number] {
  const [y, m] = month.split('-').map(Number)
  return [y!, m! - 1]
}

export function isValidMonth(value: string | null): value is Month {
  return value !== null && /^\d{4}-(0[1-9]|1[0-2])$/.test(value)
}

export function shiftMonth(month: Month, delta: number): Month {
  const [y, m] = parts(month)
  return monthOf(localDateString(new Date(y, m + delta, 1)))
}

/** First and last day, inclusive (for the API's performed_from / performed_to). */
export function monthRange(month: Month): { from: string; to: string } {
  const [y, m] = parts(month)
  return {
    from: localDateString(new Date(y, m, 1)),
    to: localDateString(new Date(y, m + 1, 0)),
  }
}

/** Weeks (Monday first) of day strings; null pads the days outside the month. */
export function monthGrid(month: Month): (string | null)[][] {
  const [y, m] = parts(month)
  const daysInMonth = new Date(y, m + 1, 0).getDate()
  const leading = (new Date(y, m, 1).getDay() + 6) % 7 // Monday = 0
  const cells: (string | null)[] = [
    ...Array<null>(leading).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => localDateString(new Date(y, m, i + 1))),
  ]
  while (cells.length % 7) cells.push(null)
  return Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7))
}

const monthFormat = new Intl.DateTimeFormat(DATE_LOCALE, { month: 'long', year: 'numeric' })

export function monthLabel(month: Month): string {
  const [y, m] = parts(month)
  return monthFormat.format(new Date(y, m, 1))
}

const weekFormat = new Intl.DateTimeFormat(DATE_LOCALE, {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
})

/** The days of the week that starts on this Monday. */
export function weekDays(monday: string): string[] {
  const d = parseLocalDate(monday)
  return Array.from({ length: 7 }, (_, i) =>
    localDateString(new Date(d.getFullYear(), d.getMonth(), d.getDate() + i)),
  )
}

/** "14 – 20 Sept 2026" for the week starting on this Monday. */
export function weekLabel(monday: string): string {
  const days = weekDays(monday)
  return weekFormat.formatRange(parseLocalDate(days[0]!), parseLocalDate(days[6]!))
}

const shortMonthFormat = new Intl.DateTimeFormat(DATE_LOCALE, { month: 'short' })

/** The months of a year, January first, with their short names ("Jan"), for the month picker. */
export function yearMonths(year: number): { month: Month; label: string }[] {
  return Array.from({ length: 12 }, (_, m) => ({
    month: monthOf(localDateString(new Date(year, m, 1))),
    label: shortMonthFormat.format(new Date(year, m, 1)),
  }))
}

/** Narrow weekday names, Monday first ("M T W T F S S" in English). */
export function weekdayLabels(): { short: string; long: string }[] {
  const short = new Intl.DateTimeFormat(DATE_LOCALE, { weekday: 'narrow' })
  const long = new Intl.DateTimeFormat(DATE_LOCALE, { weekday: 'long' })
  return Array.from({ length: 7 }, (_, i) => {
    const day = new Date(2024, 0, 1 + i) // 1 Jan 2024 was a Monday
    return { short: short.format(day), long: long.format(day) }
  })
}
