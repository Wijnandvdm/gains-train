/**
 * Keeps your data in step with the exercise library when the library changes (a new app
 * version, or restoring an old backup):
 *
 * 1. An exercise you logged that is no longer in the library becomes a custom exercise with
 *    the same id, so your history, records and routine keep it.
 * 2. A custom exercise with the same name as a library exercise is merged into the library
 *    one (it gains the drawings); your data moves over to it.
 *    And an exercise kept in 1 that the library has again (same id): the custom copy goes,
 *    the library's takes over (your data already uses that id).
 * 3. New library exercises (added by an update) that look like one of your custom exercises
 *    are noted as suggestions: the Workout screen asks, and only "yes" merges them (as in 2).
 *
 * Safe to run any time: when everything is in step, it changes nothing.
 */
import { db, getStoredRoutine } from './db'
import { loadLibrary, loadRetired } from './library'
import { type MatchSuggestion, suggestMatches } from './libraryMatches'
import type { ExerciseSummary, StoredWorkout } from './types'

export async function syncWithLibrary(): Promise<{
  kept: number
  merged: number
  suggested: number
}> {
  const library = await loadLibrary()

  // Exercises kept in 1 before, now back in the library: the library's again.
  const returned = (await db.customExercises.toArray()).filter((c) => library.has(c.id))
  if (returned.length > 0) await db.customExercises.bulkDelete(returned.map((c) => c.id))

  // 1. Logged exercises that left the library → custom exercises (same id).
  const customs = new Map((await db.customExercises.toArray()).map((c) => [c.id, c]))
  const missing = [...(await usedExerciseIds())].filter(
    (id) => !library.has(id) && !customs.has(id),
  )
  let kept: ExerciseSummary[] = []
  if (missing.length > 0) {
    const retired = await loadRetired()
    kept = missing.flatMap((id) => {
      const exercise = retired.get(id)
      return exercise ? [{ ...exercise, is_custom: true, image_urls: [] }] : []
    })
    await db.customExercises.bulkPut(kept)
  }

  // 2. Custom exercises that the library now has too (same name) → the library's.
  const byName = new Map([...library.values()].map((e) => [e.name.toLowerCase(), e.id]))
  const merges = new Map<string, string>()
  for (const custom of await db.customExercises.toArray()) {
    const id = byName.get(custom.name.toLowerCase())
    if (id && id !== custom.id) merges.set(custom.id, id)
  }
  if (merges.size > 0) await renameExercises(merges)

  // 3. New library exercises that may be one of yours (not the same name): suggest them.
  const suggested = await noteNewExercises(library)

  return { kept: kept.length, merged: returned.length + merges.size, suggested }
}

/**
 * Remembers the library's exercises, and suggests the new ones that look like one of yours.
 * The first time, there's nothing to compare with: it only remembers. Returns how many new
 * suggestions it made.
 */
async function noteNewExercises(library: Map<string, ExerciseSummary>): Promise<number> {
  const seenRow = await db.kv.get('librarySeen')
  const ids = [...library.keys()]
  await db.kv.put({ key: 'librarySeen', value: ids })
  if (seenRow?.key !== 'librarySeen') return 0
  const seen = new Set(seenRow.value)
  const added = [...library.values()].filter((e) => !seen.has(e.id))
  if (added.length === 0) return 0

  const pending = await librarySuggestions()
  const asked = new Set(pending.map((s) => s.custom_id))
  const fresh = suggestMatches(
    (await db.customExercises.toArray()).filter((c) => !asked.has(c.id)),
    added,
  )
  if (fresh.length > 0) {
    await db.kv.put({ key: 'librarySuggestions', value: [...pending, ...fresh] })
  }
  return fresh.length
}

/** The suggestions still to answer (those whose exercises still exist). */
export async function librarySuggestions(): Promise<MatchSuggestion[]> {
  const row = await db.kv.get('librarySuggestions')
  return row?.key === 'librarySuggestions' ? row.value : []
}

