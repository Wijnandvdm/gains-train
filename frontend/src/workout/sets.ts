import type { WorkoutSet } from '../data/types'

/**
 * Numbers work sets 1, 2, 3… and labels warm-ups "W" (warm-ups don't take a number). Sets done
 * one side at a time count per side: 1L, 1R, 2L, 2R…
 */
export function setLabels(sets: WorkoutSet[]): string[] {
  const n = { all: 0, L: 0, R: 0 }
  return sets.map((s) => (s.is_warmup ? 'W' : s.side ? `${++n[s.side]}${s.side}` : String(++n.all)))
}

/**
 * Pairs each set with last time's set of the same kind and number (2nd work set ↔ 2nd). A set
 * on one side pairs with last time's on that side (or, without sides then, with the same number).
 */
export function matchPrevious(
  sets: WorkoutSet[],
  previous: WorkoutSet[],
): (WorkoutSet | undefined)[] {
  const prevWarmups = previous.filter((s) => s.is_warmup)
  const prevWork = previous.filter((s) => !s.is_warmup)
  const prevSided = prevWork.some((s) => s.side)
  const n = { warmups: 0, work: 0, L: 0, R: 0 }
  return sets.map((s) => {
    if (s.is_warmup) return prevWarmups[n.warmups++]
    if (!s.side) return prevWork[n.work++]
    const i = n[s.side]++
    return prevSided ? prevWork.filter((p) => p.side === s.side)[i] : prevWork[i]
  })
}
