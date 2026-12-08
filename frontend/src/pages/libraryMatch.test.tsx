import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { db } from '../data/db'
import { LAST_DAY2, PULLDOWN, ROW, seedDevice, set, workout } from '../test/device'
import { libraryExercise } from '../test/library'
import { renderApp } from '../test/utils'

const MINE = libraryExercise('custom-ht', 'Hip thrust machine', { is_custom: true, image_urls: [] })
const NEW = libraryExercise('Machine_Hip_Thrust', 'Machine Hip Thrust')

/** After an update added Machine Hip Thrust, with your own Hip thrust machine logged twice. */
async function seed() {
  await seedDevice({
    library: [ROW, PULLDOWN, NEW],
    customExercises: [MINE],
    workouts: ['a', 'b'].map((id) =>
      workout({ id }, [[MINE.id, [set(`${id}-s`, `${id}-we`, 1, 60, 10)]]]),
    ),
  })
  await db.kv.put({
    key: 'librarySuggestions',
    value: [{ custom_id: MINE.id, library_id: NEW.id }],
  })
}

describe('a new library exercise that looks like one of yours', () => {
  it('asks on the Workout screen, and "yes" moves your history over', async () => {
    await seed()
    const user = userEvent.setup()
    renderApp('/workout')

    const card = await screen.findByRole('region', { name: 'New in the library' })
    expect(card).toHaveTextContent('Machine Hip Thrust: is that your “Hip thrust machine”?')
    expect(card).toHaveTextContent('Your 2 workouts and records with it move over')
    await user.click(within(card).getByRole('button', { name: 'Yes, use it' }))

    await waitFor(() =>
      expect(screen.queryByRole('region', { name: 'New in the library' })).toBeNull(),
    )
    expect((await db.workouts.get('a'))!.exercise_ids).toEqual([NEW.id])
    expect(await db.customExercises.count()).toBe(0)
  })

  it('"no" keeps yours, and the card goes', async () => {
    await seed()
    const user = userEvent.setup()
    renderApp('/workout')

    const card = await screen.findByRole('region', { name: 'New in the library' })
    await user.click(within(card).getByRole('button', { name: 'No, keep mine' }))
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: 'New in the library' })).toBeNull(),
    )
    expect((await db.workouts.get('a'))!.exercise_ids).toEqual([MINE.id])
  })
})

describe('moving an exercise to another one yourself', () => {
  it('moves your own exercise to a library one, after you pick and confirm', async () => {
    await seed()
    await db.kv.delete('librarySuggestions') // nothing asked: you go and do it yourself
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    const user = userEvent.setup()
    renderApp(`/exercises/${MINE.id}`)

    await user.click(await screen.findByRole('button', { name: 'Move to another exercise' }))
    const picker = await screen.findByRole('dialog', { name: 'Move to another exercise' })
    await user.type(within(picker).getByRole('searchbox'), 'hip')
    // Not the exercise itself, and no "+ Create" row.
    await user.click(await within(picker).findByRole('button', { name: /Machine Hip Thrust/ }))
    expect(within(picker).queryByRole('button', { name: /Hip thrust machine|Create/ })).toBeNull()

    expect(confirm).toHaveBeenCalledWith(
      'Move your 2 workouts and records from “Hip thrust machine” to “Machine Hip Thrust”? “Hip thrust machine” goes away.',
    )
    // You land on the library exercise, with your workouts.
    expect(await screen.findByRole('heading', { name: 'Machine Hip Thrust' })).toBeVisible()
    expect((await db.workouts.get('a'))!.exercise_ids).toEqual([NEW.id])
    expect(await db.customExercises.count()).toBe(0)
    confirm.mockRestore()
  })

  it('moves a library exercise you logged by mistake to another one; the library keeps it', async () => {
    await seedDevice({ workouts: [LAST_DAY2] }) // Seated Cable Rows, logged once
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    const user = userEvent.setup()
    renderApp(`/exercises/${ROW.id}`)

    await user.click(await screen.findByRole('button', { name: 'Move to another exercise' }))
    const picker = await screen.findByRole('dialog', { name: 'Move to another exercise' })
    await user.click(await within(picker).findByRole('button', { name: /Wide-Grip Lat Pulldown/ }))
    expect(confirm).toHaveBeenCalledWith(
      'Move your 1 workout and records from “Seated Cable Rows” to “Wide-Grip Lat Pulldown”?',
    )

    expect(await screen.findByRole('heading', { name: 'Wide-Grip Lat Pulldown' })).toBeVisible()
    expect((await db.workouts.get(LAST_DAY2.id))!.exercise_ids).toEqual([PULLDOWN.id])
    // It's the pulldown's history now, so that's where the button is.
    expect(await screen.findByRole('button', { name: 'Move to another exercise' })).toBeVisible()
    confirm.mockRestore()
  })

  it('has nothing to move for an exercise you never did', async () => {
    await seedDevice({ workouts: [LAST_DAY2] })
    renderApp(`/exercises/${PULLDOWN.id}`)
    expect(await screen.findByRole('heading', { name: 'Wide-Grip Lat Pulldown' })).toBeVisible()
    await screen.findByText('Muscles worked')
    expect(screen.queryByRole('button', { name: 'Move to another exercise' })).toBeNull()
  })
})
