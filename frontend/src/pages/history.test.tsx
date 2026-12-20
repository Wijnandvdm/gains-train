import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { StoredRoutine } from '../data/types'
import { updateSettings } from '../data/db'
import { formatDay } from '../lib/format'
import { ROW, seedDevice, set, workout } from '../test/device'
import { renderApp } from '../test/utils'

const ROUTINE: StoredRoutine = {
  days: [
    { id: 'd1', name: 'Day1 · Legs', exercises: [] },
    { id: 'd2', name: 'Day2 · Back', exercises: [] },
  ],
}

/** A finished ride: 3 sets of 100 kg × 10 (3 000 kg). */
const ride = (id: string, performed_on: string, routine_day_id: string | null, name: string) =>
  workout({ id, performed_on, routine_day_id, name }, [
    [ROW.id, [1, 2, 3].map((n) => set(`${id}-${n}`, `${id}-we`, n, 100, 10))],
  ])

const WORKOUTS = [
  ride('aug', '2026-08-31', 'd2', 'Day2 · Back'),
  ride('legs', '2026-09-14', 'd1', 'Day1 · Legs'),
  ride('back', '2026-09-15', 'd2', 'Day2 · Back'),
  ride('extra', '2026-09-15', null, 'Cardio'),
]

const seed = () => seedDevice({ routine: ROUTINE, workouts: WORKOUTS })

const day = (iso: string) => screen.getByRole('button', { name: new RegExp(`^${formatDay(iso)}`) })

describe('PRs in history', () => {
  it('counts the PRs of a workout on its card, with the cup for a heavier weight', async () => {
    await seedDevice({
      workouts: [
        ride('first', '2026-09-08', null, 'Back'),
        workout({ id: 'heavy', performed_on: '2026-09-15', name: 'Heavy back' }, [
          [ROW.id, [set('h1', 'hwe', 1, 110, 8), set('h2', 'hwe', 2, 100, 12)]],
        ]),
      ],
    })
    renderApp('/history?month=2026-09&day=2026-09-15')

    const card = await screen.findByRole('link', { name: /Heavy back/ })
    expect(await within(card).findByRole('img', { name: '2 personal records' })).toHaveTextContent(
      '🏆 2 PRs',
    )
  })
})

