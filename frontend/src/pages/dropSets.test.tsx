import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { db, getSettings, updateSettings } from '../data/db'
import { DAY2_ROUTINE, LAST_DAY2, PULLDOWN, ROW, seedDevice } from '../test/device'
import { renderApp } from '../test/utils'

const card = () => screen.getByRole('region', { name: 'Current set' })

/** Today's Seated Cable Rows sets as stored: "kg×reps" (↓ for a drop set). */
async function rowSets(): Promise<string[]> {
  const w = await db.workouts.where('status').equals('in_progress').first()
  const we = w!.exercises.find((e) => e.exercise_id === ROW.id)!
  return we.sets.map((s) => `${s.weight_kg}×${s.reps}${s.is_drop ? '↓' : ''}`)
}

/** Start today's routine day (rows 3 sets, then the pulldown) with set 1 done: 80×12. */
async function startDay() {
  const user = userEvent.setup()
  const router = renderApp('/workout')
  await screen.findByDisplayValue('80') // the card has settled on last time's numbers
  await user.click(within(card()).getByRole('button', { name: '✓ Done' }))
  await screen.findByLabelText('Set 2 of 3')
  // Settled: set 2 shows last time's numbers (80×10), so the card won't be replaced anymore.
  await waitFor(() =>
    expect(within(card()).getByRole('textbox', { name: 'reps' })).toHaveValue('10'),
  )
  return { user, router }
}

describe('drop sets', () => {
  it('are off until you switch them on in Settings, then only for the exercises you pick', async () => {
    await seedDevice({ routine: DAY2_ROUTINE, workouts: [LAST_DAY2] })
    const { user, router } = await startDay()
    expect(screen.queryByRole('button', { name: /Drop set/ })).toBeNull()

    // Switching them on asks for which exercises: the ones you pick, to start with.
    await router.navigate('/settings')
    await user.click(await screen.findByRole('switch', { name: 'Offer drop sets' }))
    expect(await screen.findByRole('radio', { name: /Only on exercises I pick/ })).toBeChecked()
    await waitFor(async () => expect((await getSettings()).drop_sets).toBe('picked'))
    await router.navigate('/workout')
    await screen.findByLabelText('Set 2 of 3')
    expect(screen.queryByRole('button', { name: /Drop set/ })).toBeNull()

    // Picked on the exercise's page, folded away under Advanced settings.
    await router.navigate(`/exercises/${ROW.id}`)
    await user.click(await screen.findByText('Advanced settings'))
    const box = screen.getByRole('checkbox', { name: /Offer a drop set after each set/ })
    expect(box).not.toBeChecked()
    await user.click(box)
    await waitFor(async () => expect((await db.dropSetChoices.get(ROW.id))?.on).toBe(true))

    await router.navigate('/workout')
    expect(await screen.findByRole('button', { name: '↓ Drop set' })).toBeVisible()
  })

  it('can be on for every exercise, and switched off for one', async () => {
    await seedDevice({ routine: DAY2_ROUTINE, workouts: [LAST_DAY2] })
    const user = userEvent.setup()
    const router = renderApp('/settings')
    await user.click(await screen.findByRole('switch', { name: 'Offer drop sets' }))
    await user.click(await screen.findByRole('radio', { name: /On every exercise/ }))
    await waitFor(async () => expect((await getSettings()).drop_sets).toBe('all'))

    await router.navigate(`/exercises/${ROW.id}`)
    await user.click(await screen.findByText('Advanced settings'))
    const box = screen.getByRole('checkbox', { name: /Offer a drop set after each set/ })
    expect(box).toBeChecked()
    await user.click(box)
    await waitFor(async () => expect((await db.dropSetChoices.get(ROW.id))?.on).toBe(false))

    await router.navigate('/workout')
    await screen.findByDisplayValue('80')
    await user.click(within(card()).getByRole('button', { name: '✓ Done' }))
    await screen.findByLabelText('Set 2 of 3')
    expect(screen.queryByRole('button', { name: /Drop set/ })).toBeNull()
  })

  it('has nothing to choose on an exercise while they are off in Settings', async () => {
    await seedDevice()
    renderApp(`/exercises/${ROW.id}`)
    await screen.findByRole('heading', { name: 'Exercise preferences' })
    expect(screen.queryByText('Advanced settings')).toBeNull()
  })

  it('logs a lighter set right after the set, without counting it as a planned set', async () => {
    await seedDevice({ routine: DAY2_ROUTINE, workouts: [LAST_DAY2] })
    await updateSettings({ drop_sets: 'all' })
    const { user } = await startDay()

    await user.click(await screen.findByRole('button', { name: '↓ Drop set' }))
    // The drop of set 1: a fifth lighter (80 → 62.5 on a 2.5 kg step), the same reps.
    expect(await screen.findByLabelText('Drop set 1↓')).toBeVisible()
    expect(within(card()).getByRole('textbox', { name: 'kg' })).toHaveValue('62.5')
    expect(within(card()).getByRole('textbox', { name: 'reps' })).toHaveValue('12')
    await user.clear(within(card()).getByRole('textbox', { name: 'reps' }))
    await user.type(within(card()).getByRole('textbox', { name: 'reps' }), '8')
    await user.click(within(card()).getByRole('button', { name: '✓ Done' }))

    // Back to the plan: still set 2 of 3. The drop is stored right after set 1.
    expect(await screen.findByLabelText('Set 2 of 3')).toBeVisible()
    await waitFor(async () => expect(await rowSets()).toEqual(['80×12', '62.5×8↓']))
    const block = screen.getByRole('region', { name: ROW.name })
    expect(await within(block).findByText('1↓')).toBeVisible()
    // Another drop can follow (a double drop).
    expect(await screen.findByRole('button', { name: '↓ Drop set' })).toBeVisible()
  })

  it('can be called off', async () => {
    await seedDevice({ routine: DAY2_ROUTINE, workouts: [LAST_DAY2] })
    await updateSettings({ drop_sets: 'all' })
    const { user } = await startDay()

    await user.click(await screen.findByRole('button', { name: '↓ Drop set' }))
    await user.click(await screen.findByRole('button', { name: 'No drop set after all' }))
    expect(await screen.findByLabelText('Set 2 of 3')).toBeVisible()
    expect(await rowSets()).toEqual(['80×12'])
  })

  it('also follows the last set, when the card has moved on to the next exercise', async () => {
    await seedDevice({
      routine: {
        days: [
          {
            ...DAY2_ROUTINE.days[0]!,
            exercises: [
              { exercise_id: ROW.id, sets: 1 },
              { exercise_id: PULLDOWN.id, sets: 1 },
            ],
          },
        ],
      },
      workouts: [LAST_DAY2],
    })
    await updateSettings({ drop_sets: 'all' })
    const user = userEvent.setup()
    renderApp('/workout')
    await screen.findByDisplayValue('80')
    await user.click(within(card()).getByRole('button', { name: '✓ Done' }))

    // The card shows the pulldown now; the drop is for the rows.
    await waitFor(() => expect(within(card()).getByText(PULLDOWN.name)).toBeVisible())
    await user.click(await screen.findByRole('button', { name: `↓ Drop set on ${ROW.name}` }))
    expect(await screen.findByLabelText('Drop set 1↓')).toBeVisible()
    expect(within(card()).getByText(ROW.name)).toBeVisible()
  })
})