/** Your answer: yes moves everything of yours to the library exercise; no keeps yours. */
export async function answerSuggestion(suggestion: MatchSuggestion, useIt: boolean): Promise<void> {
  if (useIt) await renameExercises(new Map([[suggestion.custom_id, suggestion.library_id]]))
  const rest = (await librarySuggestions()).filter((s) => s.custom_id !== suggestion.custom_id)
  await db.kv.put({ key: 'librarySuggestions', value: rest })
}

/**
 * Moves everything of yours (workouts, routine, preferences) from one exercise to another. One
 * of your own exercises goes away after it; a library exercise stays, without your history.
 */
export async function moveExercise(fromId: string, toId: string): Promise<void> {
  await answerSuggestion({ custom_id: fromId, library_id: toId }, true)
}

async function usedExerciseIds(): Promise<Set<string>> {
  const ids = new Set<string>()
  for (const w of await db.workouts.toArray()) w.exercise_ids.forEach((id) => ids.add(id))
  for (const day of (await getStoredRoutine())?.days ?? []) {
    day.exercises.forEach((e) => ids.add(e.exercise_id))
  }
  for (const pref of await db.restPrefs.toArray()) ids.add(pref.exercise_id)
  for (const m of await db.machineSettings.toArray()) ids.add(m.exercise_id)
  return ids
}

/** Point everything at the new ids, and drop the old custom exercises. */
async function renameExercises(renames: Map<string, string>): Promise<void> {
  const to = (id: string) => renames.get(id) ?? id
  const tables = [
    db.workouts,
    db.customExercises,
    db.restPrefs,
    db.machineSettings,
    db.dumbbellModes,
    db.sideOrders,
    db.dropSetChoices,
    db.kv,
  ]
  await db.transaction('rw', tables, async () => {
    const workouts = await db.workouts
      .where('exercise_ids')
      .anyOf([...renames.keys()])
      .distinct()
      .toArray()
    await db.workouts.bulkPut(
      workouts.map((w): StoredWorkout => {
        const exercises = w.exercises.map((we) => ({ ...we, exercise_id: to(we.exercise_id) }))
        return {
          ...w,
          exercises,
          exercise_ids: [...new Set(exercises.map((we) => we.exercise_id))],
        }
      }),
    )

    const routine = await getStoredRoutine()
    if (routine) {
      const days = routine.days.map((d) => ({
        ...d,
        exercises: d.exercises.map((e) => ({ ...e, exercise_id: to(e.exercise_id) })),
      }))
      await db.kv.put({ key: 'routine', value: { ...routine, days } })
    }

    for (const [from, target] of renames) {
      const pref = await db.restPrefs.get(from)
      if (pref && !(await db.restPrefs.get(target))) {
        await db.restPrefs.put({ ...pref, exercise_id: target })
      }
      await db.restPrefs.delete(from)
      const machine = await db.machineSettings.get(from)
      if (machine && !(await db.machineSettings.get(target))) {
        await db.machineSettings.put({ ...machine, exercise_id: target })
      }
      await db.machineSettings.delete(from)
      const mode = await db.dumbbellModes.get(from)
      if (mode && !(await db.dumbbellModes.get(target))) {
        await db.dumbbellModes.put({ ...mode, exercise_id: target })
      }
      await db.dumbbellModes.delete(from)
      const sides = await db.sideOrders.get(from)
      if (sides && !(await db.sideOrders.get(target))) {
        await db.sideOrders.put({ ...sides, exercise_id: target })
      }
      await db.sideOrders.delete(from)
      const drops = await db.dropSetChoices.get(from)
      if (drops && !(await db.dropSetChoices.get(target))) {
        await db.dropSetChoices.put({ ...drops, exercise_id: target })
      }
      await db.dropSetChoices.delete(from)
    }
    await db.customExercises.bulkDelete([...renames.keys()])
  })
}
