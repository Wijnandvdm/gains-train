/**
 * What the weight you log for an exercise means. Set once per exercise (on its page); the set
 * card says "kg each" or "kg per side" so it's clear what to type.
 *
 * - Dumbbells: one dumbbell, each of two, or both together.
 * - Barbells: the total with the bar, the plates only (both sides), or the plates on one side.
 *   For the last two the bar's weight is set per exercise (20 kg unless you change it).
 *
 * Volume counts what you really lifted (both dumbbells; the bar and both sides). Records compare
 * what you logged, so they're the same either way. Switching can convert your logged sets, so
 * they keep meaning the same real weight (convertLoggedSets).
 *
 * The default comes from the list below: dumbbell exercises use two, logged as "each", except
 * the ones done with a single dumbbell; barbell exercises are logged with the bar. Other
 * exercises have no choice.
 */
import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo } from 'react'
import { useExerciseLookup } from '../exercises'
import { db } from './db'
import type { ExerciseId, ExerciseSummary } from './types'

/** one: a single dumbbell · each: two, the weight of one · total: two, both together. */
const DUMBBELL_MODES = ['one', 'each', 'total'] as const
/** with_bar: bar and plates · plates: the plates, both sides · side: the plates on one side. */
const BARBELL_MODES = ['with_bar', 'plates', 'side'] as const
export const WEIGHT_MODES = [...DUMBBELL_MODES, ...BARBELL_MODES]
export type WeightMode = (typeof WEIGHT_MODES)[number]
/** Your choice for an exercise; `bar_kg` only for barbells (absent: DEFAULT_BAR_KG). */
export type WeightChoice = { exercise_id: ExerciseId; mode: WeightMode; bar_kg?: number }
const DEFAULT_BAR_KG = 20

/** What a logged weight really weighs: logged × count + plus_kg. */
export type Load = { count: number; plus_kg: number }
/** How each exercise's logged weight counts in volume. */
export type WeightCount = (exerciseId: ExerciseId) => Load
export const AS_LOGGED: Load = { count: 1, plus_kg: 0 }

/** Library dumbbell exercises done with a single dumbbell (sorted by hand). */
const ONE_DUMBBELL = new Set([
  'Concentration_Curls',
  'Goblet_Squat',
  'heel-elevated-goblet-squat',
  'One-Arm_Dumbbell_Row',
  'Dumbbell_One-Arm_Triceps_Extension', // Single Arm Dumbbell Tricep Extension
  'single-dumbbell-skullcrusher',
  'single-leg-romanian-deadlift',
  'dumbbell-glute-bridge',
  'dumbbell-hip-thrust',
  'Standing_Dumbbell_Triceps_Extension', // Dumbbell Overhead Tricep Extension: both hands
  'Dumbbell_Side_Bend',
  'dumbbell-sumo-deadlift',
  'Plie_Dumbbell_Squat', // Dumbbell Sumo Squat
  'weighted-russian-twist',
])

/**
 * The exercise's mode: your choice (when it fits the equipment), else the default; null when
 * it's neither a dumbbell nor a barbell exercise.
 */
export function weightMode(
  exercise: Pick<ExerciseSummary, 'id' | 'equipment'>,
  chosen?: WeightMode,
): WeightMode | null {
  const fits = (modes: readonly WeightMode[]) => chosen !== undefined && modes.includes(chosen)
  if (exercise.equipment === 'dumbbell') {
    return fits(DUMBBELL_MODES) ? chosen! : ONE_DUMBBELL.has(exercise.id) ? 'one' : 'each'
  }
  if (exercise.equipment === 'barbell') return fits(BARBELL_MODES) ? chosen! : 'with_bar'
  return null
}

/** What a weight logged in this mode really weighs. */
export function loadOf(mode: WeightMode | null, barKg = DEFAULT_BAR_KG): Load {
  if (mode === 'each') return { count: 2, plus_kg: 0 }
  if (mode === 'plates') return { count: 1, plus_kg: barKg }
  if (mode === 'side') return { count: 2, plus_kg: barKg }
  return AS_LOGGED
}

