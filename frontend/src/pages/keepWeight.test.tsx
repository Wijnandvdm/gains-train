import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { getSettings, updateSettings } from '../data/db'
import { DAY2_ROUTINE, LAST_DAY2, seedDevice } from '../test/device'
import { renderApp } from '../test/utils'

// Last time: Seated Cable Rows 80 × 12, 80 × 10; the routine has 3 sets.
const card = () => screen.getByRole('region', { name: 'Current set' })
const question = () => within(card()).queryByRole('group', { name: 'Keep the weight' })

/** Waits for the card of this set, with this weight filled in. */
async function expectSet(set: number, kg: string) {
  await waitFor(() => {
    expect(within(card()).getByLabelText(`Set ${set} of 3`)).toBeVisible()
    expect(within(card()).getByLabelText('kg')).toHaveValue(kg)
  })
}

async function start() {
  await seedDevice({ routine: DAY2_ROUTINE, workouts: [LAST_DAY2] })
  const user = userEvent.setup()
  renderApp('/workout')
  await expectSet(1, '80')
  return user
}

/** Set 1 at 85 instead of 80, then Done. */
async function goUp(user: ReturnType<typeof userEvent.setup>) {
  const kg = within(card()).getByLabelText('kg')
  await user.clear(kg)
  await user.type(kg, '85')
  await user.click(within(card()).getByRole('button', { name: '✓ Done' }))
}

describe('changing the weight during an exercise', () => {
  it('asks whether to keep it for the rest of the sets', async () => {
    const user = await start()
    expect(question()).toBeNull() // nothing changed yet
    await goUp(user)

    // Set 2 starts as planned (80), with the question.
    await expectSet(2, '80')
    expect(question()).toHaveTextContent('Keep 85 kg for the rest of the sets?')
    await user.click(within(question()!).getByRole('button', { name: 'Keep 85 kg' }))
    await expectSet(2, '85')
    expect(question()).toBeNull()

    // …and set 3 too.
    await user.click(within(card()).getByRole('button', { name: '✓ Done' }))
    await expectSet(3, '85')
    expect(question()).toBeNull()
  })

  it('leaves the sets as planned when you say no', async () => {
    const user = await start()
    await goUp(user)
    await expectSet(2, '80')
    await user.click(within(question()!).getByRole('button', { name: 'No' }))
    expect(question()).toBeNull()
    await user.click(within(card()).getByRole('button', { name: '✓ Done' }))
    await expectSet(3, '80')
  })

  it('remembers "always": keeps it from then on without asking', async () => {
    const user = await start()
    await goUp(user)
    await expectSet(2, '80')
    await user.click(within(question()!).getByRole('button', { name: "Always keep it, don't ask" }))
    await expectSet(2, '85')
    await waitFor(async () => expect((await getSettings()).weight_change).toBe('keep'))

    // Next change: kept straight away.
    const kg = within(card()).getByLabelText('kg')
    await user.clear(kg)
    await user.type(kg, '90')
    await user.click(within(card()).getByRole('button', { name: '✓ Done' }))
    await expectSet(3, '90')
    expect(question()).toBeNull()
  })

  it('remembers "never ask again"', async () => {
    const user = await start()
    await goUp(user)
    await expectSet(2, '80')
    await user.click(within(question()!).getByRole('button', { name: 'Never ask again' }))
    expect(question()).toBeNull()
    await waitFor(async () => expect((await getSettings()).weight_change).toBe('never'))
  })

  it('never asks with "Don\'t keep it" in Settings', async () => {
    await seedDevice({ routine: DAY2_ROUTINE, workouts: [LAST_DAY2] })
    await updateSettings({ weight_change: 'never' })
    const user = userEvent.setup()
    renderApp('/workout')
    await expectSet(1, '80')
    await goUp(user)
    await expectSet(2, '80') // as planned
    expect(question()).toBeNull()
  })

  it('can be changed in Settings', async () => {
    await seedDevice()
    const user = userEvent.setup()
    renderApp('/settings')
    const select = await screen.findByLabelText('When you change the weight during an exercise')
    expect(select).toHaveValue('ask')
    await user.selectOptions(select, 'keep')
    await waitFor(async () => expect((await getSettings()).weight_change).toBe('keep'))
  })
})
