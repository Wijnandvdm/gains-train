import { useState } from 'react'

const key = (workoutId: string) => `gains-train:kept:${workoutId}`

/**
 * Weights you kept for the rest of an exercise's sets during this workout (by item key), after
 * changing the weight mid-exercise. Kept across reloads, like the skipped exercises.
 */
export function useKeptWeights(
  workoutId: string,
): [ReadonlyMap<string, number>, (itemKey: string, weight: number) => void] {
  const [kept, setKept] = useState<ReadonlyMap<string, number>>(() => {
    try {
      return new Map(
        Object.entries(
          JSON.parse(localStorage.getItem(key(workoutId)) ?? '{}') as Record<string, number>,
        ),
      )
    } catch {
      return new Map()
    }
  })
  function keep(itemKey: string, weight: number) {
    const next = new Map(kept).set(itemKey, weight)
    setKept(next)
    try {
      localStorage.setItem(key(workoutId), JSON.stringify(Object.fromEntries(next)))
    } catch {
      // Storage unavailable: it still holds until the page reloads.
    }
  }
  return [kept, keep]
}

/** Done with a weight other than the one filled in, with sets still to come? */
export function changedWeight(
  target: { prefill: { weight: number | null }; setNumber: number; plannedSets: number },
  weight: number,
): boolean {
  return (
    target.prefill.weight !== null &&
    weight !== target.prefill.weight &&
    target.setNumber < target.plannedSets
  )
}

// The first set is done on the "up next" card, which starts the workout: a weight change there
// is handed to the workout screen that takes over.
let handedOver: { exerciseId: string; weight: number } | null = null

export function handOverChange(exerciseId: string, weight: number) {
  handedOver = { exerciseId, weight }
}

export function takeHandedOverChange(): { exerciseId: string; weight: number } | null {
  const change = handedOver
  handedOver = null
  return change
}
