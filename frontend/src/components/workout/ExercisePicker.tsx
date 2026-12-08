import { useEffect, useMemo, useRef, useState } from 'react'
import { createCustomExercise } from '../../data/customExercises'
import type { ExerciseSummary } from '../../data/types'
import { sectionTitle, useExerciseSearch } from '../../exercises'
import { usePaged } from '../../lib/usePaged'
import { CustomExerciseForm } from '../CustomExerciseForm'
import { ExerciseThumb } from '../ExerciseImage'
import { SearchIcon } from '../icons'
import { Spinner } from '../Spinner'

/**
 * Full-screen sheet to search for an exercise and add it to the workout. Not in the library?
 * The last row makes it as your own exercise, named as you searched, and adds it.
 * With `moveFrom` (an exercise's id) it's for moving that exercise's history to another one: the
 * list leaves that exercise out, and there's no row to make a new one.
 */
export function ExercisePicker({
  onPick,
  onClose,
  label = 'Add exercise',
  moveFrom,
}: {
  onPick: (exercise: ExerciseSummary) => void
  onClose: () => void
  label?: string
  moveFrom?: string
}) {
  const [text, setText] = useState('')
  const [query, setQuery] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const [creating, setCreating] = useState<string | null>(null)

  useEffect(() => {
    const timer = setTimeout(() => setQuery(text.trim()), 250)
    return () => clearTimeout(timer)
  }, [text])

  useEffect(() => {
    inputRef.current?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const results = useExerciseSearch({ q: query || undefined })
  // Memoised: usePaged starts over when it gets a new list.
  const listed = useMemo(
    () => (moveFrom ? results.data?.filter((e) => e.id !== moveFrom) : results.data),
    [moveFrom, results.data],
  )
  const { visible: exercises, hasMore, showMore } = usePaged(listed)
  const create = query && !moveFrom && (
    <button
      type="button"
      onClick={() => setCreating(query)}
      className="card flex w-full items-center gap-3 border-dashed p-3 text-left font-medium text-train-700 transition hover:border-train-500 dark:text-train-500"
    >
      + Create “{query}”
    </button>
  )

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={label}
      className="fixed inset-0 z-30 flex flex-col bg-neutral-50 dark:bg-neutral-950"
    >
      <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-3 overflow-hidden p-4 pt-[calc(1rem+env(safe-area-inset-top))] pb-0">
        <div className="flex items-center gap-2">
          <label className="relative block flex-1">
            <span className="sr-only">Search exercises</span>
            <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-neutral-400">
              <SearchIcon />
            </span>
            <input
              ref={inputRef}
              type="search"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Search exercises"
              className="input pl-10"
              enterKeyHint="search"
              autoComplete="off"
            />
          </label>
          <button type="button" onClick={onClose} className="btn">
            Cancel
          </button>
        </div>

        <div className="-mx-4 flex-1 overflow-y-auto px-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          {creating !== null ? (
            <CustomExerciseForm
              title="New exercise"
              initial={{ name: creating, muscle: null }}
              submitLabel="Create and add"
              onSave={createCustomExercise}
              onSaved={onPick}
              onCancel={() => setCreating(null)}
            />
          ) : results.isPending ? (
            <Spinner />
          ) : results.isError ? (
            <p className="py-8 text-center text-neutral-500">
              Couldn't load the exercise library.{' '}
              <button type="button" className="underline" onClick={results.retry}>
                Try again
              </button>
            </p>
          ) : exercises.length === 0 ? (
            <div className="flex flex-col gap-2">
              <p className="py-6 text-center text-neutral-500">No exercises found.</p>
              {create}
            </div>
          ) : (
            <ul className="flex flex-col gap-2">
              {exercises.map((exercise, i) => (
                <li key={exercise.id}>
                  <SectionTitle title={sectionTitle(exercises, i, results.done)} />
                  <button
                    type="button"
                    onClick={() => onPick(exercise)}
                    className="card flex w-full items-center gap-3 p-2 text-left transition hover:border-train-500"
                  >
                    <ExerciseThumb exercise={exercise} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{exercise.name}</span>
                      <span className="block truncate text-sm text-neutral-500 capitalize">
                        {[exercise.primary_muscles.join(', '), exercise.equipment]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
              {hasMore && (
                <li className="flex justify-center">
                  <button type="button" className="btn" onClick={showMore}>
                    Load more
                  </button>
                </li>
              )}
              {create && <li>{create}</li>}
            </ul>
          )}
        </div>
      </div>
    </div>
  )
}

function SectionTitle({ title }: { title: string | null }) {
  if (!title) return null
  return (
    <h2 className="mt-1 mb-2 text-xs font-semibold tracking-wide text-neutral-500 uppercase">
      {title}
    </h2>
  )
}
