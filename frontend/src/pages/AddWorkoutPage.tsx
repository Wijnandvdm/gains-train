import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { getStoredRoutine } from '../data/db'
import type { StoredRoutine, StoredWorkout, WorkoutDetail } from '../data/types'
import { addPastWorkout, hydrate, setsFromTimeBefore } from '../data/workouts'
import { BackIcon } from '../components/icons'
import { ErrorMessage } from '../components/ErrorMessage'
import { Spinner } from '../components/Spinner'
import { useExerciseLookup } from '../exercises'
import { formatDay, localDateString } from '../lib/format'
import { useAction } from '../lib/useAction'
import { uuid } from '../lib/uuid'
import { EditSets } from './WorkoutDetailPage'

/**
 * A workout you did but didn't log, added from memory (from a day in History): pick the routine
 * day you did (or start empty), then correct the sets. Nothing is saved until "Save workout".
 */
export function AddWorkoutPage() {
  const day = useParams().day ?? ''
  const navigate = useNavigate()
  const cameFromApp = useLocation().key !== 'default'
  const routine = useLiveQuery(async () => (await getStoredRoutine()) ?? null, [])
  const lookup = useExerciseLookup()
  const [draft, setDraft] = useState<WorkoutDetail | null>(null)

  // Back to the day in History.
  const back = () =>
    cameFromApp
      ? navigate(-1)
      : navigate(`/history?month=${day.slice(0, 7)}&day=${day}`, { replace: true })

  const choose = useAction(async (routineDay: StoredRoutine['days'][number] | null) => {
    const exercises = await Promise.all(
      (routineDay?.exercises ?? []).map(async ({ exercise_id, sets }, i) => {
        const id = uuid()
        const filled = await setsFromTimeBefore(exercise_id, id, day, sets)
        return { id, exercise_id, position: i + 1, notes: null, sets: filled }
      }),
    )
    const stored: StoredWorkout = {
      id: uuid(),
      name: routineDay?.name ?? null,
      routine_day_id: routineDay?.id ?? null,
      performed_on: day,
      status: 'completed',
      started_at: null,
      ended_at: null,
      notes: null,
      import_key: null,
      exercises,
      exercise_ids: exercises.map((e) => e.exercise_id),
    }
    setDraft(hydrate(stored, lookup!))
  })

  const valid = /^\d{4}-\d{2}-\d{2}$/.test(day) && day <= localDateString()

  return (
    <section className="flex flex-col gap-4">
      <button type="button" onClick={back} className="back-link">
        <BackIcon />
        Back
      </button>
      <header>
        <h1 className="text-2xl font-bold">{draft?.name ?? 'Add a workout'}</h1>
        {valid && <p className="text-neutral-500">{formatDay(day)}</p>}
      </header>
      {!valid ? (
        <p className="py-8 text-center">You can only add a workout on a day that has been.</p>
      ) : draft ? (
        <EditSets
          workout={draft}
          isNew
          onDone={back}
          save={(sets, notes, exercises) =>
            addPastWorkout(
              {
                id: draft.id,
                name: draft.name,
                performed_on: day,
                routine_day_id: draft.routine_day_id,
              },
              sets,
              notes,
              exercises,
            )
          }
        />
      ) : routine === undefined || !lookup ? (
        <Spinner />
      ) : (
        <div className="flex flex-col gap-2">
          <h2 className="font-semibold">Which workout did you do?</h2>
          {routine?.days.map((routineDay) => (
            <button
              key={routineDay.id}
              type="button"
              className="card p-3 text-left font-medium"
              onClick={() => void choose.run(routineDay).catch(() => {})}
              disabled={choose.isPending}
            >
              {routineDay.name}
            </button>
          ))}
          <button
            type="button"
            className="card border-dashed p-3 text-left font-medium"
            onClick={() => void choose.run(null).catch(() => {})}
            disabled={choose.isPending}
          >
            Empty: add the exercises yourself
          </button>
          <ErrorMessage error={choose.error} prefix="Couldn't start it:" />
        </div>
      )}
    </section>
  )
}
