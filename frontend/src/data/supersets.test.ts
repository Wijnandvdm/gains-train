import { describe, expect, it } from 'vitest'
import { relink } from './supersets'
import { addExercise, getWorkout, moveExercise, startWorkout } from './workouts'

describe('relink', () => {
  const ids = (items: { id: string; superset?: boolean }[]) =>
    items.map((i) => `${i.id}${i.superset ? '⛓' : ''}`).join(' ')
  const before = [{ id: 'A' }, { id: 'B', superset: true }, { id: 'C' }]

  it('keeps a link while the exercise above stays the same', () => {
    expect(ids(relink(before, [...before, { id: 'D' }], (i) => i.id))).toBe('A B⛓ C D')
    // One added comes with its own link.
    expect(ids(relink(before, [...before, { id: 'D', superset: true }], (i) => i.id))).toBe(
      'A B⛓ C D⛓',
    )
  })

  it('breaks it when the exercise moves, or the one above it leaves', () => {
    const [a, b, c] = before
    expect(ids(relink(before, [b!, a!, c!], (i) => i.id))).toBe('B A C')
    expect(ids(relink(before, [b!, c!], (i) => i.id))).toBe('B C')
    expect(ids(relink(before, [a!, c!, b!], (i) => i.id))).toBe('A C B')
  })
})

describe('supersets in a workout', () => {
  it('lose the link of an exercise you move', async () => {
    const id = await startWorkout({
      name: null,
      performed_on: '2026-09-25',
      started_at: '2026-09-25T18:00:00Z',
      routine_day_id: null,
    })
    await addExercise(id, 'A')
    const b = await addExercise(id, 'B', { superset: true })
    await addExercise(id, 'C')
    const links = async () =>
      (await getWorkout(id))!.exercises.map((we) => `${we.exercise_id}${we.superset ? '⛓' : ''}`)
    expect(await links()).toEqual(['A', 'B⛓', 'C'])

    await moveExercise(id, b, 2)
    expect(await links()).toEqual(['A', 'C', 'B'])
  })
})