/** The same real weight, logged the other way (never below 0; 0.01 kg precision). */
export function convertWeight(kg: number, from: Load, to: Load): number {
  const converted = (kg * from.count + from.plus_kg - to.plus_kg) / to.count
  return Math.max(0, Math.round(converted * 100) / 100)
}

/** "kg each", "kg per side", … or just "kg": what the weight you type means. */
export const weightUnit = (mode: WeightMode | null) =>
  mode === 'each'
    ? 'kg each'
    : mode === 'total'
      ? 'kg total'
      : mode === 'plates'
        ? 'kg plates'
        : mode === 'side'
          ? 'kg per side'
          : 'kg'

/** Saves your choice; the bar's weight (barbells) stays as it was unless given. */
export async function chooseWeightMode(exerciseId: ExerciseId, mode: WeightMode, barKg?: number) {
  const before = await db.dumbbellModes.get(exerciseId)
  const bar_kg = barKg ?? before?.bar_kg
  await db.dumbbellModes.put({
    exercise_id: exerciseId,
    mode,
    ...(bar_kg !== undefined && { bar_kg }),
  })
}

/** Your logged sets of the exercise that have a weight: how many, and the latest one's weight. */
export async function loggedWeights(
  exerciseId: ExerciseId,
): Promise<{ sets: number; latest: number | null }> {
  const workouts = await db.workouts.where('exercise_ids').equals(exerciseId).sortBy('performed_on')
  const weights = workouts.flatMap((w) =>
    w.exercises
      .filter((we) => we.exercise_id === exerciseId)
      .flatMap((we) => we.sets.flatMap((s) => (s.weight_kg === null ? [] : [s.weight_kg]))),
  )
  return { sets: weights.length, latest: weights.at(-1) ?? null }
}

/**
 * After switching how an exercise is logged: rewrites the weight of every set you logged for
 * it, so it still means the same real weight (20 kg each → 40 kg total).
 */
export async function convertLoggedSets(exerciseId: ExerciseId, from: Load, to: Load) {
  await db.workouts
    .where('exercise_ids')
    .equals(exerciseId)
    .modify((w) => {
      for (const we of w.exercises) {
        if (we.exercise_id !== exerciseId) continue
        for (const s of we.sets) {
          if (s.weight_kg !== null) s.weight_kg = convertWeight(s.weight_kg, from, to)
        }
      }
    })
}

/** Your choices, live (undefined while loading). */
function useChoices(): Map<ExerciseId, WeightChoice> | undefined {
  const rows = useLiveQuery(() => db.dumbbellModes.toArray(), [])
  return useMemo(() => rows && new Map(rows.map((r) => [r.exercise_id, r])), [rows])
}

/**
 * One exercise's mode and bar weight, live; null for exercises without a choice, undefined
 * while loading.
 */
export function useWeightChoice(
  exercise: Pick<ExerciseSummary, 'id' | 'equipment'>,
): { mode: WeightMode; bar_kg: number } | null | undefined {
  const choices = useChoices()
  if (!choices) return undefined
  const chosen = choices.get(exercise.id)
  const mode = weightMode(exercise, chosen?.mode)
  return mode && { mode, bar_kg: chosen?.bar_kg ?? DEFAULT_BAR_KG }
}

/** How each exercise's weight counts in volume, live (undefined while loading). */
export function useWeightCount(): WeightCount | undefined {
  const choices = useChoices()
  const lookup = useExerciseLookup()
  return useMemo(
    () =>
      choices &&
      lookup &&
      ((id: ExerciseId) => {
        const chosen = choices.get(id)
        return loadOf(weightMode(lookup(id), chosen?.mode), chosen?.bar_kg)
      }),
    [choices, lookup],
  )
}
