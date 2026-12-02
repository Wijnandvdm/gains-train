import { describe, expect, it } from 'vitest'
import type { Records, WorkoutSet } from '../data/types'
import { ROW, set, workout } from '../test/device'
import { detectPRs, e1rm, historyPrs, prsForSets } from './prs'

// Records like your Lat Pulldown: 90 × 12 heaviest, then 85 × 12 and 80 × 14.
const RECORDS: Records = {
  heaviest: { weight_kg: 90, reps: 12, performed_on: '2026-09-07', workout_id: 'w' },
  best_e1rm: { weight_kg: 90, reps: 12, performed_on: '2026-09-07', workout_id: 'w' },
  best_e1rm_kg: 126,
  best_session_per_set_kg: 2890,
  best_session_on: '2026-09-07',
  rep_records: [
    { weight_kg: 90, reps: 12, performed_on: '2026-09-07', workout_id: 'w' },
    { weight_kg: 80, reps: 14, performed_on: '2026-07-22', workout_id: 'w' },
  ],
}

describe('detectPRs', () => {
  it('is quiet for sets that beat nothing', () => {
    expect(detectPRs({ weight: 85, reps: 10 }, RECORDS, [])).toEqual([])
    expect(detectPRs({ weight: 90, reps: 12 }, RECORDS, [])).toEqual([]) // equal isn't a PR
  })

  it('spots a heavier weight (without also calling it a rep PR)', () => {
    expect(detectPRs({ weight: 92.5, reps: 6 }, RECORDS, [])).toEqual(['weight'])
    expect(detectPRs({ weight: 92.5, reps: 12 }, RECORDS, [])).toEqual(['weight', 'e1rm'])
  })

  it('spots more reps than ever at a weight, counting heavier weights too', () => {
    expect(detectPRs({ weight: 90, reps: 13 }, RECORDS, [])).toEqual(['e1rm', 'reps'])
    // 85 × 13: more than the best at 85 kg or heavier (12). 80 × 14 doesn't count: it's lighter.
    expect(detectPRs({ weight: 85, reps: 13 }, RECORDS, [])).toEqual(['reps'])
    // 80 × 14 ties the 80 kg record: no PR.
    expect(detectPRs({ weight: 80, reps: 14 }, RECORDS, [])).toEqual([])
  })

  it('compares with earlier sets of the same workout', () => {
    const earlier = [{ weight: 95, reps: 5 }]
    expect(detectPRs({ weight: 95, reps: 5 }, RECORDS, earlier)).toEqual([])
    expect(detectPRs({ weight: 95, reps: 6 }, RECORDS, earlier)).toEqual(['reps'])
  })

  it('never calls the very first time a PR', () => {
    expect(detectPRs({ weight: 100, reps: 10 }, null, [])).toEqual([])
    expect(detectPRs({ weight: 100, reps: 11 }, null, [{ weight: 100, reps: 10 }])).toEqual([
      'e1rm',
      'reps',
    ])
  })

  it('never has a better 1RM alone: without a heavier weight, it is always more reps', () => {
    // The badge's bubble relies on this: no cup means "Most reps with this weight yet".
    let seed = 1
    const random = (n: number) => ((seed = (seed * 16807) % 2147483647) % n) + 1
    for (let i = 0; i < 2000; i++) {
      const earlier = Array.from({ length: random(6) }, () => ({
        weight: random(40) * 2.5,
        reps: random(15),
      }))
      const kinds = detectPRs({ weight: random(40) * 2.5, reps: random(15) }, null, earlier)
      if (kinds.includes('e1rm')) expect(kinds).toContainEqual(expect.stringMatching(/weight|reps/))
    }
  })

  it('ignores rounding noise in the records', () => {
    const rounded = { ...RECORDS, best_e1rm_kg: 125.99 } // 90 × 12 = 126 exactly
    expect(detectPRs({ weight: 90, reps: 12 }, rounded, [])).toEqual([])
  })
})

describe('prsForSets', () => {
  const set = (
    id: string,
    weight: number,
    reps: number,
    done = true,
    warmup = false,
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

  it('checks each ticked-off work set against records and the sets before it', () => {
    expect(
      prsForSets(
        [
          set('w', 100, 10, true, true), // warm-up: never a PR
          set('a', 92.5, 8), // heaviest ever
          set('b', 92.5, 8), // same again: no PR
          set('c', 95, 3, false), // not ticked off
        ],
        RECORDS,
      ),
    ).toEqual([[], ['weight'], [], []])
  })
})

it('e1rm uses Epley', () => {
  expect(e1rm(100, 1)).toBe(100)
  expect(e1rm(90, 12)).toBeCloseTo(126)
  expect(e1rm(60, 0)).toBeNull()
})

describe('historyPrs', () => {
  const day = (id: string, performed_on: string, sets: WorkoutSet[]) =>
    workout({ id, performed_on }, [[ROW.id, sets]])

  it('judges each finished set against everything before it, like the badge did then', () => {
    const prs = historyPrs([
      // Out of order on purpose: history goes by date.
      day('w3', '2026-09-15', [set('c', 'w3e', 1, 90, 5)]),
      day('w1', '2026-09-01', [set('a1', 'w1e', 1, 80, 10), set('a2', 'w1e', 2, 85, 8)]),
      day('w2', '2026-09-08', [
        set('b0', 'w2e', 1, 100, 1, { is_warmup: true }), // warm-ups don't count
        set('b1', 'w2e', 2, 80, 12),
        set('b2', 'w2e', 3, 90, 5, { completed_at: null }), // never ticked off
        set('b3', 'w2e', 4, 120, 0), // no reps: not a lift
      ]),
      workout({ id: 'now', status: 'in_progress' }, [[ROW.id, [set('n', 'ne', 1, 200, 5)]]]),
    ])

    expect([...prs.keys()].sort()).toEqual(['w1', 'w2', 'w3'])
    // The very first set is never a PR; the second beat it (as it did during that workout).
    expect([...prs.get('w1')!]).toEqual([['a2', ['weight', 'e1rm']]])
    expect([...prs.get('w2')!]).toEqual([['b1', ['e1rm', 'reps']]])
    // Heavier than every lift before it (the warm-up, unticked and 0-rep sets don't count).
    expect([...prs.get('w3')!]).toEqual([['c', ['weight']]])
  })
})