describe('calendar history', () => {
  // Thursday 17 September 2026 (only the clock is faked; timers run as usual).
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 8, 17, 12))
  })
  afterEach(() => vi.useRealTimers())

  it('shows the month with rides filling up each week, and totals', async () => {
    await seed()
    renderApp('/history?month=2026-09')

    expect(await screen.findByRole('heading', { name: /september 2026/i })).toBeVisible()
    expect(await screen.findByText('3 rides · 9 sets · 9 000 kg')).toBeVisible()

    // The rings come with the Gains Line, which may load a moment later.
    await screen.findByRole('img', { name: 'Week goal reached' })
    // Each day's button names its workouts and the ride of the week (the ring isn't the only cue).
    expect(day('2026-09-15')).toHaveAccessibleName(
      `${formatDay('2026-09-15')}: Day2 · Back, Cardio: ride 3 of 3 this week`,
    )
    // Days you trained are rings that fill up with the week's rides: a third, then (two rides
    // on the 15th) the whole circle.
    const rides = (iso: string) =>
      day(iso).querySelector('[data-rides]')?.getAttribute('data-rides')
    expect(rides('2026-09-14')).toBe('1')
    expect(rides('2026-09-15')).toBe('3')
    expect(rides('2026-09-13')).toBeUndefined()
    // Three rides in the week of the 14th reach a station (the default target is 3).
    const week = day('2026-09-14').closest('tr')!
    expect(within(week).getByRole('img', { name: 'Week goal reached' })).toBeVisible()
    expect(screen.getByText('1 week in a row')).toBeVisible()

    // No legends: things explain themselves when tapped.
    expect(screen.queryByRole('list', { name: 'Week legend' })).toBeNull()

    // Today is selected; tap a ride day for its workouts below (and its ride of the week).
    expect(day('2026-09-17')).toHaveAttribute('aria-pressed', 'true')
    await userEvent.setup().click(day('2026-09-15'))
    await waitFor(() =>
      expect(screen.getByText('Ride 3 of 3 this week: week goal reached')).toBeVisible(),
    )
    expect(screen.getByRole('link', { name: /Cardio/ })).toHaveAttribute('href', '/history/extra')
    // Every ride was 100 × 10: nothing beat the first one, so no PRs.
    expect(screen.queryByRole('img', { name: /personal record/ })).toBeNull()
  })

  it('explains a week marker or pill when you tap it', async () => {
    await seed()
    const user = userEvent.setup()
    renderApp('/history?month=2026-09')

    await user.click(await screen.findByRole('button', { name: 'Week goal reached' }))
    expect(screen.getByRole('note')).toHaveTextContent(
      'Week goal reached: 3 workouts, your goal of 3.',
    )
    await user.click(screen.getByRole('heading', { name: 'History' })) // anywhere else
    expect(screen.queryByRole('note')).toBeNull()

    await user.click(screen.getByRole('button', { name: /^0 tickets/ }))
    expect(screen.getByRole('note')).toHaveTextContent(
      /^Tickets save your streak in a week that falls short\. You earn one every 4 weeks in a row/,
    )
  })

  it('takes you from a week bubble straight to your weekly target', async () => {
    await seed()
    const user = userEvent.setup()
    const router = renderApp('/history?month=2026-09')

    await user.click(await screen.findByRole('button', { name: 'Week goal reached' }))
    expect(screen.getByRole('note')).toHaveTextContent('Want a different weekly goal?')
    await user.click(screen.getByRole('link', { name: 'Change it →' }))

    // Settings loads on first use, then the router moves on.
    await waitFor(() => expect(router.state.location.pathname).toBe('/settings'))
    const target = await screen.findByLabelText('Workouts per week')
    await waitFor(() => expect(target).toHaveFocus())
  })

  it('selects days and moves between months', async () => {
    await seed()
    const user = userEvent.setup()
    const router = renderApp('/history?month=2026-09')

    await user.click(await screen.findByRole('button', { name: /: Day1 · Legs:/ }))
    expect(router.state.location.search).toBe('?month=2026-09&day=2026-09-14')
    expect(screen.getByRole('link', { name: /Day1 · Legs/ })).toHaveAttribute(
      'href',
      '/history/legs',
    )

    await user.click(day('2026-09-13'))
    expect(screen.getByText(/Rest day/)).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'Previous month' }))
    expect(await screen.findByRole('heading', { name: /august 2026/i })).toBeVisible()
    expect(await screen.findByText('1 ride · 3 sets · 3 000 kg')).toBeVisible()
    expect(router.state.location.search).toBe('?month=2026-08')
  })

  it('jumps back to today with one tap', async () => {
    await seed()
    const user = userEvent.setup()
    const router = renderApp('/history?month=2006-03')

    await user.click(await screen.findByRole('button', { name: 'Today' }))
    await waitFor(() => expect(router.state.location.search).toBe('?day=2026-09-17'))
    await waitFor(() => expect(day('2026-09-17')).toHaveAttribute('aria-pressed', 'true'))
    // On today, there's nowhere to jump to.
    expect(screen.queryByRole('button', { name: 'Today' })).toBeNull()
  })

  it('picks a month from the year, and a year from the years', async () => {
    await seed()
    const user = userEvent.setup()
    const router = renderApp('/history?month=2026-09')
    const months = (year: number) => screen.getByRole('group', { name: `Months of ${year}` })
    const shows = (heading: string | RegExp) =>
      waitFor(() => expect(screen.getByRole('heading', { name: heading })).toBeVisible())

    // The month's name opens the months of its year; nothing after this month.
    await user.click(await screen.findByRole('button', { name: /^September 2026, pick a month/i }))
    await waitFor(() =>
      expect(within(months(2026)).getByRole('button', { name: 'Oct' })).toBeDisabled(),
    )
    await user.click(within(months(2026)).getByRole('button', { name: 'Mar' }))
    await waitFor(() => expect(router.state.location.search).toBe('?month=2026-03'))
    await shows(/march 2026/i)

    // From the months, the year opens twelve years at a time (the last page ends this year).
    await user.click(screen.getByRole('button', { name: /^March 2026, pick a month/i }))
    await user.click(await screen.findByRole('button', { name: '2026, pick a year' }))
    await shows('2015 – 2026')
    await user.click(screen.getByRole('button', { name: 'Earlier years' }))
    await shows('2003 – 2014')
    await user.click(screen.getByRole('button', { name: '2006' }))
    await waitFor(() => expect(months(2006)).toBeVisible())
    await user.click(within(months(2006)).getByRole('button', { name: 'Jun' }))
    await waitFor(() => expect(router.state.location.search).toBe('?month=2006-06'))
    await shows(/june 2006/i)
  })

  it('can show a week at a time (a choice in Settings)', async () => {
    await seed()
    await updateSettings({ calendar_view: 'week' })
    const user = userEvent.setup()
    renderApp('/history')

    // This week, today selected; its rides add up below.
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: /^14\s–\s20 Sept 2026, pick a month/ }),
      ).toBeVisible(),
    )
    await waitFor(() => expect(day('2026-09-17')).toHaveAttribute('aria-pressed', 'true'))
    await waitFor(() => expect(screen.getByText('3 rides · 9 sets · 9 000 kg')).toBeVisible())
    // Only its seven days (the 13th and 21st are in the weeks around it).
    expect(
      screen.queryByRole('button', { name: new RegExp(`^${formatDay('2026-09-13')}`) }),
    ).toBeNull()
    expect(
      screen.queryByRole('button', { name: new RegExp(`^${formatDay('2026-09-21')}`) }),
    ).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Previous week' }))
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: /^7\s–\s13 Sept 2026, pick a month/ }),
      ).toBeVisible(),
    )
    await waitFor(() => expect(screen.getByText('No rides this week yet.')).toBeVisible())
  })

  it('can show a whole year (a choice in Settings)', async () => {
    await seed()
    await updateSettings({ calendar_view: 'year' })
    const user = userEvent.setup()
    const router = renderApp('/history')

    await waitFor(() =>
      expect(screen.getByRole('button', { name: /^2026, pick a year/ })).toBeVisible(),
    )
    await waitFor(() => expect(screen.getByText('4 rides · 12 sets · 12 000 kg')).toBeVisible())
    // A day you trained, in its small month: tap it for its rides.
    await user.click(day('2026-08-31'))
    await waitFor(() =>
      expect(screen.getByRole('link', { name: /Day2 · Back/ })).toHaveAttribute(
        'href',
        '/history/aug',
      ),
    )

    // The year opens the years: pick one to show it.
    await user.click(screen.getByRole('button', { name: /^2026, pick a year/ }))
    await user.click(await screen.findByRole('button', { name: '2019' }))
    await waitFor(() => expect(router.state.location.search).toBe('?year=2019'))
    await waitFor(() => expect(screen.getByText('No rides this year yet.')).toBeVisible())
  })

  it('opens on a specific day (e.g. coming back from a workout)', async () => {
    await seed()
    renderApp('/history?month=2026-09&day=2026-09-14')
    expect(await screen.findByRole('link', { name: /Day1 · Legs/ })).toBeVisible()
    expect(day('2026-09-14')).toHaveAttribute('aria-pressed', 'true')
  })
})
