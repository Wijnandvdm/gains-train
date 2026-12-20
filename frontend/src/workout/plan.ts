/**
 * "What's the next set, and what should it say?", for the one-tap focus card.
 *
 * Each exercise has a planned number of work sets (from the routine, else from last time).
 * The next set is the first one not yet done, in exercise order. Its numbers are prefilled
 * from the same set last time ("set 2 today = set 2 last time").
 *
 * An exercise done one side at a time (data/sides.ts) has each planned set on both sides: 3 sets
 * are 6, in the chosen order, and each is compared with the same side's set last time.
 *
 * Drop sets (data/dropSets.ts) are extras after a set: they're not planned sets, and the
 * prefill never comes from one.
 *
 * Exercises in a superset (data/supersets.ts) take turns: a round is a set of each (both sides
 * of a one-sided exercise), then the next round. One that's done or skipped drops out, and the
 * others carry on.
 */
import { type SideOrder, sideOf } from '../data/sides'
import { groupStarts } from '../data/supersets'
import type { ExerciseSummary, Side, WorkoutSet } from '../data/types'

export const DEFAULT_PLANNED_SETS = 3

export type PlannedExercise = {
  /** Stable key: the workout exercise id, or the exercise id before the workout exists. */
  key: string
  exercise: ExerciseSummary
  /** null until the workout has been started (the "up next" preview). */
  workoutExerciseId: string | null
  /** From the routine; undefined for exercises that aren't in it. */
  routineSets: number | undefined
  /** This workout's sets for the exercise (all of them, in order). */
  sets: WorkoutSet[]
  /** The previous session's sets for the exercise. */
  lastTime: WorkoutSet[]
  /** The note on the whole exercise in that session. */
  lastNote?: string | null
  /** The order of the sides, when each side is its own set; undefined: both in one set. */
  sides?: SideOrder
  /** In a superset with the exercise above (only while supersets are on in Settings). */
  superset?: boolean
}

export type NextSet = {
  item: PlannedExercise
  /** 1-based, counting work sets only */
  setNumber: number
  plannedSets: number
  prefill: { weight: number | null; reps: number | null }
  /** Last time's matching set, for the "last time" hint. */
  previous: WorkoutSet | undefined
  /** When the weight went up during the exercise last time: its first and final set. */
  movedUp: { first: WorkoutSet; final: WorkoutSet } | undefined
  /** An existing, not yet ticked row to fill in (instead of adding a new one). */
  openSet: WorkoutSet | undefined
  /** One side at a time: this set's side, its number on that side, and the sets per side. */
  side?: { side: Side; number: number; of: number }
}

const workSets = (sets: WorkoutSet[]) => sets.filter((s) => !s.is_warmup && !s.is_drop)

/** Work sets in a session; with sides, those on one side (the side done most). */
function setsPerSide(sets: WorkoutSet[]): number {
  const work = workSets(sets)
  const left = work.filter((s) => s.side === 'L').length
  const right = work.filter((s) => s.side === 'R').length
  return left || right ? Math.max(left, right) : work.length
}

/** Planned sets, counting each side's once (3 for 3 sets on each side). */
function plannedPerSide(item: PlannedExercise): number {
  return item.routineSets ?? (setsPerSide(item.lastTime) || DEFAULT_PLANNED_SETS)
}

export function plannedSetCount(item: PlannedExercise): number {
  const fromPlan = plannedPerSide(item) * (item.sides ? 2 : 1)
  // Rows added by hand ("+ Add set") extend the plan.
  return Math.max(fromPlan, workSets(item.sets).length)
}

/**
 * `kept`: weights you chose to keep for the rest of an exercise's sets today (by item key), after
 * changing the weight during it.
 */
