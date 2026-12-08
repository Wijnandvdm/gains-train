import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { db } from '../data/db'
import { DAY2_ROUTINE, LAST_DAY2, ROW, seedDevice, set, workout } from '../test/device'
import { renderApp } from '../test/utils'

// Last time's Day2: a note on the whole exercise, and one on set 2.
const LAST = workout({ id: 'last-day2', name: 'Day2 · Back & Triceps' }, [
  [
    ROW.id,
    [
      set('old-1', 'we-old', 1, 80, 12),
      set('old-2', 'we-old', 2, 80, 10, { notes: 'Left shoulder twinge' }),
    ],
  ],
])
LAST.exercises[0]!.notes = 'Seat one hole lower'

type User = ReturnType<typeof userEvent.setup>
const card = () => screen.getByRole('region', { name: 'Current set' })
const block = () => screen.getByRole('region', { name: 'Seated Cable Rows' })
const sheet = () => screen.getByRole('dialog', { name: /^Note on/ })
/** The switch in the sheet: what the note is about. */
const about = (name: string) =>
  within(within(sheet()).getByRole('group', { name: 'What the note is about' })).getByRole(
    'button',
    { name: new RegExp(`^${name}`) },
  )

async function write(user: User, text: string) {
  await user.type(within(sheet()).getByLabelText('Note'), text)
  await user.click(within(sheet()).getByRole('button', { name: 'Save' }))
}

/** The notes of the workout in progress: on the day, the first exercise, and its sets. */
async function notesNow() {
  const w = await db.workouts.where('status').equals('in_progress').first()
  const we = w?.exercises[0]
  return { day: w?.notes, exercise: we?.notes, sets: we?.sets.map((s) => s.notes) }
}

