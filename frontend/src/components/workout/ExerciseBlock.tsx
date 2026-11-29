import type { ReactNode } from 'react'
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

type Props = {
  workoutId: string
  workoutExercise: WorkoutExercise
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
        <button
          type="button"
          onClick={remove}
          className="rounded-md px-2 py-1 text-sm text-neutral-500 hover:text-error-600 dark:hover:text-error-400"
        >
          Remove
        </button>
      </header>

      {sets.length > 0 && (
        <div>
          <div className="grid grid-cols-[1.75rem_1fr_4rem_3rem_2.25rem_1.5rem_1.25rem] gap-1 px-1 text-xs font-medium text-neutral-500 uppercase">
            <span className="text-center">Set</span>
            <span>Previous</span>
            <span className="text-center">{unit}</span>
            <span className="text-center">Reps</span>
            <span />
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
                exerciseName={exercise.name}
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
