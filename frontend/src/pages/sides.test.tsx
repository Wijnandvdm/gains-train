import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { db } from '../data/db'
import { ROW, seedDevice } from '../test/device'
import { libraryExercise } from '../test/library'
import { doSetOnCard, renderApp } from '../test/utils'

const SINGLE = libraryExercise('single-arm-cable-row', 'Single-Arm Cable Row', {
  equipment: 'cable',
  primary_muscles: ['lats'],
})

describe('one side at a time', () => {
  it('is off until you choose an order, then each side is its own set', async () => {
    await seedDevice({ library: [SINGLE, ROW] })
    const user = userEvent.setup()
    const router = renderApp(`/exercises/${SINGLE.id}`)

    // Out of the box: left and right logged as one set, folded away under Advanced settings.
    const sides = await screen.findByRole('radiogroup', { name: 'Sides' })
    expect(sides).not.toBeVisible()
    await user.click(screen.getByText('Advanced settings'))
    expect(within(sides).getByRole('radio', { name: /Left and right as one set/ })).toBeChecked()
    await user.click(within(sides).getByRole('radio', { name: 'All right sets, then all left' }))
    await waitFor(async () => expect((await db.sideOrders.get(SINGLE.id))?.order).toBe('RRLL'))

    // On the card: 3 sets on the right, then 3 on the left.
    await router.navigate('/workout')
    await user.click(await screen.findByRole('button', { name: 'Start empty workout' }))
    await user.click(await screen.findByRole('button', { name: '+ Add exercise' }))
    await user.click(await screen.findByRole('button', { name: /Single-Arm Cable Row/ }))
    const card = await screen.findByRole('region', { name: 'Current set' })
    expect(await within(card).findByLabelText('Set 1 of 3, right')).toBeVisible()
    await doSetOnCard(user, { kg: '20', reps: '10' })
    // The card is a new one for the next set: look it up again.
    expect(await screen.findByLabelText('Set 2 of 3, right')).toBeVisible()

    // The set keeps its side, and its row says so.
    const [active] = await db.workouts.toArray()
    expect(active!.exercises[0]!.sets.map((s) => s.side)).toEqual(['R'])
    const block = screen.getByRole('region', { name: 'Single-Arm Cable Row' })
    expect(within(block).getByText('1R')).toBeVisible()
  })

  it('has no Advanced settings for an exercise that has none of them', async () => {
    await seedDevice()
    renderApp(`/exercises/${ROW.id}`)
    await screen.findByRole('heading', { name: 'Exercise preferences' })
    expect(screen.queryByText('Advanced settings')).toBeNull()
  })
})