export function nextSet(
  plan: PlannedExercise[],
  skipped: ReadonlySet<string>,
  kept: ReadonlyMap<string, number> = new Map(),
): NextSet | null {
  const starts = groupStarts(plan)
  for (const i of plan.keys()) {
    if (starts[i] !== i) continue // a later exercise of a superset: done with its first
    // The exercises still to do in this superset (or just this exercise): the one furthest
    // behind goes next, the first of them on a tie.
    const open = plan.filter((p, j) => starts[j] === i && isOpen(p, skipped))
    const item = open.reduce<PlannedExercise | undefined>(
      (best, p) => (!best || round(p) < round(best) ? p : best),
      undefined,
    )
    if (!item) continue
    const work = workSets(item.sets)
    const done = work.filter((s) => s.completed_at)
    const plannedSets = plannedSetCount(item)

    const openSet = work.find((s) => !s.completed_at)
    // With sides, today's sets on this set's side, and last time's on that side (or all of
    // last time's, if it had both sides in one set: each counted for both).
    const perSide = plannedPerSide(item)
    const side = item.sides && sideOf(item.sides, done.length, perSide)
    const doneHere = side ? done.filter((s) => s.side === side) : done
    const allLast = workSets(item.lastTime)
    const lastSide = side ?? allLast[0]?.side
    const last = allLast.some((s) => s.side) ? allLast.filter((s) => s.side === lastSide) : allLast
    const previous = last[doneHere.length]
    const fallback = doneHere.at(-1) ?? done.at(-1) ?? last.at(-1)
    // You ended heavier than you started, so start there: don't repeat the lighter sets. After
    // that, follow today's sets (you may have gone back down a little).
    const first = last[0]
    const final = last.at(-1)
    const movedUp =
      first && final && (final.weight_kg ?? 0) > (first.weight_kg ?? 0)
        ? { first, final }
        : undefined
    const start = movedUp && (doneHere.at(-1) ?? movedUp.final)
    return {
      item,
      setNumber: done.length + 1,
      plannedSets,
      previous,
      movedUp,
      openSet,
      ...(side && { side: { side, number: doneHere.length + 1, of: perSide } }),
      prefill: {
        // Anything typed into the open row wins; then a weight you kept today; then last
        // time's same set; then the set before it today; then last time's final set.
        weight:
          openSet?.weight_kg ??
          kept.get(item.key) ??
          (start ?? previous ?? fallback)?.weight_kg ??
          null,
        reps: openSet?.reps ?? (start ?? previous ?? fallback)?.reps ?? null,
      },
    }
  }
  return null
}

/** Work sets done today. */
const doneCount = (item: PlannedExercise) =>
  workSets(item.sets).filter((s) => s.completed_at).length

const isOpen = (item: PlannedExercise, skipped: ReadonlySet<string>) =>
  !skipped.has(item.key) && doneCount(item) < plannedSetCount(item)

/** The superset rounds an exercise has done: a round is one set, or one on each side. */
const round = (item: PlannedExercise) => Math.floor(doneCount(item) / (item.sides ? 2 : 1))

/**
 * Rest after this set? Not while its superset still has an exercise to do this round; then the
 * rest is the longest of the superset's exercises still going (`plan` has the set done already).
 */
export function restAfter(
  plan: PlannedExercise[],
  skipped: ReadonlySet<string>,
  key: string,
): ExerciseSummary[] {
  const starts = groupStarts(plan)
  const at = plan.findIndex((p) => p.key === key)
  if (at < 0) return []
  const group = plan.filter((_, j) => starts[j] === starts[at])
  const item = plan[at]!
  // Mid-round on a one-sided exercise: its other side comes first, rest as usual.
  if (item.sides && doneCount(item) % 2 === 1) return [item.exercise]
  const open = group.filter((p) => p !== item && isOpen(p, skipped))
  if (open.some((p) => round(p) < round(item))) return []
  // The longest rest of the exercises still going (alone, an exercise has its own rest again).
  return [item, ...open].map((p) => p.exercise)
}

/** Weight steps for the −/+ buttons: dumbbells go up in smaller jumps. */
export function weightStep(exercise: ExerciseSummary): number {
  return exercise.equipment === 'dumbbell' || exercise.equipment === 'kettlebells' ? 1 : 2.5
}
