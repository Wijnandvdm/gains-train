import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { db } from '../data/db'
import { seedDevice, set, workout } from '../test/device'
import { libraryExercise } from '../test/library'
import { renderApp } from '../test/utils'

const PRESS = libraryExercise('Dumbbell_Bench_Press', 'Dumbbell Bench Press', {
  equipment: 'dumbbell',
  primary_muscles: ['chest'],
})
/** One finished workout: 2 × 20 kg dumbbells, 10 reps. */
const PRESSED = workout({ id: 'w', performed_on: '2026-09-15' }, [
  [PRESS.id, [set('s', 'we', 1, 20, 10)]],
])

describe('one or two dumbbells', () => {
  it('lets you choose per exercise, and the volume follows', async () => {
    await seedDevice({ library: [PRESS], workouts: [PRESSED] })
    const user = userEvent.setup()
    const router = renderApp(`/exercises/${PRESS.id}`)

    // Folded away under Advanced settings, until you open it.
    const choice = await screen.findByRole('radiogroup', { name: 'Dumbbells' })
    expect(choice).not.toBeVisible()
    await user.click(screen.getByText('Advanced settings'))
    expect(choice).toBeVisible()
    expect(within(choice).getByRole('radio', { name: /Two, weight of each/ })).toBeChecked()
    await user.click(within(choice).getByRole('radio', { name: /Two, total weight/ }))
    // You have a set logged: it asks about that one. Leave it: it was the total all along.
    const question = await screen.findByRole('group', { name: 'Convert logged sets' })
    await user.click(within(question).getByRole('button', { name: 'Leave them' }))
    await waitFor(async () =>
      expect(await db.dumbbellModes.get(PRESS.id)).toEqual({
        exercise_id: PRESS.id,
        mode: 'total',
      }),
    )

    // History: logged as the total now, so 20 × 10 counts once.
    await router.navigate('/history?month=2026-09')
    expect(await screen.findByText('1 ride · 1 sets · 200 kg')).toBeVisible()
    await db.dumbbellModes.put({ exercise_id: PRESS.id, mode: 'each' })
    expect(await screen.findByText('1 ride · 1 sets · 400 kg')).toBeVisible()
  })

  it('says "kg each" on the set card', async () => {
    await seedDevice({ library: [PRESS] })
    const user = userEvent.setup()
    renderApp('/workout')
    await user.click(await screen.findByRole('button', { name: 'Start empty workout' }))
    await user.click(await screen.findByRole('button', { name: '+ Add exercise' }))
    await user.click(await screen.findByRole('button', { name: /Dumbbell Bench Press/ }))

    const card = await screen.findByRole('region', { name: 'Current set' })
    expect(await within(card).findByLabelText('kg each')).toBeVisible()
  })

  it('has no choice for exercises without dumbbells or a barbell', async () => {
    await seedDevice()
    renderApp('/exercises/Seated_Cable_Rows')
    await screen.findByRole('heading', { name: 'Exercise preferences' })
    expect(screen.queryByRole('radiogroup', { name: /Dumbbells|Barbell/ })).toBeNull()
  })
})

const SQUAT = libraryExercise('Barbell_Full_Squat', 'Squat', {
  equipment: 'barbell',
  primary_muscles: ['quadriceps'],
})
/** One finished workout: 100 kg on the bar, 5 reps, logged with the bar. */
const SQUATTED = workout({ id: 'sq', performed_on: '2026-09-15' }, [
  [SQUAT.id, [set('sq1', 'sqwe', 1, 100, 5)]],
])
const weightOf = async (workoutId: string) =>
  (await db.workouts.get(workoutId))!.exercises[0]!.sets[0]!.weight_kg

