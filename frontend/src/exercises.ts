import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useState } from 'react'
import { db } from './data/db'
import { type ExerciseSearch, filterValues, loadLibrary, searchExercises } from './data/library'
import type { ExerciseSummary, ExerciseFilters, ExerciseId } from './data/types'

export type { ExerciseSearch }

/** The exercise library (loaded once), or an error if it couldn't be loaded. */
export function useLibrary(): {
  library?: Map<string, ExerciseSummary>
  error?: Error
  retry: () => void
} {
  const [state, setState] = useState<{ library?: Map<string, ExerciseSummary>; error?: Error }>({})
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let cancelled = false
    loadLibrary().then(
      (library) => !cancelled && setState({ library }),
      (error: Error) => !cancelled && setState({ error }),
    )
    return () => {
      cancelled = true
    }
  }, [attempt])
  return { ...state, retry: () => setAttempt((n) => n + 1) }
}

/** Library + your custom exercises, by id; undefined while loading. */
function useAllExercises() {
  const { library, error, retry } = useLibrary()
  const customs = useLiveQuery(() => db.customExercises.toArray(), [])
  const all = useMemo(
    () =>
      library && customs
        ? new Map([...library, ...customs.map((c) => [c.id, c] as const)])
        : undefined,
    [library, customs],
  )
  return { exercises: all, error, retry }
}

const UNKNOWN: Omit<ExerciseSummary, 'id'> = {
  name: 'Unknown exercise',
  equipment: null,
  category: null,
  level: null,
  mechanic: null,
  force: null,
  is_custom: false,
  primary_muscles: [],
  secondary_muscles: [],
  image_urls: [],
}

type ExerciseLookup = (id: ExerciseId) => ExerciseSummary

/** id → exercise (never throws: an unknown id gets a placeholder); undefined while loading. */
export function useExerciseLookup(): ExerciseLookup | undefined {
  const { exercises } = useAllExercises()
  return useMemo(
    () =>
      exercises &&
      ((id: ExerciseId) => {
        const e = exercises.get(id)
        return e ?? { ...UNKNOWN, id }
      }),
    [exercises],
  )
}

/**
 * Search results (all of them; screens show them a page at a time): the exercises you've done
 * before first, then the others, each in the search's own order (A–Z, or best match first).
 * `done` says which are which, for the headings (see sectionTitle).
 */
export function useExerciseSearch(search: ExerciseSearch) {
  const { exercises, error, retry } = useAllExercises()
  const { q, muscle, equipment } = search
  // Every exercise that's in one of your workouts.
  const doneIds = useLiveQuery(() => db.workouts.orderBy('exercise_ids').uniqueKeys(), [])
  const done = useMemo(() => new Set(doneIds as string[] | undefined), [doneIds])
  const data = useMemo(() => {
    if (!exercises || !doneIds) return undefined
    const found = searchExercises(exercises.values(), { q, muscle, equipment })
    return [...found.filter((e) => done.has(e.id)), ...found.filter((e) => !done.has(e.id))]
  }, [exercises, doneIds, done, q, muscle, equipment])
  return { data, done, isPending: !data && !error, isError: Boolean(error), retry }
}

/**
 * The heading above the exercise at `index` in a list from useExerciseSearch, or null: "Done
 * before" above the first one you've done, "Other exercises" where the rest starts.
 */
export function sectionTitle(
  list: ExerciseSummary[],
  index: number,
  done: ReadonlySet<string>,
): string | null {
  const here = done.has(list[index]!.id)
  if (index === 0) return here ? 'Done before' : null
  return !here && done.has(list[index - 1]!.id) ? 'Other exercises' : null
}

export function useExerciseFilters(): { data: ExerciseFilters | undefined } {
  const { exercises } = useAllExercises()
  return { data: useMemo(() => exercises && filterValues(exercises.values()), [exercises]) }
}

/** One exercise; data is null when it doesn't exist. */
export function useExercise(id: ExerciseId) {
  const { exercises, error, retry } = useAllExercises()
  const data = exercises ? (exercises.get(id) ?? null) : undefined
  return { data, isPending: data === undefined && !error, isError: Boolean(error), retry }
}
