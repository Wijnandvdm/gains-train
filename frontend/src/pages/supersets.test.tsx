import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import type { StoredRoutine } from '../data/types'
import { db, getStoredRoutine } from '../data/db'
import { DAY2_ROUTINE, PULLDOWN, ROW, seedDevice, set, workout } from '../test/device'
import { renderApp } from '../test/utils'

const card = () => screen.getByRole('region', { name: 'Current set' })
const LINK = `Superset ${PULLDOWN.name} with ${ROW.name}`

/** Last time: rows 80×12, 80×10 and pulldown 50×10, 50×8. */
const LAST = workout({ id: 'last', name: 'Day2 · Back & Triceps', routine_day_id: 'day2' }, [
  [ROW.id, [set('r1', 'we-r', 1, 80, 12), set('r2', 'we-r', 2, 80, 10)]],
  [PULLDOWN.id, [set('p1', 'we-p', 1, 50, 10), set('p2', 'we-p', 2, 50, 8)]],
])

/** Rows and pulldown, two sets each; `superset`: the pulldown linked to the rows. */
const routine = (superset: boolean): StoredRoutine => ({
  days: [
    {
      ...DAY2_ROUTINE.days[0]!,
      exercises: [
        { exercise_id: ROW.id, sets: 2 },
        { exercise_id: PULLDOWN.id, sets: 2, ...(superset && { superset: true }) },
      ],
    },
  ],
})

/** Waits until the card shows this exercise's set, then ticks it off. */
async function done(user: ReturnType<typeof userEvent.setup>, name: string, label: string) {
  await waitFor(() => {
    expect(within(card()).getByText(name)).toBeVisible()
    expect(within(card()).getByLabelText(`Set ${label}`)).toBeVisible()
    expect(within(card()).getByLabelText('kg')).not.toHaveValue('')
  })
  await user.click(within(card()).getByRole('button', { name: '✓ Done' }))
}

describe('supersets', () => {
  it('are nowhere until you switch them on in Settings', async () => {
    await seedDevice({ routine: routine(true), workouts: [LAST] })
    const user = userEvent.setup()
    renderApp('/workout')

    // Not even a routine's links count: one exercise after the other, as usual.
    await done(user, ROW.name, '1 of 2')
    await waitFor(() => {
      expect(within(card()).getByLabelText('Set 2 of 2')).toBeVisible()
      expect(within(card()).getByText(ROW.name)).toBeVisible()
    })
    expect(screen.queryByRole('button', { name: LINK })).toBeNull()

    // The editor, opened on its own (not navigated to, mid-workout: that navigation was
    // sometimes dropped in a full test run, leaving the workout on screen).
    cleanup()
    renderApp('/routine')
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Save routine' })).toBeVisible()
      expect(screen.getByText(PULLDOWN.name)).toBeVisible()
    })
    expect(screen.queryByRole('button', { name: LINK })).toBeNull()
  })

  it('are linked in the routine editor', async () => {
    await seedDevice({ routine: routine(false), settings: { supersets: true } })
    const user = userEvent.setup()
    renderApp('/routine')

    await user.click(await screen.findByRole('button', { name: LINK }))
    await waitFor(() =>
      expect(screen.getByRole('button', { name: LINK })).toHaveAttribute('aria-pressed', 'true'),
    )
    await user.click(screen.getByRole('button', { name: 'Save routine' }))
    await waitFor(async () =>
      expect((await getStoredRoutine())?.days[0]!.exercises[1]).toMatchObject({ superset: true }),
    )
  })

  it('take turns, with the rest after each round', async () => {
    await seedDevice({ routine: routine(true), workouts: [LAST], settings: { supersets: true } })
    const user = userEvent.setup()
    renderApp('/workout')

    await done(user, ROW.name, '1 of 2')
    // Straight on to the pulldown: no rest in between.
    await waitFor(() => expect(within(card()).getByText(PULLDOWN.name)).toBeVisible())
    expect(screen.queryByRole('timer', { name: 'Rest timer' })).toBeNull()
    await done(user, PULLDOWN.name, '1 of 2')
    // The round is done: rest, then the rows' second set.
    await waitFor(() => expect(screen.getByRole('timer', { name: 'Rest timer' })).toBeVisible())
    await done(user, ROW.name, '2 of 2')
    await waitFor(() => expect(within(card()).getByText(PULLDOWN.name)).toBeVisible())
    expect(screen.queryByRole('timer', { name: 'Rest timer' })).toBeNull()
  })

  it('are linked during a workout too, and offered for the routine', async () => {
    await seedDevice({ routine: routine(false), workouts: [LAST], settings: { supersets: true } })
    const user = userEvent.setup()
    renderApp('/workout')

    await done(user, ROW.name, '1 of 2')
    await user.click(await screen.findByRole('button', { name: LINK }))
    await waitFor(async () => {
      const w = await db.workouts.where('status').equals('in_progress').first()
      expect(w?.exercises[1]).toMatchObject({ exercise_id: PULLDOWN.id, superset: true })
    })
    // Now the pulldown goes next.
    await waitFor(() => expect(within(card()).getByText(PULLDOWN.name)).toBeVisible())

    // The routine day has the same two, one above the other: from now on?
    const question = `Do ${ROW.name} and ${PULLDOWN.name} as a superset from now on?`
    await waitFor(() => expect(screen.getByText(question)).toBeVisible())
    await user.click(screen.getByRole('button', { name: 'Yes' }))
    await waitFor(async () =>
      expect((await getStoredRoutine())?.days[0]!.exercises[1]).toMatchObject({ superset: true }),
    )
  })
})
