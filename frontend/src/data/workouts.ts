/**
 * Workouts on the device: the old API's workout endpoints, as functions on IndexedDB.
 * Each workout is one document with its exercises and sets nested inside.
 */
import { uuid } from '../lib/uuid'
import { AS_LOGGED, type WeightCount } from './weightModes'
import { db } from './db'
import { relink } from './supersets'
import type {
  ExerciseId,
  ExerciseSession,
  ExerciseSummary,
  WorkoutSet,
  StoredWorkout,
  WorkoutDetail,
  WorkoutSummary,
} from './types'

export class WorkoutError extends Error {}

// --- Reading ------------------------------------------------------------------------------

/** Most recent first; imported workouts have no start time, so the date decides first. */
export function newestFirst(a: StoredWorkout, b: StoredWorkout): number {
  return (
    b.performed_on.localeCompare(a.performed_on) ||
    (b.started_at ?? '').localeCompare(a.started_at ?? '') ||
    b.id.localeCompare(a.id)
  )
}

export async function getWorkout(id: string): Promise<StoredWorkout | undefined> {
  return db.workouts.get(id)
}

export async function activeWorkout(): Promise<StoredWorkout | undefined> {
  return db.workouts.where('status').equals('in_progress').first()
}

/** Workouts between two dates (inclusive, either may be open), newest first. */
export async function workoutsBetween(from?: string, to?: string): Promise<StoredWorkout[]> {
  const rows = await db.workouts
    .where('performed_on')
    .between(from ?? '0000-00-00', to ?? '9999-99-99', true, true)
    .toArray()
  return rows.sort(newestFirst)
}

/**
 * Your previous finished sessions of an exercise, newest first (for "last time"), however long
 * ago (or before a day). Only sessions where you did it: a routine workout also holds the
 * exercises you skipped. Their sets are the ones really done, warm-ups included (not rows you
 * never ticked off).
 */
export async function exerciseSessions(
  exerciseId: ExerciseId,
  limit = 1,
  before = '9999-99-99',
): Promise<ExerciseSession[]> {
  const workouts = (await db.workouts.where('exercise_ids').equals(exerciseId).toArray())
    .filter((w) => w.status === 'completed' && w.performed_on < before)
    .sort(newestFirst)
  const sessions: ExerciseSession[] = []
  for (const w of workouts) {
    // Normally once per workout; if an exercise was done twice, the later entry first.
    for (const we of [...w.exercises].reverse()) {
      if (we.exercise_id !== exerciseId) continue
      if (!we.sets.some((s) => isPerformed(s, w))) continue
      sessions.push({
        workout_id: w.id,
        performed_on: w.performed_on,
        sets: we.sets.filter((s) => isPerformed({ ...s, is_warmup: false }, w)),
        notes: we.notes,
      })
      if (sessions.length === limit) return sessions
    }
  }
  return sessions
}

// --- Turning stored workouts into what the screens show -----------------------------------

type ExerciseLookup = (id: ExerciseId) => ExerciseSummary

/**
 * A set that was actually done: weight and reps, not a warm-up, and ticked off (imported
 * workouts have no tick timestamps, but every set in them was done).
 */
/** A new set row: a work set, empty and not ticked off, unless `fields` say otherwise. */
export function newSet(
  workoutExerciseId: string,
  position: number,
  fields: Partial<
    Pick<WorkoutSet, 'weight_kg' | 'reps' | 'notes' | 'completed_at' | 'side' | 'is_drop'>
  > = {},
): WorkoutSet {
  return {
    id: uuid(),
    workout_exercise_id: workoutExerciseId,
    position,
    weight_kg: null,
    reps: null,
    is_warmup: false,
    notes: null,
    completed_at: null,
    ...fields,
  }
}

/**
 * Sets to fill in for an exercise done on a past day: those of the time before it (to correct),
 * or `count` empty ones when there's none.
 */
export async function setsFromTimeBefore(
  exerciseId: ExerciseId,
  workoutExerciseId: string,
  day: string,
  count = 1,
): Promise<WorkoutSet[]> {
  const [last] = await exerciseSessions(exerciseId, 1, day)
  if (!last) return Array.from({ length: count }, (_, i) => newSet(workoutExerciseId, i + 1))
  return last.sets.map((s, i) => ({
    ...newSet(workoutExerciseId, i + 1, {
      weight_kg: s.weight_kg,
      reps: s.reps,
      side: s.side,
      ...(s.is_drop && { is_drop: true }),
    }),
    is_warmup: s.is_warmup,
  }))
}

export function isPerformed(set: WorkoutSet, workout: Pick<StoredWorkout, 'import_key'>): boolean {
  return (
    set.weight_kg !== null &&
    set.reps !== null &&
    !set.is_warmup &&
    (set.completed_at !== null || workout.import_key !== null)
  )
}

