/**
 * One side at a time: single-arm and single-leg exercises (and split squats, lunges, …) can log
 * each side as its own set, so an uneven left and right show. Per exercise you choose the order
 * (in its advanced settings); without a choice both sides go in one set, as before.
 *
 * With sides, every planned set becomes a left and a right set: 3 sets are 6 rows, in the order
 * you chose (L R L R L R, or L L L R R R). Each logged set keeps its side.
 */
import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo } from 'react'
import { db } from './db'
import type { ExerciseSummary, Side } from './types'

/** Alternating from the left or the right, or all of one side first. */
export const SIDE_ORDERS = ['LR', 'RL', 'LLRR', 'RRLL'] as const
export type SideOrder = (typeof SIDE_ORDERS)[number]
export type SideChoice = { exercise_id: string; order: SideOrder }

export const SIDE_ORDER_LABELS: Record<SideOrder, string> = {
  LR: 'Left, right, left, right…',
  RL: 'Right, left, right, left…',
  LLRR: 'All left sets, then all right',
  RRLL: 'All right sets, then all left',
}

/**
 * "Single-Arm …" and "Single-Leg …", iso-lateral machines (each arm its own handle), and those
 * that are one side at a time without saying so. Not walking lunges (they alternate as you
 * walk) nor tricep kickbacks (two dumbbells). Any capitals, and step-ups with or without the
 * dash, for your own exercises' names too ("Cable step up").
 */
const ONE_SIDED =
  /^Single-(Arm|Leg) |^Iso-Lateral |Split Squat|(?<!Walking )Lunge|Step[- ]?Up|Pistol Squat|Concentration Curl|Glute Kickback|^(Banded|Cable) Kickback/i

export const isOneSided = (exercise: Pick<ExerciseSummary, 'name'>) => ONE_SIDED.test(exercise.name)

export const SIDE_NAMES: Record<Side, string> = { L: 'Left', R: 'Right' }

/** The side of the work set at `index` (from 0), with `perSide` sets on each side. */
export function sideOf(order: SideOrder, index: number, perSide: number): Side {
  const first = order[0] as Side
  const other: Side = first === 'L' ? 'R' : 'L'
  if (order.length === 2) return index % 2 === 0 ? first : other
  return index < perSide ? first : other
}

/** Choose the order for an exercise; null: both sides in one set again. */
export async function chooseSides(exerciseId: string, order: SideOrder | null): Promise<void> {
  if (order) await db.sideOrders.put({ exercise_id: exerciseId, order })
  else await db.sideOrders.delete(exerciseId)
}

/** The order chosen for this exercise: null for none, undefined while loading. */
export function useSideChoice(exerciseId: string): SideOrder | null | undefined {
  return useLiveQuery(
    async () => (await db.sideOrders.get(exerciseId))?.order ?? null,
    [exerciseId],
  )
}

/** Every chosen order, by exercise (for the workout screen). */
export function useSideOrders(): ReadonlyMap<string, SideOrder> | undefined {
  const rows = useLiveQuery(() => db.sideOrders.toArray(), [])
  return useMemo(() => rows && new Map(rows.map((r) => [r.exercise_id, r.order])), [rows])
}
