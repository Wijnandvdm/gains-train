import { beforeEach, describe, expect, it } from 'vitest'
import { seedDevice, set, workout } from '../test/device'
import { db } from './db'
import { performedSets } from './stats'
import {
  AS_LOGGED,
  convertLoggedSets,
  convertWeight,
  loadOf,
  loggedWeights,
  weightMode,
  weightUnit,
} from './weightModes'
import { summarize } from './workouts'

const press = { id: 'Dumbbell_Bench_Press', equipment: 'dumbbell' }
const goblet = { id: 'Goblet_Squat', equipment: 'dumbbell' }
const squat = { id: 'Barbell_Full_Squat', equipment: 'barbell' }
const rows = { id: 'Seated_Cable_Rows', equipment: 'cable' }
const EACH = loadOf('each')
const SIDE = loadOf('side')

describe('what the logged weight means', () => {
  it('knows one from two dumbbells, and your choice wins', () => {
    expect(weightMode(press)).toBe('each')
    expect(weightMode(goblet)).toBe('one')
    expect(weightMode(press, 'total')).toBe('total')
    expect(weightMode(rows)).toBeNull() // no dumbbells or barbell, no choice
    expect(weightMode(rows, 'each')).toBeNull()
  })

  it('logs barbells with the bar, unless you choose the plates or one side', () => {
    expect(weightMode(squat)).toBe('with_bar')
    expect(weightMode(squat, 'side')).toBe('side')
    // A choice for the other equipment (moved over from another exercise) doesn't count.
    expect(weightMode(squat, 'each')).toBe('with_bar')
    expect(weightMode(press, 'side')).toBe('each')
  })

  it('counts both dumbbells, and the bar with both sides, in what you really lifted', () => {
    expect(loadOf('one')).toEqual(AS_LOGGED)
    expect(loadOf('total')).toEqual(AS_LOGGED)
    expect(loadOf('with_bar')).toEqual(AS_LOGGED)
    expect(loadOf(null)).toEqual(AS_LOGGED)
    expect(EACH).toEqual({ count: 2, plus_kg: 0 })
    expect(loadOf('plates')).toEqual({ count: 1, plus_kg: 20 })
    expect(SIDE).toEqual({ count: 2, plus_kg: 20 })
    expect(loadOf('side', 10)).toEqual({ count: 2, plus_kg: 10 }) // an EZ-bar
  })

  it('names the unit, so it is clear what to type', () => {
    expect(
      (['one', 'each', 'total', 'with_bar', 'plates', 'side', null] as const).map(weightUnit),
    ).toEqual(['kg', 'kg each', 'kg total', 'kg', 'kg plates', 'kg per side', 'kg'])
  })

  it('adds the real weight to the volume, nothing else', () => {
    const w = workout({ id: 'w' }, [
      [press.id, [set('p', 'we1', 1, 20, 10)]], // 2 × 20 kg dumbbells
      [squat.id, [set('s', 'we3', 1, 40, 5)]], // 40 a side on a 20 kg bar: 100 kg
      [rows.id, [set('r', 'we2', 1, 50, 10)]],
    ])
    const count = (id: string) => (id === press.id ? EACH : id === squat.id ? SIDE : AS_LOGGED)
    const lookup = (id: string) => ({ id, name: id }) as never
    expect(summarize(w, lookup, count).volume_kg).toBe(40 * 10 + 100 * 5 + 50 * 10)
    expect(summarize(w, lookup).volume_kg).toBe(20 * 10 + 40 * 5 + 50 * 10) // as logged
    expect(performedSets([w], press.id, count)[0]).toMatchObject(EACH)
  })
})

describe('converting what you logged to another way of logging', () => {
  it('keeps the real weight the same', () => {
    expect(convertWeight(20, EACH, loadOf('total'))).toBe(40)
    expect(convertWeight(37.5, loadOf('total'), EACH)).toBe(18.75)
    expect(convertWeight(100, loadOf('with_bar'), SIDE)).toBe(40)
    expect(convertWeight(100, loadOf('with_bar'), loadOf('plates'))).toBe(80)
    expect(convertWeight(40, SIDE, loadOf('with_bar'))).toBe(100)
    expect(convertWeight(40, loadOf('side', 10), loadOf('plates', 10))).toBe(80)
    // Just the bar, or less than the bar weighs: no plates, never below 0.
    expect(convertWeight(20, loadOf('with_bar'), SIDE)).toBe(0)
    expect(convertWeight(15, loadOf('with_bar'), SIDE)).toBe(0)
  })

  beforeEach(() =>
    seedDevice({
      workouts: [
        workout({ id: 'old', performed_on: '2026-09-01' }, [
          [
            squat.id,
            [set('a', 'we1', 1, 100, 5), { ...set('b', 'we1', 2, 0, 5), weight_kg: null }],
          ],
          [rows.id, [set('c', 'we2', 1, 50, 10)]],
        ]),
        workout({ id: 'new', performed_on: '2026-09-08' }, [
          [squat.id, [set('d', 'we3', 1, 102.5, 5)]],
        ]),
      ],
    }),
  )

  it('counts the sets with a weight, and knows the latest', async () => {
    expect(await loggedWeights(squat.id)).toEqual({ sets: 2, latest: 102.5 })
    expect(await loggedWeights('Never_Done')).toEqual({ sets: 0, latest: null })
  })

  it('rewrites every set of that exercise, and no other', async () => {
    await convertLoggedSets(squat.id, loadOf('with_bar'), SIDE)
    const weights = async (id: string) =>
      (await db.workouts.get(id))!.exercises.map((we) => we.sets.map((s) => s.weight_kg))
    expect(await weights('old')).toEqual([[40, null], [50]])
    expect(await weights('new')).toEqual([[41.25]])
  })
})