export function hydrate(w: StoredWorkout, lookup: ExerciseLookup): WorkoutDetail {
  const { exercise_ids: _, import_key: __, ...rest } = w
  return {
    ...rest,
    exercises: w.exercises.map(({ exercise_id, ...we }) => ({
      ...we,
      exercise: lookup(exercise_id),
    })),
  }
}

export function summarize(
  w: StoredWorkout,
  lookup: ExerciseLookup,
  count: WeightCount = () => AS_LOGGED,
): WorkoutSummary {
  const done = w.exercises.flatMap((we) =>
    we.sets.filter((s) => isPerformed(s, w)).map((s) => ({ ...s, ...count(we.exercise_id) })),
  )
  return {
    id: w.id,
    name: w.name,
    routine_day_id: w.routine_day_id,
    performed_on: w.performed_on,
    status: w.status,
    started_at: w.started_at,
    ended_at: w.ended_at,
    exercise_names: w.exercises.map((we) => lookup(we.exercise_id).name),
    set_count: done.length,
    volume_kg: done.reduce((sum, s) => sum + (s.weight_kg! * s.count + s.plus_kg) * s.reps!, 0),
  }
}

// --- Writing ------------------------------------------------------------------------------

/** Apply a change to one workout (keeping its derived fields in step). */
async function modify(workoutId: string, change: (w: StoredWorkout) => void): Promise<void> {
  await db.transaction('rw', db.workouts, async () => {
    const workout = await db.workouts.get(workoutId)
    if (!workout) throw new WorkoutError('Workout not found')
    const before = [...workout.exercises]
    change(workout)
    // An exercise moved, added or taken out leaves the supersets around it.
    workout.exercises = relink(before, workout.exercises, (we) => we.id)
    workout.exercises.forEach((we, i) => (we.position = i + 1))
    workout.exercise_ids = [...new Set(workout.exercises.map((we) => we.exercise_id))]
    await db.workouts.put(workout)
  })
}

export async function startWorkout(options: {
  id?: string
  name: string | null
  performed_on: string
  started_at: string
  routine_day_id: string | null
}): Promise<string> {
  const id = options.id ?? uuid()
  await db.transaction('rw', db.workouts, async () => {
    if (await activeWorkout()) throw new WorkoutError('Another workout is already in progress')
    await db.workouts.add({
      id,
      name: options.name,
      routine_day_id: options.routine_day_id,
      performed_on: options.performed_on,
      status: 'in_progress',
      started_at: options.started_at,
      ended_at: null,
      notes: null,
      import_key: null,
      exercises: [],
      exercise_ids: [],
    })
  })
  return id
}

export async function addExercise(
  workoutId: string,
  exerciseId: ExerciseId,
  /** `superset`: in a superset with the exercise above (as in the routine day it comes from). */
  { superset = false }: { superset?: boolean } = {},
): Promise<string> {
  const workoutExerciseId = uuid()
  await modify(workoutId, (w) => {
    w.exercises.push({
      id: workoutExerciseId,
      exercise_id: exerciseId,
      position: w.exercises.length + 1,
      notes: null,
      sets: [],
      ...(superset && w.exercises.length > 0 && { superset: true }),
    })
  })
  return workoutExerciseId
}

/** Link an exercise to the one above it in a superset, or take it out. */
export async function linkExercise(
  workoutId: string,
  workoutExerciseId: string,
  superset: boolean,
): Promise<void> {
  await modify(workoutId, (w) => {
    const we = w.exercises.find((e) => e.id === workoutExerciseId)
    if (!we) throw new WorkoutError('Exercise not found in this workout')
    we.superset = superset
  })
}

export async function removeExercise(workoutId: string, workoutExerciseId: string): Promise<void> {
  await modify(workoutId, (w) => {
    w.exercises = w.exercises.filter((we) => we.id !== workoutExerciseId)
  })
}

/** Move an exercise to another place in the workout (0 = first); the rest shift around it. */
export async function moveExercise(
  workoutId: string,
  workoutExerciseId: string,
  toIndex: number,
): Promise<void> {
  await modify(workoutId, (w) => {
    const from = w.exercises.findIndex((we) => we.id === workoutExerciseId)
    if (from < 0) throw new WorkoutError('Exercise not found in this workout')
    const [moved] = w.exercises.splice(from, 1)
    w.exercises.splice(Math.max(0, Math.min(toIndex, w.exercises.length)), 0, moved!)
  })
}

/** Create or replace a set (matched by id). */
export async function saveSet(workoutId: string, set: WorkoutSet): Promise<void> {
  await modify(workoutId, (w) => {
    const we = w.exercises.find((e) => e.id === set.workout_exercise_id)
    if (!we) throw new WorkoutError('Exercise not found in this workout')
    we.sets = [...we.sets.filter((s) => s.id !== set.id), set].sort(
      (a, b) => a.position - b.position,
    )
  })
}

