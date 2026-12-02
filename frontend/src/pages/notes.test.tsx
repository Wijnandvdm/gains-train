import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { db } from '../data/db'
import { DAY2_ROUTINE, LAST_DAY2, ROW, seedDevice, set, workout } from '../test/device'
import { renderApp } from '../test/utils'

// Last time's Day2, with a note on set 2.
const LAST_WITH_NOTE = workout({ id: 'last-day2', name: 'Day2 · Back & Triceps' }, [
  [
    ROW.id,
    [
      set('old-1', 'we-old', 1, 80, 12),
      set('old-2', 'we-old', 2, 80, 10, { notes: 'Left shoulder twinge' }),
    ],
  ],
])

const card = () => screen.getByRole('region', { name: 'Current set' })
const dialog = () => screen.getByRole('dialog', { name: /^Note on set/ })
/** The notes on the sets of the workout in progress, in order. */
async function notesNow() {
  const w = await db.workouts.where('status').equals('in_progress').first()
  return w?.exercises.flatMap((we) => we.sets.map((s) => s.notes)) ?? []
}

describe('notes on sets', () => {
  it('on the card: any time before Done, with last time’s note and earlier notes', async () => {
    await seedDevice({ routine: DAY2_ROUTINE, workouts: [LAST_WITH_NOTE] })
    const user = userEvent.setup()
    renderApp('/workout')
    await screen.findByDisplayValue('80')

    // Last time's note comes back, so you remember before you lift.
    expect(within(card()).getByRole('list', { name: 'Notes from last time' })).toHaveTextContent(
      'Last time, set 2: Left shoulder twinge',
    )

    // Before tapping Done: write a note on this set.
    await user.click(within(card()).getByRole('button', { name: 'Add a note on set 1' }))
    expect(dialog()).toHaveAccessibleName('Note on set 1 · Seated Cable Rows')
    expect(
      await within(dialog()).findByRole('button', { name: 'Left shoulder twinge' }), // an earlier note
    ).toBeVisible()
    await user.type(within(dialog()).getByLabelText('Note'), 'Stopped early, grip')
    await user.click(within(dialog()).getByRole('button', { name: 'Save' }))
    expect(within(card()).getByText('Stopped early, grip')).toBeVisible()

    await user.click(within(card()).getByRole('button', { name: '✓ Done' }))
    await waitFor(async () => expect(await notesNow()).toEqual(['Stopped early, grip']))
    // The next set starts without a note.
    await waitFor(() =>
      expect(within(card()).getByRole('button', { name: 'Add a note on set 2' })).toBeVisible(),
    )
  })

  it('in the set list: one tap on an earlier note, and remove it again', async () => {
    await seedDevice({ routine: DAY2_ROUTINE, workouts: [LAST_WITH_NOTE] })
    const user = userEvent.setup()
    renderApp('/workout')
    await screen.findByDisplayValue('80')
    await user.click(within(card()).getByRole('button', { name: '✓ Done' }))

    const block = () => screen.getByRole('region', { name: 'Seated Cable Rows' })
    await waitFor(() =>
      expect(within(block()).getByRole('button', { name: 'Add a note on set 1' })).toBeVisible(),
    )
    await user.click(within(block()).getByRole('button', { name: 'Add a note on set 1' }))
    // The earlier notes load a moment after the sheet opens.
    await user.click(await within(dialog()).findByRole('button', { name: 'Left shoulder twinge' }))
    await waitFor(async () => expect(await notesNow()).toEqual(['Left shoulder twinge']))
    // Under the set, and the 💬 is filled in.
    await waitFor(() => expect(within(block()).getByText('Left shoulder twinge')).toBeVisible())

    await user.click(
      within(block()).getByRole('button', { name: 'Note on set 1: Left shoulder twinge' }),
    )
    await user.click(within(dialog()).getByRole('button', { name: 'Remove' }))
    await waitFor(async () => expect(await notesNow()).toEqual([null]))
  })

  it('on a past workout, with Edit', async () => {
    await seedDevice({ workouts: [LAST_DAY2] })
    const user = userEvent.setup()
    renderApp(`/history/${LAST_DAY2.id}`)

    await user.click(await screen.findByRole('button', { name: 'Edit' }))
    await user.click(screen.getByRole('button', { name: 'Add a note on set 2' }))
    await user.type(within(dialog()).getByLabelText('Note'), 'Left knee a bit sore')
    await user.click(within(dialog()).getByRole('button', { name: 'Save' }))
    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    // Back from Edit (saved): stored, and shown on the workout.
    await screen.findByRole('button', { name: 'Edit' })
    await waitFor(async () =>
      expect((await db.workouts.get(LAST_DAY2.id))!.exercises[0]!.sets.map((s) => s.notes)).toEqual(
        [null, 'Left knee a bit sore'],
      ),
    )
    expect(screen.getByText('Left knee a bit sore')).toBeVisible()
  })
})
