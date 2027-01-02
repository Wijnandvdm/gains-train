import { describe, expect, it } from 'vitest'
import type { WorkoutSet, StoredWorkout } from './types'
import { db } from './db'
import { set as doneSet, workout } from '../test/device'
import {
  moveExercise,
  activeWorkout,
  addExercise,
  deleteSet,
  exerciseSessions,
  finishIdleWorkout,
  finishWorkout,
  getWorkout,
  isPerformed,
  removeExercise,
  saveSet,
  startWorkout,
  summarize,
  updateWorkout,
  WorkoutError,
  workoutsBetween,
} from './workouts'

const start = (performed_on = '2026-09-25') =>
  startWorkout({
    name: 'Legs',
    performed_on,
    started_at: `${performed_on}T18:00:00Z`,
    routine_day_id: null,
  })

function set(
  id: string,
  weId: string,
  position: number,
  overrides: Partial<WorkoutSet> = {},
): WorkoutSet {
  return {
    id,
    workout_exercise_id: weId,
    position,
    weight_kg: 60,
    reps: 8,
    is_warmup: false,
    notes: null,
    completed_at: '2026-09-25T18:05:00Z',
    ...overrides,
  }
}

const lookup = (id: string) =>
  ({ id, name: id.replaceAll('_', ' ') }) as unknown as Parameters<typeof summarize>[1] extends (
    id: string,
  ) => infer R
    ? R
    : never

describe('workouts on the device', () => {
  it('starts a workout, and only one at a time', async () => {
    const id = await start()
    expect((await activeWorkout())?.id).toBe(id)
    await expect(start()).rejects.toThrow(WorkoutError)
    await finishWorkout(id)
    await start() // fine once the first is finished
  })

  it('adds and removes exercises, keeping positions 1..n', async () => {
    const id = await start()
    const a = await addExercise(id, 'Seated_Leg_Curl')
    await addExercise(id, 'Romanian_Deadlift')
    await addExercise(id, 'Lying_Leg_Curls')
    await removeExercise(id, a)
    const w = (await getWorkout(id))!
    expect(w.exercises.map((we) => [we.exercise_id, we.position])).toEqual([
      ['Romanian_Deadlift', 1],
      ['Lying_Leg_Curls', 2],
    ])
    expect(w.exercise_ids).toEqual(['Romanian_Deadlift', 'Lying_Leg_Curls'])
  })

  it('saves sets (replacing by id, ordered by position) and deletes them', async () => {
    const id = await start()
    const we = await addExercise(id, 'Seated_Leg_Curl')
    await saveSet(id, set('s2', we, 2))
    await saveSet(id, set('s1', we, 1))
    await saveSet(id, set('s2', we, 2, { weight_kg: 62.5, reps: 6 }))
    let sets = (await getWorkout(id))!.exercises[0]!.sets
    expect(sets.map((s) => [s.id, s.weight_kg, s.reps])).toEqual([
      ['s1', 60, 8],
      ['s2', 62.5, 6],
    ])
    await deleteSet(id, 's1')
    await deleteSet(id, 's1') // already gone: fine
    sets = (await getWorkout(id))!.exercises[0]!.sets
    expect(sets.map((s) => s.id)).toEqual(['s2'])
    await expect(saveSet(id, set('x', 'no-such-exercise', 1))).rejects.toThrow(WorkoutError)
  })

  it('finishes once, and edits details', async () => {
    const id = await start()
    await finishWorkout(id, '2026-09-25T19:00:00Z')
    await finishWorkout(id, '2026-09-25T20:00:00Z')
    await updateWorkout(id, { notes: 'felt strong', performed_on: '2026-09-24' })
    const w = (await getWorkout(id))!
    expect([w.status, w.ended_at, w.notes, w.performed_on]).toEqual([
      'completed',
      '2026-09-25T19:00:00Z',
      'felt strong',
      '2026-09-24',
    ])
  })

  it('finishes a workout left idle for 30 minutes at its last set, or discards it when empty', async () => {
    const at = (time: string) => Date.parse(`2026-09-25T${time}:00Z`)
    // Started 18:00, sets ticked off at 18:05 and 18:20 (the third was never ticked off).
    const id = await start()
    const we = await addExercise(id, 'Seated_Leg_Curl')
    await saveSet(id, set('s1', we, 1))
    await saveSet(id, set('s2', we, 2, { completed_at: '2026-09-25T18:20:00Z' }))
    await saveSet(id, set('s3', we, 3, { completed_at: null }))
    await finishIdleWorkout(at('18:49')) // 29 minutes since the last set: still going
    expect((await getWorkout(id))!.status).toBe('in_progress')
    await finishIdleWorkout(at('18:50'))
    expect(await getWorkout(id)).toMatchObject({
      status: 'completed',
      ended_at: '2026-09-25T18:20:00.000Z',
    })

    // No set ticked off: 30 minutes after the start, gone.
    const empty = await start()
    await finishIdleWorkout(at('18:29'))
    expect(await activeWorkout()).toMatchObject({ id: empty })
    await finishIdleWorkout(at('18:30'))
    expect(await getWorkout(empty)).toBeUndefined()
  })

  it('lists history newest first, by date range', async () => {
    for (const day of ['2026-08-31', '2026-09-01', '2026-09-30', '2026-10-01']) {
      await finishWorkout(await start(day))
    }
    const september = await workoutsBetween('2026-09-01', '2026-09-30')
    expect(september.map((w) => w.performed_on)).toEqual(['2026-09-30', '2026-09-01'])
    expect((await workoutsBetween()).length).toBe(4)
  })

  it('counts only performed sets in totals', () => {
    const w: StoredWorkout = {
      id: 'w',
      name: null,
      routine_day_id: null,
      performed_on: '2026-09-20',
      status: 'completed',
      started_at: null,
      ended_at: null,
      notes: null,
      import_key: null,
      exercise_ids: ['Seated_Leg_Curl'],
      exercises: [
        {
          id: 'we',
          exercise_id: 'Seated_Leg_Curl',
          position: 1,
          notes: null,
          sets: [
            set('warmup', 'we', 1, { weight_kg: 40, reps: 10, is_warmup: true }),
            set('done', 'we', 2, { weight_kg: 110, reps: 8 }),
            set('not-ticked', 'we', 3, { weight_kg: 110, reps: 7, completed_at: null }),
            set('no-reps', 'we', 4, { weight_kg: 110, reps: null }),
          ],
        },
      ],
    }
    const summary = summarize(w, lookup)
    expect([summary.set_count, summary.volume_kg, summary.exercise_names]).toEqual([
      1,
      880,
      ['Seated Leg Curl'],
    ])
    // Imported workouts have no tick timestamps, but their sets were done.
    expect(isPerformed(set('x', 'we', 1, { completed_at: null }), { import_key: 'legacy' })).toBe(
      true,
    )
  })

  it('finds last time for an exercise: finished workouts only, newest first', async () => {
    for (const [day, weight] of [
      ['2026-09-01', 100],
      ['2026-09-08', 105],
    ] as const) {
      const id = await start(day)
      const we = await addExercise(id, 'Seated_Leg_Curl')
      await saveSet(id, set(`s-${day}`, we, 1, { weight_kg: weight }))
      await finishWorkout(id)
    }
    const inProgress = await start('2026-09-15')
    const we = await addExercise(inProgress, 'Seated_Leg_Curl')
    await saveSet(inProgress, set('today', we, 1, { weight_kg: 110 }))

    const [last] = await exerciseSessions('Seated_Leg_Curl')
    expect([last!.performed_on, last!.sets[0]!.weight_kg]).toEqual(['2026-09-08', 105])
    expect((await exerciseSessions('Seated_Leg_Curl', 5)).length).toBe(2)
    expect(await exerciseSessions('Romanian_Deadlift')).toEqual([])
  })

  it('persists in IndexedDB', async () => {
    const id = await start()
    expect(await db.workouts.count()).toBe(1)
    expect((await db.workouts.get(id))?.name).toBe('Legs')
  })
})