/** A drop set, right after the set it drops from (or that set's last drop): sets renumbered. */
export async function addDropSet(workoutId: string, afterSetId: string, drop: WorkoutSet) {
  await modify(workoutId, (w) => {
    const we = w.exercises.find((e) => e.id === drop.workout_exercise_id)
    const at = we?.sets.findIndex((s) => s.id === afterSetId) ?? -1
    if (!we || at < 0) throw new WorkoutError('Set not found in this workout')
    we.sets.splice(at + 1, 0, { ...drop, is_drop: true })
    we.sets.forEach((s, i) => (s.position = i + 1))
  })
}

export async function deleteSet(workoutId: string, setId: string): Promise<void> {
  await modify(workoutId, (w) => {
    for (const we of w.exercises) we.sets = we.sets.filter((s) => s.id !== setId)
  })
}

/**
 * Change a workout's sets afterwards, all at once: per exercise (by its id in the workout),
 * the sets as they should be, in order. Every set kept counts as done: one that was never
 * ticked off gets the workout's end time.
 */
export async function editSets(
  workoutId: string,
  sets: Map<string, WorkoutSet[]>,
  /** The notes as they should be: on the day, and per exercise (by its id in the workout). */
  notes?: { day: string | null; exercises: Map<string, string | null> },
  /**
   * The exercises as edited, in their new order: the new ones among them (with a set in `sets`)
   * are added.
   */
  exercises: { id: string; exercise_id: ExerciseId }[] = [],
): Promise<void> {
  await modify(workoutId, (w) => {
    // Sets ticked off now count as done when the workout ended (or, without times, that day).
    const done = w.ended_at ?? new Date(`${w.performed_on}T12:00:00`).toISOString()
    if (notes) w.notes = notes.day
    for (const { id, exercise_id } of exercises) {
      if (sets.get(id)?.length && !w.exercises.some((we) => we.id === id)) {
        w.exercises.push({ id, exercise_id, position: 0, notes: null, sets: [] })
      }
    }
    const order = exercises.map((e) => e.id)
    if (order.length > 0) w.exercises.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id))
    for (const we of w.exercises) {
      if (notes?.exercises.has(we.id)) we.notes = notes.exercises.get(we.id) ?? null
      const edited = sets.get(we.id)
      if (!edited) continue
      we.sets = edited.map((s, i) => ({
        ...s,
        workout_exercise_id: we.id,
        position: i + 1,
        completed_at: s.completed_at ?? done,
      }))
    }
  })
}

/**
 * A workout you did but didn't log, added afterwards from memory: finished, on that day,
 * without times. Its exercises, sets and notes as in editSets.
 */
export async function addPastWorkout(
  workout: Pick<StoredWorkout, 'id' | 'name' | 'performed_on' | 'routine_day_id'>,
  sets: Map<string, WorkoutSet[]>,
  notes: { day: string | null; exercises: Map<string, string | null> },
  exercises: { id: string; exercise_id: ExerciseId }[],
): Promise<void> {
  await db.transaction('rw', db.workouts, async () => {
    await db.workouts.add({
      ...workout,
      status: 'completed',
      started_at: null,
      ended_at: null,
      notes: null,
      import_key: null,
      exercises: [],
      exercise_ids: [],
    })
    await editSets(workout.id, sets, notes, exercises)
  })
}

/** The note on one exercise of a workout (null: none). */
export async function setExerciseNote(
  workoutId: string,
  workoutExerciseId: string,
  note: string | null,
): Promise<void> {
  await modify(workoutId, (w) => {
    const we = w.exercises.find((e) => e.id === workoutExerciseId)
    if (we) we.notes = note
  })
}

export async function finishWorkout(workoutId: string, endedAt = new Date().toISOString()) {
  await modify(workoutId, (w) => {
    if (w.status === 'in_progress') {
      w.status = 'completed'
      w.ended_at = endedAt
    }
  })
}

/** A workout with no set ticked off for this long (or no start, before the first) finishes itself. */
const IDLE_MINUTES = 30

/**
 * Finishes the workout in progress when it's been idle for IDLE_MINUTES: you forgot to tap
 * Finish. It finishes at its last set, not now, so its time stays what you trained; with no set
 * ticked off at all there's nothing to keep, so it's discarded.
 */
export async function finishIdleWorkout(now = Date.now()): Promise<void> {
  const w = await activeWorkout()
  if (!w?.started_at) return
  const sets = w.exercises
    .flatMap((we) => we.sets.map((s) => s.completed_at))
    .filter((t) => t !== null)
    .map((t) => Date.parse(t))
  const last = Math.max(Date.parse(w.started_at), ...sets)
  if (now - last < IDLE_MINUTES * 60_000) return
  if (sets.length === 0) await deleteWorkout(w.id)
  else await finishWorkout(w.id, new Date(Math.max(...sets)).toISOString())
}

export async function updateWorkout(
  workoutId: string,
  patch: Partial<Pick<StoredWorkout, 'name' | 'notes' | 'performed_on'>>,
): Promise<void> {
  await modify(workoutId, (w) => Object.assign(w, patch))
}

export async function deleteWorkout(workoutId: string): Promise<void> {
  await db.workouts.delete(workoutId)
}
