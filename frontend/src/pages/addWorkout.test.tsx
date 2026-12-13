import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { db } from '../data/db'
import { DAY2_ROUTINE, LAST_DAY2, PULLDOWN, ROW, seedDevice, set, workout } from '../test/device'
import { renderApp } from '../test/utils'

// LAST_DAY2 is on 15 Sept (rows 80×12, 80×10); this one, after the day we add, must not count.
const LATER = workout({ id: 'later', performed_on: '2026-09-25' }, [
  [ROW.id, [set('l1', 'we-l', 1, 90, 5)]],
])
const DAY = '2026-09-20'

const inputs = (region: HTMLElement) =>
  within(region)
    .getAllByRole('textbox')
    .map((input) => (input as HTMLInputElement).value)

describe('adding a workout from memory', () => {
  it('fills in a routine day with the time before, and saves it on that day', async () => {
    await seedDevice({ routine: DAY2_ROUTINE, workouts: [LAST_DAY2, LATER] })
    const user = userEvent.setup()
    const router = renderApp(`/history?month=2026-09&day=${DAY}`)

    await user.click(await screen.findByRole('link', { name: '+ Add a workout from memory' }))
    await user.click(await screen.findByRole('button', { name: 'Day2 · Back & Triceps' }))

    // Rows: the sets of 15 Sept (not those of the 25th). Pulldown, never done: one empty set.
    const rows = await screen.findByRole('region', { name: 'Seated Cable Rows' })
    expect(inputs(rows)).toEqual(['80', '12', '80', '10'])
    const pulldown = screen.getByRole('region', { name: 'Wide-Grip Lat Pulldown' })
    expect(inputs(pulldown)).toEqual(['', ''])
    expect(screen.getByRole('button', { name: 'Save workout' })).toBeDisabled()

    // Didn't do the pulldown that day.
    await user.click(within(pulldown).getByRole('button', { name: 'Remove set 1' }))
    await user.click(screen.getByRole('button', { name: 'Save workout' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/history'))
    const added = (await db.workouts.toArray()).find((w) => w.performed_on === DAY)!
    expect(added).toMatchObject({
      name: 'Day2 · Back & Triceps',
      routine_day_id: 'day2',
      status: 'completed',
      started_at: null,
      exercise_ids: [ROW.id],
    })
    // Every set counts as done, on that day.
    expect(added.exercises[0]!.sets.map((s) => s.completed_at?.slice(0, 10))).toEqual([DAY, DAY])
    expect(await screen.findByText('Day2 · Back & Triceps')).toBeVisible()
  })

  it('starts empty: you add the exercises, and nothing is saved when you go back', async () => {
    await seedDevice({ routine: DAY2_ROUTINE })
    const user = userEvent.setup()
    renderApp(`/history/new/${DAY}`)

    await user.click(await screen.findByRole('button', { name: /^Empty/ }))
    expect(await screen.findByText('Add the exercises you did.')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Save workout' })).toBeDisabled()

    await user.click(screen.getByRole('button', { name: '+ Add exercise' }))
    const picker = await screen.findByRole('dialog', { name: 'Add exercise' })
    await user.click(await within(picker).findByRole('button', { name: /Seated Cable Rows/ }))
    const rows = await screen.findByRole('region', { name: 'Seated Cable Rows' })
    await user.type(within(rows).getByRole('textbox', { name: 'Set 1 weight (kg)' }), '70')
    await user.type(within(rows).getByRole('textbox', { name: 'Set 1 reps' }), '9')
    expect(screen.getByRole('button', { name: 'Save workout' })).toBeEnabled()

    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await screen.findByRole('heading', { name: 'History' })
    expect(await db.workouts.count()).toBe(0)
  })

  it('is not there for days still to come', async () => {
    await seedDevice()
    renderApp('/history?month=2099-01&day=2099-01-05')
    await screen.findByText('Not there yet.')
    expect(screen.queryByRole('link', { name: '+ Add a workout from memory' })).toBeNull()
  })
})

describe('editing a workout', () => {
  it('can add an exercise you forgot', async () => {
    await seedDevice({ library: [ROW, PULLDOWN], workouts: [LAST_DAY2] })
    const user = userEvent.setup()
    renderApp(`/history/${LAST_DAY2.id}`)

    await user.click(await screen.findByRole('button', { name: 'Edit' }))
    await user.click(screen.getByRole('button', { name: '+ Add exercise' }))
    const picker = await screen.findByRole('dialog', { name: 'Add exercise' })
    await user.click(await within(picker).findByRole('button', { name: /Wide-Grip Lat Pulldown/ }))
    const pulldown = await screen.findByRole('region', { name: 'Wide-Grip Lat Pulldown' })
    await user.type(within(pulldown).getByRole('textbox', { name: 'Set 1 weight (kg)' }), '60')
    await user.type(within(pulldown).getByRole('textbox', { name: 'Set 1 reps' }), '10')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    await screen.findByRole('button', { name: 'Edit' })
    const saved = await db.workouts.get(LAST_DAY2.id)
    expect(saved!.exercise_ids).toEqual([ROW.id, PULLDOWN.id])
    expect(saved!.exercises[1]!.sets.map((s) => `${s.weight_kg}×${s.reps}`)).toEqual(['60×10'])
  })
})
