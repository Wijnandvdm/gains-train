import { type ReactNode, useState } from 'react'
import { Link } from 'react-router-dom'
import type { ExerciseSummary, WorkoutExercise } from '../../data/types'
import { formatDay } from '../../lib/format'
import { newSet } from '../../data/workouts'
import { useLastTime, useWorkoutActions } from '../../workout/hooks'
import { prsForSets } from '../../workout/prs'
import { matchPrevious, setLabels } from '../../workout/sets'
import { useExerciseStats } from '../../stats'
import { useDumbbellMode, weightUnit } from '../../data/dumbbells'
import { ExerciseThumb } from '../ExerciseImage'
import { RestPicker } from './RestPicker'
import { SetRow } from './SetRow'
import { NoteIconButton, NoteSheet } from './SetNote'
import { dayAndExercise, EXERCISE } from '../../workout/noteTargets'

type Props = {
  workoutId: string
  workoutExercise: WorkoutExercise
  /** The note on the whole day: the 💬 can write that one too. */
  dayNote: string | null
  /** Starts the rest timer for this exercise. */
  onSetCompleted: (exercise: ExerciseSummary) => void
  /** After the exercise was removed from the workout. */
  onRemoved?: () => void
  /** The ≡ to drag the card by, when the cards can be reordered. */
  dragHandle?: ReactNode
}

export function ExerciseBlock({
  workoutId,
  workoutExercise,
  dayNote,
  onSetCompleted,
  onRemoved,
  dragHandle,
}: Props) {
  const { exercise, sets } = workoutExercise
  const actions = useWorkoutActions()
  const lastTime = useLastTime(exercise.id).data
  const labels = setLabels(sets)
  const unit = weightUnit(useDumbbellMode(exercise) ?? null)
  const previous = matchPrevious(sets, lastTime?.sets ?? [])
  // The note sheet, and what it opens on (the exercise, or a set whose note was tapped).
  const [writing, setWriting] = useState<string | null>(null)
  const hasNotes = !!workoutExercise.notes || sets.some((s) => s.notes)
  const prs = prsForSets(sets, useExerciseStats(exercise.id).data?.records ?? null)

  function addSet() {
    // Start from the row above (same weight is the common case); else leave it to the hints.
    const last = sets.at(-1)
    actions.saveSet(
      workoutId,
      newSet(workoutExercise.id, (last?.position ?? 0) + 1, {
        weight_kg: last?.weight_kg ?? null,
        reps: last?.reps ?? null,
      }),
    )
  }

  function remove() {
    const logged = sets.filter((s) => s.completed_at).length
    if (logged && !window.confirm(`Remove ${exercise.name} and its ${logged} logged sets?`)) return
    void actions.removeExercise(workoutId, workoutExercise.id).then(onRemoved)
  }

  return (
    <section className="card flex flex-col gap-2 p-3" aria-label={exercise.name}>
      <header className="flex items-center gap-3">
        {dragHandle}
        <ExerciseThumb exercise={exercise} />
        <div className="min-w-0 flex-1">
          <Link to={`/exercises/${exercise.id}`} className="block truncate font-semibold">
            {exercise.name}
          </Link>
          <p className="truncate text-sm text-neutral-500">
            {lastTime ? `Last time: ${formatDay(lastTime.performed_on)}` : 'First time'}
          </p>
          <RestPicker exercise={exercise} />
        </div>
        <NoteIconButton
          label={`${hasNotes ? 'Notes' : 'Add a note'} on ${exercise.name}`}
          filled={hasNotes}
          onClick={() => setWriting(EXERCISE)}
          className="p-1.5"
        />
        <button
          type="button"
          onClick={remove}
          className="rounded-md px-2 py-1 text-sm text-neutral-500 hover:text-error-600 dark:hover:text-error-400"
        >
          Remove
        </button>
      </header>
      {workoutExercise.notes && (
        <button
          type="button"
          aria-label={`Note on ${exercise.name}: ${workoutExercise.notes}`}
          onClick={() => setWriting(EXERCISE)}
          className="-mt-1 text-left text-sm text-neutral-500 italic"
        >
          {workoutExercise.notes}
        </button>
      )}
      {writing && (
        <NoteSheet
          targets={[
            ...dayAndExercise(
              exercise.name,
              { note: dayNote, onChange: (note) => void actions.setDayNote(workoutId, note) },
              {
                note: workoutExercise.notes,
                onChange: (note) =>
                  void actions.setExerciseNote(workoutId, workoutExercise.id, note),
              },
            ),
            ...sets.map((set, i) => ({
              id: set.id,
              label: `Set ${labels[i]}`,
              what: `set ${labels[i]} · ${exercise.name}`,
              note: set.notes,
              onChange: (notes: string | null) =>
                void actions.saveSet(workoutId, { ...set, notes }),
            })),
          ]}
          initial={writing}
          onClose={() => setWriting(null)}
        />
      )}

      {sets.length > 0 && (
        <div>
          <div className="grid grid-cols-[2.25rem_1fr_4.5rem_3.5rem_2.5rem_1.75rem] gap-1.5 px-1 text-xs font-medium text-neutral-500 uppercase">
            <span className="text-center">Set</span>
            <span>Previous</span>
            <span className="text-center">{unit}</span>
            <span className="text-center">Reps</span>
            <span />
            <span />
          </div>
          <ol className="flex flex-col">
            {sets.map((set, i) => (
              <SetRow
                key={set.id}
                set={set}
                label={labels[i]!}
                previous={previous[i]}
                prs={prs[i]!}
                onNote={() => setWriting(set.id)}
                onSave={(next) => actions.saveSet(workoutId, next)}
                onDelete={() => actions.deleteSet(workoutId, set)}
                onCompleted={() => onSetCompleted(exercise)}
              />
            ))}
          </ol>
        </div>
      )}

      <button type="button" onClick={addSet} className="btn w-full">
        + Add set
      </button>
    </section>
  )
}
