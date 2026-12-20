import { describe, expect, it } from 'vitest'
import type { WorkoutSet } from '../data/types'
import { exercise } from '../test/utils'
import { nextSet, type PlannedExercise, plannedSetCount, restAfter } from './plan'
import { matchPrevious, setLabels } from './sets'

const s = (
  weight: number | null,
  reps: number | null,
  { done = true, warmup = false, id = `${weight}-${reps}-${Math.random()}` } = {},
): WorkoutSet => ({
  id,
  workout_exercise_id: 'we',
  position: 1,
  weight_kg: weight,
  reps,
  is_warmup: warmup,
  notes: null,
  completed_at: done ? '2026-09-25T18:00:00Z' : null,
})

const ROWS = exercise('1', 'Seated Cable Rows')
const PULLDOWN = exercise('2', 'Wide-Grip Lat Pulldown')

function item(overrides: Partial<PlannedExercise> = {}): PlannedExercise {
  return {
    key: 'rows',
    exercise: ROWS,
    workoutExerciseId: 'we-rows',
    routineSets: undefined,
    sets: [],
    lastTime: [],
    ...overrides,
  }
}

const LAST_ROWS = [s(80, 12), s(80, 10), s(80, 8)]

describe('nextSet', () => {
  it('starts with set 1, prefilled from last time', () => {
    const next = nextSet([item({ lastTime: LAST_ROWS })], new Set())!
    expect(next.setNumber).toBe(1)
    expect(next.plannedSets).toBe(3)
    expect(next.prefill).toEqual({ weight: 80, reps: 12 })
  })

  it('moves to set 2 with last time’s set 2, then to the next exercise', () => {
    const plan = [
      item({ lastTime: LAST_ROWS, sets: [s(82.5, 12)] }),
      item({ key: 'pulldown', exercise: PULLDOWN, lastTime: [s(85, 10)] }),
    ]
    expect(nextSet(plan, new Set())!.prefill).toEqual({ weight: 80, reps: 10 })

    plan[0]!.sets = [s(82.5, 12), s(80, 10), s(80, 8)]
    const next = nextSet(plan, new Set())!
    expect(next.item.exercise.name).toBe('Wide-Grip Lat Pulldown')
    expect(next.prefill).toEqual({ weight: 85, reps: 10 })
    expect(next.plannedSets).toBe(1) // last time's set count
  })

  it('uses the routine’s set count, and today’s previous set once past last time', () => {
    const plan = [item({ routineSets: 4, lastTime: [s(80, 12)], sets: [s(82.5, 11)] })]
    const next = nextSet(plan, new Set())!
    expect(next.setNumber).toBe(2)
    expect(next.plannedSets).toBe(4)
    expect(next.previous).toBeUndefined()
    expect(next.prefill).toEqual({ weight: 82.5, reps: 11 }) // same as set 1 today
  })

  it('uses a weight you kept for the rest of the sets, over last time', () => {
    const plan = [item({ lastTime: LAST_ROWS, sets: [s(85, 12)] })]
    expect(nextSet(plan, new Set())!.prefill).toEqual({ weight: 80, reps: 10 }) // as planned
    expect(nextSet(plan, new Set(), new Map([['rows', 85]]))!.prefill).toEqual({
      weight: 85,
      reps: 10, // the reps still follow last time
    })
  })

  it('fills an open row, keeping what was typed into it', () => {
    const open = s(90, null, { done: false, id: 'open' })
    const next = nextSet([item({ lastTime: LAST_ROWS, sets: [s(80, 12), open] })], new Set())!
    expect(next.openSet?.id).toBe('open')
    expect(next.prefill).toEqual({ weight: 90, reps: 10 })
  })

  it('ignores warm-ups and skipped exercises, and ends when everything is done', () => {
    const plan = [
      item({ routineSets: 1, sets: [s(40, 10, { warmup: true })], lastTime: [s(80, 12)] }),
      item({ key: 'pulldown', exercise: PULLDOWN, routineSets: 1 }),
    ]
    expect(nextSet(plan, new Set())!.item.key).toBe('rows') // the warm-up isn't set 1
    expect(nextSet(plan, new Set(['rows']))!.item.key).toBe('pulldown')
    expect(nextSet(plan, new Set(['rows', 'pulldown']))).toBeNull()
  })

  describe('when the weight went up during the exercise last time', () => {
    const lastTime = [s(10, 12), s(15, 8)]

    it('starts at the weight you ended on, and tells how it went', () => {
      const next = nextSet([item({ lastTime })], new Set())!
      expect(next.prefill).toEqual({ weight: 15, reps: 8 })
      expect(next.movedUp?.first.weight_kg).toBe(10)
      expect(next.movedUp?.final.weight_kg).toBe(15)
    })

    it('then follows what you do today', () => {
      const today = item({ lastTime, sets: [s(12.5, 10)], routineSets: 3 })
      expect(nextSet([today], new Set())!.prefill).toEqual({ weight: 12.5, reps: 10 })
    })

    it('keeps what you typed into an open row', () => {
      const open = item({ lastTime, sets: [s(11, 9, { done: false })] })
      expect(nextSet([open], new Set())!.prefill).toEqual({ weight: 11, reps: 9 })
    })
  })

  it('repeats last time set by set when the weight stayed or came back down', () => {
    for (const lastTime of [
      [s(15, 8), s(12, 10), s(10, 12)], // a drop set
      [s(10, 12), s(15, 8), s(10, 12)], // up and back down
      [s(80, 12), s(80, 10)], // the same weight
    ]) {
      const next = nextSet([item({ lastTime })], new Set())!
      expect(next.prefill).toEqual({ weight: lastTime[0]!.weight_kg, reps: lastTime[0]!.reps })
      expect(next.movedUp).toBeUndefined()
    }
  })

  it('has nothing to prefill the first time ever', () => {
    expect(nextSet([item()], new Set())!.prefill).toEqual({ weight: null, reps: null })
    expect(plannedSetCount(item())).toBe(3)
  })
})