describe('reordering a workout', () => {
  it('moves an exercise, and numbers them again', async () => {
    const id = await startWorkout({
      name: null,
      performed_on: '2026-10-16',
      started_at: '2026-10-16T18:00:00Z',
      routine_day_id: null,
    })
    const a = await addExercise(id, 'A')
    await addExercise(id, 'B')
    await addExercise(id, 'C')
    await moveExercise(id, a, 2)
    const w = (await db.workouts.get(id))!
    expect(w.exercises.map((we) => [we.exercise_id, we.position])).toEqual([
      ['B', 1],
      ['C', 2],
      ['A', 3],
    ])
  })
})

describe('last time', () => {
  const session = (id: string, day: string, sets: WorkoutSet[]): StoredWorkout =>
    workout({ id, performed_on: day }, [['A', sets]])

  it('skips sessions where you did not do the exercise, however long ago you did', async () => {
    await db.workouts.bulkPut([
      session('done', '2026-08-01', [doneSet('s1', 'we', 1, 80, 12)]),
      // Later routine days with the exercise in them, but skipped.
      workout({ id: 'skipped', performed_on: '2026-09-01' }, [['A', []]]),
      session('unticked', '2026-09-08', [doneSet('s2', 'we2', 1, 80, 8, { completed_at: null })]),
    ])
    const [last] = await exerciseSessions('A')
    expect(last!.workout_id).toBe('done')
    expect(last!.sets.map((x) => x.reps)).toEqual([12])
  })

  it('leaves out the sets you never ticked off', async () => {
    await db.workouts.put(
      session('w', '2026-09-08', [
        doneSet('a', 'we', 1, 80, 12),
        doneSet('b', 'we', 2, 80, 8, { completed_at: null }), // planned, not done
      ]),
    )
    expect((await exerciseSessions('A'))[0]!.sets.map((x) => x.id)).toEqual(['a'])
  })

  it('keeps warm-ups, and everything in imported workouts', async () => {
    await db.workouts.bulkPut([
      session('warm', '2026-09-08', [
        doneSet('w', 'we', 1, 40, 10, { is_warmup: true }),
        doneSet('a', 'we', 2, 80, 12),
      ]),
    ])
    expect((await exerciseSessions('A'))[0]!.sets.map((x) => x.id)).toEqual(['w', 'a'])

    await db.workouts.clear()
    await db.workouts.put({
      ...session('old', '2026-01-01', [doneSet('i', 'we', 1, 70, 10, { completed_at: null })]),
      import_key: 'sheet-1',
    })
    expect((await exerciseSessions('A'))[0]!.sets.map((x) => x.id)).toEqual(['i'])
  })

  it('has no last time when you never did it', async () => {
    await db.workouts.put(workout({ id: 'skipped' }, [['A', []]]))
    expect(await exerciseSessions('A')).toEqual([])
  })
})