describe('how a barbell is logged', () => {
  it('converts your logged sets when you switch to the plates on one side', async () => {
    await seedDevice({ library: [SQUAT], workouts: [SQUATTED] })
    const user = userEvent.setup()
    const router = renderApp(`/exercises/${SQUAT.id}`)

    await user.click(await screen.findByText('Advanced settings'))
    const choice = await screen.findByRole('radiogroup', { name: 'Barbell' })
    expect(within(choice).getByRole('radio', { name: /Total, with the bar/ })).toBeChecked()
    expect(screen.queryByLabelText('Bar weight (kg)')).toBeNull() // the bar is in what you log
    await user.click(within(choice).getByRole('radio', { name: /Plates on one side/ }))

    const question = await screen.findByRole('group', { name: 'Convert logged sets' })
    expect(question).toHaveTextContent('Convert your 1 logged set too?')
    expect(question).toHaveTextContent('Your last one, 100 kg, becomes 40 kg per side.')
    // A 15 kg bar: the example follows.
    const bar = screen.getByLabelText('Bar weight (kg)')
    expect(bar).toHaveValue('20')
    await user.clear(bar)
    await user.type(bar, '15')
    await user.tab()
    await waitFor(() => expect(question).toHaveTextContent('becomes 42.5 kg per side.'))

    await user.click(within(question).getByRole('button', { name: 'Convert them' }))
    await waitFor(async () => expect(await weightOf('sq')).toBe(42.5))
    expect(screen.queryByRole('group', { name: 'Convert logged sets' })).toBeNull()
    expect(await db.dumbbellModes.get(SQUAT.id)).toEqual({
      exercise_id: SQUAT.id,
      mode: 'side',
      bar_kg: 15,
    })

    // The volume is what you really lifted, as before: 100 kg × 5.
    await router.navigate('/history?month=2026-09')
    expect(await screen.findByText('1 ride · 1 sets · 500 kg')).toBeVisible()
  })

  it('does not ask when you switch back before answering', async () => {
    await seedDevice({ library: [SQUAT], workouts: [SQUATTED] })
    const user = userEvent.setup()
    renderApp(`/exercises/${SQUAT.id}`)

    await user.click(await screen.findByText('Advanced settings'))
    const choice = await screen.findByRole('radiogroup', { name: 'Barbell' })
    await user.click(within(choice).getByRole('radio', { name: /Plates only/ }))
    await screen.findByRole('group', { name: 'Convert logged sets' })
    await user.click(within(choice).getByRole('radio', { name: /Total, with the bar/ }))
    await waitFor(() =>
      expect(screen.queryByRole('group', { name: 'Convert logged sets' })).toBeNull(),
    )
    expect(await weightOf('sq')).toBe(100)
  })

  it('says "kg per side" on the set card', async () => {
    await seedDevice({ library: [SQUAT] })
    await db.dumbbellModes.put({ exercise_id: SQUAT.id, mode: 'side' })
    const user = userEvent.setup()
    renderApp('/workout')
    await user.click(await screen.findByRole('button', { name: 'Start empty workout' }))
    await user.click(await screen.findByRole('button', { name: '+ Add exercise' }))
    await user.click(await screen.findByRole('button', { name: /Squat/ }))

    const card = await screen.findByRole('region', { name: 'Current set' })
    expect(await within(card).findByLabelText('kg per side')).toBeVisible()
  })
})

describe('switching how dumbbells are logged', () => {
  it('converts your logged sets from each to the total', async () => {
    await seedDevice({ library: [PRESS], workouts: [PRESSED] })
    const user = userEvent.setup()
    renderApp(`/exercises/${PRESS.id}`)

    await user.click(await screen.findByText('Advanced settings'))
    const choice = await screen.findByRole('radiogroup', { name: 'Dumbbells' })
    await user.click(within(choice).getByRole('radio', { name: /Two, total weight/ }))
    const question = await screen.findByRole('group', { name: 'Convert logged sets' })
    expect(question).toHaveTextContent('Your last one, 20 kg each, becomes 40 kg total.')
    await user.click(within(question).getByRole('button', { name: 'Convert them' }))
    await waitFor(async () => expect(await weightOf('w')).toBe(40))
  })
})
