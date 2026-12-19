/**
 * Drop sets: straight after a set, the weight goes down and you carry on, without a rest. Off
 * until you switch them on in Settings, for the exercises you pick (in their advanced settings)
 * or for every exercise (switch them off per exercise). Then the workout card offers
 * "↓ Drop set" after each of their sets.
 *
 * A drop set belongs to the set before it ("2↓" after set 2): it counts for the workout's
 * volume, but not as a planned set, nor for "last time" and records (those follow the sets
 * themselves).
 */
import { useLiveQuery } from 'dexie-react-hooks'
import { db, getSettings } from './db'
import type { DropSets } from './types'

/** Drop sets on or off for one exercise, as you chose; it outlasts switching modes. */
export type DropSetChoice = { exercise_id: string; on: boolean }

/** The weight a drop starts from: about a fifth lighter, down to the nearest step. */
const DROP = 0.8

export function dropWeight(weight: number | null, step: number): number | null {
  if (weight === null) return null
  return Math.max(0, Math.floor((weight * DROP) / step) * step)
}

/** Without a choice of its own, an exercise follows Settings. */
function offered(mode: DropSets, choice: DropSetChoice | undefined): boolean {
  if (mode === 'off') return false
  return choice?.on ?? mode === 'all'
}

/** Drop sets on or off for an exercise. */
export async function chooseDropSets(exerciseId: string, on: boolean): Promise<void> {
  await db.dropSetChoices.put({ exercise_id: exerciseId, on })
}

/**
 * Drop sets for an exercise: null when they're off in Settings (nothing to choose), else
 * whether this exercise offers them; undefined while loading.
 */
export function useDropSetChoice(exerciseId: string): boolean | null | undefined {
  return useLiveQuery(async () => {
    const mode = (await getSettings()).drop_sets
    if (mode === 'off') return null
    return offered(mode, await db.dropSetChoices.get(exerciseId))
  }, [exerciseId])
}

/** Which exercises offer drop sets (for the workout screen); undefined while loading. */
export function useDropSets(): ((exerciseId: string) => boolean) | undefined {
  return useLiveQuery(async () => {
    const mode = (await getSettings()).drop_sets
    const choices = new Map((await db.dropSetChoices.toArray()).map((c) => [c.exercise_id, c]))
    return (id: string) => offered(mode, choices.get(id))
  }, [])
}
