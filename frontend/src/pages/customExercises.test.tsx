import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { db } from '../data/db'
import type { ExerciseSummary } from '../data/types'
import { LAST_DAY2, seedDevice, set, workout } from '../test/device'
import { renderApp } from '../test/utils'

const SLED: ExerciseSummary = {
  id: 'custom-sled',
  name: 'Sled push',
  equipment: null,
  category: null,
  level: null,
  mechanic: null,
  force: null,
  is_custom: true,
  primary_muscles: [],
  secondary_muscles: [],
  image_urls: [],
}

describe('your own exercises', () => {
  it('makes one from the exercise picker and adds it to the workout', async () => {
    await seedDevice()
    const user = userEvent.setup()
    renderApp('/workout')

    await user.click(await screen.findByRole('button', { name: 'Start empty workout' }))
    await user.click(await screen.findByRole('button', { name: '+ Add exercise' }))
    const picker = screen.getByRole('dialog', { name: 'Add exercise' })
    await user.type(within(picker).getByRole('searchbox'), 'Hip thrust machine')
    await user.click(
      await within(picker).findByRole('button', { name: '+ Create “Hip thrust machine”' }),
    )

    const form = within(picker).getByRole('form', { name: 'New exercise' })
    expect(within(form).getByLabelText('Name')).toHaveValue('Hip thrust machine')
    // The muscles come from the library, a moment later: wait for them before choosing.
    await within(form).findByRole('option', { name: 'lats' })
    await user.selectOptions(within(form).getByLabelText('Main muscle (optional)'), 'lats')
    await user.click(within(form).getByRole('button', { name: 'Create and add' }))

    expect(await screen.findByRole('region', { name: 'Hip thrust machine' })).toBeVisible()
    expect(await db.customExercises.toArray()).toMatchObject([
      { name: 'Hip thrust machine', primary_muscles: ['lats'] },
    ])
  })

  it('makes one on the Exercises tab, renames it, and deletes it', async () => {
    await seedDevice()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const user = userEvent.setup()
    renderApp('/exercises')

    await user.click(await screen.findByRole('button', { name: 'New exercise' }))
    await user.type(screen.getByLabelText('Name'), 'Sled push')
    await user.click(screen.getByRole('button', { name: 'Create' }))
    expect(await screen.findByRole('heading', { name: 'Sled push' })).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'Edit' }))
    expect(screen.queryByLabelText(/How to/)).toBeNull() // no steps to write any more
    const name = screen.getByLabelText('Name')
    await user.clear(name)
    await user.type(name, 'Sled drive')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByRole('heading', { name: 'Sled drive' })).toBeVisible()

    // Delete shows once the app has checked you haven't used it anywhere.
    await user.click(await screen.findByRole('button', { name: 'Delete' }))
    expect(await screen.findByRole('heading', { name: 'Exercises' })).toBeVisible()
    expect(await db.customExercises.count()).toBe(0)
  })

  it('keeps one you have logged', async () => {
    await seedDevice({
      customExercises: [SLED],
      workouts: [workout({ id: 'w' }, [[SLED.id, [set('s', 'we', 1, 50, 10)]]])],
    })
    renderApp(`/exercises/${SLED.id}`)

    expect(
      await screen.findByText(/You’ve logged this exercise, so it can’t be deleted/),
    ).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull()
  })
})

describe('searching exercises', () => {
  it('lists the ones you have done before first, then the others', async () => {
    await seedDevice({ workouts: [LAST_DAY2] }) // you did Seated Cable Rows
    const user = userEvent.setup()
    renderApp('/exercises')

    const done = (await screen.findByRole('heading', { name: 'Done before' })).closest('li')!
    expect(within(done).getByRole('link')).toHaveTextContent('Seated Cable Rows')
    const others = screen.getByRole('heading', { name: 'Other exercises' }).closest('li')!
    expect(within(others).getByRole('link')).toHaveTextContent('Wide-Grip Lat Pulldown')
    expect(done.compareDocumentPosition(others)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)

    // A search that finds none of yours: no headings.
    await user.type(screen.getByRole('searchbox'), 'pulldown')
    await screen.findByText('1 exercise')
    expect(screen.queryByRole('heading', { name: /Done before|Other exercises/ })).toBeNull()
  })
})