describe('one side at a time', () => {
  const side = (set: WorkoutSet, s: 'L' | 'R'): WorkoutSet => ({ ...set, side: s })

  it('does every planned set on both sides, alternating from the side you chose', () => {
    const rows = item({ routineSets: 3, sides: 'RL' })
    expect(plannedSetCount(rows)).toBe(6)
    expect(nextSet([rows], new Set())!.side).toEqual({ side: 'R', number: 1, of: 3 })
    const after = nextSet([{ ...rows, sets: [side(s(20, 10), 'R')] }], new Set())!
    expect(after.side).toEqual({ side: 'L', number: 1, of: 3 })
    expect(after.setNumber).toBe(2)
  })

  it('or all of one side first', () => {
    const rows = item({ routineSets: 2, sides: 'LLRR' })
    const done = [side(s(20, 10), 'L'), side(s(20, 9), 'L')]
    expect(nextSet([{ ...rows, sets: done }], new Set())!.side).toEqual({
      side: 'R',
      number: 1,
      of: 2,
    })
  })

  it("is prefilled from the same side's set last time", () => {
    const lastTime = [
      side(s(20, 12), 'L'),
      side(s(22, 10), 'R'),
      side(s(20, 11), 'L'),
      side(s(22, 9), 'R'),
    ]
    // Last time had 2 sets on each side: that's the plan, not 4.
    const rows = item({ sides: 'LR', lastTime })
    expect(plannedSetCount(rows)).toBe(4)
    const second = nextSet([{ ...rows, sets: [side(s(20, 12), 'L')] }], new Set())!
    expect(second.side?.side).toBe('R')
    expect(second.prefill).toEqual({ weight: 22, reps: 10 })
  })

  it("counts last time's sets for both sides when they weren't split yet", () => {
    const rows = item({ sides: 'LR', lastTime: LAST_ROWS })
    expect(plannedSetCount(rows)).toBe(6)
    const right = nextSet([{ ...rows, sets: [side(s(80, 12), 'L')] }], new Set())!
    expect(right.prefill).toEqual({ weight: 80, reps: 12 }) // set 1 of last time, right side
  })

  it('stays one set for both sides without a choice', () => {
    const rows = item({ routineSets: 3 })
    expect(plannedSetCount(rows)).toBe(3)
    expect(nextSet([rows], new Set())!.side).toBeUndefined()
  })
})

describe('set labels and last time, per side', () => {
  const at = (side?: 'L' | 'R', warmup = false): WorkoutSet => ({
    ...s(20, 10, { warmup }),
    ...(side && { side }),
  })

  it('numbers each side on its own', () => {
    expect(setLabels([at(undefined, true), at('L'), at('R'), at('L'), at('R')])).toEqual([
      'W',
      '1L',
      '1R',
      '2L',
      '2R',
    ])
  })

  it("pairs a side's set with last time's on that side", () => {
    const last = [at('L'), at('R'), at('L')]
    const today = [at('R'), at('L'), at('L')]
    expect(matchPrevious(today, last)).toEqual([last[1], last[0], last[2]])
  })
})

describe('supersets', () => {
  const rows = (sets: WorkoutSet[]) => item({ routineSets: 3, sets, lastTime: LAST_ROWS })
  const pulldown = (sets: WorkoutSet[]) =>
    item({
      key: 'pulldown',
      exercise: PULLDOWN,
      workoutExerciseId: 'we-pulldown',
      routineSets: 2,
      sets,
      superset: true,
    })
  const next = (plan: PlannedExercise[], skipped = new Set<string>()) =>
    nextSet(plan, skipped)!.item.key

  it('takes turns, a round at a time; the longer one carries on alone', () => {
    expect(next([rows([]), pulldown([])])).toBe('rows')
    expect(next([rows([s(80, 12)]), pulldown([])])).toBe('pulldown')
    expect(next([rows([s(80, 12)]), pulldown([s(50, 10)])])).toBe('rows')
    expect(next([rows([s(80, 12), s(80, 10)]), pulldown([s(50, 10), s(50, 8)])])).toBe('rows')
    // Without the link: one exercise after the other.
    expect(next([rows([s(80, 12)]), { ...pulldown([]), superset: false }])).toBe('rows')
  })

  it('carries on without an exercise you skipped', () => {
    expect(next([rows([s(80, 12)]), pulldown([])], new Set(['pulldown']))).toBe('rows')
  })

  it('rests only after the round, as long as the longest rest of the two', () => {
    expect(restAfter([rows([s(80, 12)]), pulldown([])], new Set(), 'rows')).toEqual([])
    expect(restAfter([rows([s(80, 12)]), pulldown([s(50, 10)])], new Set(), 'pulldown')).toEqual([
      PULLDOWN,
      ROWS,
    ])
    // The other one is done: rest after every set again, its own rest.
    const done = pulldown([s(50, 10), s(50, 8)])
    expect(restAfter([rows([s(80, 12), s(80, 10), s(80, 8)]), done], new Set(), 'rows')).toEqual([
      ROWS,
    ])
    expect(
      restAfter([rows([s(80, 12)]), { ...pulldown([]), superset: false }], new Set(), 'rows'),
    ).toEqual([ROWS])
  })
})