describe('notes', () => {
  it('on the card: on the exercise, on this set or on the day, also before the first Done', async () => {
    await seedDevice({ routine: DAY2_ROUTINE, workouts: [LAST] })
    const user = userEvent.setup()
    renderApp('/workout')
    await screen.findByDisplayValue('80')

    // Last time's notes come back, so you remember before you lift.
    const last = within(card()).getByRole('list', { name: 'Notes from last time' })
    expect(last).toHaveTextContent('Last time: Seat one hole lower')
    expect(last).toHaveTextContent('Last time, set 2: Left shoulder twinge')

    // The 💬 opens on the whole exercise, with your earlier notes to tap.
    await user.click(
      within(card()).getByRole('button', { name: 'Add a note on Seated Cable Rows' }),
    )
    expect(sheet()).toHaveAccessibleName('Note on Seated Cable Rows')
    expect(about('Whole exercise')).toHaveAttribute('aria-pressed', 'true')
    expect(
      await within(sheet()).findByRole('button', { name: 'Left shoulder twinge' }),
    ).toBeVisible()
    await write(user, 'Cable frayed')
    expect(within(card()).getByText('Cable frayed')).toBeVisible()

    // Only this set.
    await user.click(within(card()).getByRole('button', { name: 'Notes on Seated Cable Rows' }))
    await user.click(about('Only set 1'))
    expect(sheet()).toHaveAccessibleName('Note on set 1 · Seated Cable Rows')
    await write(user, 'Stopped early, grip')
    expect(within(card()).getByText('Stopped early, grip')).toBeVisible()

    // The whole day: shown under the workout's name.
    await user.click(within(card()).getByRole('button', { name: 'Notes on Seated Cable Rows' }))
    await user.click(about('Whole day'))
    expect(sheet()).toHaveAccessibleName('Note on the day')
    await write(user, 'Slept badly')
    expect(screen.getByText('Slept badly')).toBeVisible()

    // Done starts the workout, with all three.
    await user.click(within(card()).getByRole('button', { name: '✓ Done' }))
    await waitFor(async () =>
      expect(await notesNow()).toEqual({
        day: 'Slept badly',
        exercise: 'Cable frayed',
        sets: ['Stopped early, grip'],
      }),
    )
    // The next set: the exercise's note stays, the set's note is its own.
    await waitFor(() => {
      expect(within(card()).getByLabelText('Set 2 of 3')).toBeVisible()
      expect(within(card()).getByLabelText('reps')).toHaveValue('10') // last time's set 2 is in
    })
    expect(within(card()).getByText('Cable frayed')).toBeVisible()
    expect(within(card()).queryByText('Stopped early, grip')).toBeNull()

    // During the workout a note on the exercise is saved straight away.
    await user.click(within(card()).getByRole('button', { name: 'Notes on Seated Cable Rows' }))
    await user.click(within(sheet()).getByRole('button', { name: 'Remove' }))
    await waitFor(async () => expect((await notesNow()).exercise).toBeNull())
  })

  it('in the set list: one 💬 per exercise, for the exercise or one of its sets', async () => {
    await seedDevice({ routine: DAY2_ROUTINE, workouts: [LAST] })
    const user = userEvent.setup()
    renderApp('/workout')
    await screen.findByDisplayValue('80')
    await user.click(within(card()).getByRole('button', { name: '✓ Done' }))
    await waitFor(() =>
      expect(
        within(block()).getByRole('button', { name: 'Add a note on Seated Cable Rows' }),
      ).toBeVisible(),
    )

    // A set: pick it on the switch, then one tap on an earlier note.
    await user.click(
      within(block()).getByRole('button', { name: 'Add a note on Seated Cable Rows' }),
    )
    await user.click(about('Set 1'))
    await user.click(await within(sheet()).findByRole('button', { name: 'Left shoulder twinge' }))
    await waitFor(async () => expect((await notesNow()).sets).toEqual(['Left shoulder twinge']))

    // It shows under the set: tap it to change it (here: remove it).
    await user.click(
      await within(block()).findByRole('button', { name: 'Note on set 1: Left shoulder twinge' }),
    )
    expect(sheet()).toHaveAccessibleName('Note on set 1 · Seated Cable Rows')
    await user.click(within(sheet()).getByRole('button', { name: 'Remove' }))
    await waitFor(async () => expect((await notesNow()).sets).toEqual([null]))

    // The whole exercise, and the whole day.
    await user.click(
      await within(block()).findByRole('button', { name: 'Add a note on Seated Cable Rows' }),
    )
    await write(user, 'Cable frayed')
    await user.click(
      await within(block()).findByRole('button', {
        name: 'Note on Seated Cable Rows: Cable frayed',
      }),
    )
    await user.click(about('Whole day'))
    await write(user, 'Slept badly')
    await waitFor(async () =>
      expect(await notesNow()).toEqual({
        day: 'Slept badly',
        exercise: 'Cable frayed',
        sets: [null],
      }),
    )
  })

  it('on a past workout, with Edit: the day, an exercise and a set', async () => {
    await seedDevice({ workouts: [LAST_DAY2] })
    const user = userEvent.setup()
    renderApp(`/history/${LAST_DAY2.id}`)
    await user.click(await screen.findByRole('button', { name: 'Edit' }))

    await user.click(screen.getByRole('button', { name: '+ Add a note on the day' }))
    await write(user, 'Slept badly')

    await user.click(screen.getByRole('button', { name: 'Add a note on Seated Cable Rows' }))
    await write(user, 'Cable frayed')

    await user.click(screen.getByRole('button', { name: 'Notes on Seated Cable Rows' }))
    await user.click(about('Set 2'))
    await write(user, 'Left knee a bit sore')

    // Nothing is written until Save changes.
    expect((await db.workouts.get(LAST_DAY2.id))!.notes).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    // Back from Edit (saved): stored, and shown on the workout.
    await screen.findByRole('button', { name: 'Edit' })
    await waitFor(async () => {
      const w = (await db.workouts.get(LAST_DAY2.id))!
      expect(w.notes).toBe('Slept badly')
      expect(w.exercises[0]!.notes).toBe('Cable frayed')
      expect(w.exercises[0]!.sets.map((s) => s.notes)).toEqual([null, 'Left knee a bit sore'])
    })
    for (const note of ['Slept badly', 'Cable frayed', 'Left knee a bit sore']) {
      expect(screen.getByText(note)).toBeVisible()
    }
  })
})
