import { useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import type { ExerciseSummary, WorkoutDetail, WorkoutExercise, WorkoutSet } from '../data/types'
import { newSet, setsFromTimeBefore } from '../data/workouts'
import { ExercisePicker } from '../components/workout/ExercisePicker'
import { SortableExercises } from '../components/workout/SortableExercises'
import { uuid } from '../lib/uuid'
import { NoteIconButton, NoteSheet } from '../components/workout/SetNote'
import { DAY, dayAndExercise, EXERCISE, type NoteTarget } from '../workout/noteTargets'
import { ExerciseThumb } from '../components/ExerciseImage'
import { PrBadge } from '../components/workout/PrBadge'
import { WorkoutStamps } from '../components/Passport'
import { BackIcon } from '../components/icons'
import { Spinner } from '../components/Spinner'
import {
  formatDay,
  formatDuration,
  formatSet,
  formatTimeOfDay,
  parseReps,
  parseWeight,
  weightInputText,
} from '../lib/format'
import { useAction } from '../lib/useAction'
import { deleteWorkout, editSets, useHistoryPrs, useWorkout } from '../workout/hooks'
import { setLabels } from '../workout/sets'
import { ErrorMessage } from '../components/ErrorMessage'

/** A finished workout: to look back on, and to correct afterwards (Edit). */
export function WorkoutDetailPage() {
  const id = useParams().workoutId!
  const { data: workout, isPending } = useWorkout(id)
  const navigate = useNavigate()
  const cameFromApp = useLocation().key !== 'default'

  return (
    <section className="flex flex-col gap-4">
      <Link
        // Back to exactly where you came from (the calendar day); the href is for when
        // this page was opened directly.
        onClick={(e) => {
          if (cameFromApp) {
            e.preventDefault()
            navigate(-1)
          }
        }}
        to={
          workout
            ? `/history?month=${workout.performed_on.slice(0, 7)}&day=${workout.performed_on}`
            : '/history'
        }
        className="back-link"
      >
        <BackIcon />
        {/* Back to where you came from (History, or an exercise's progress); else History. */}
        {cameFromApp ? 'Back' : 'History'}
      </Link>
      {isPending ? (
        <Spinner />
      ) : !workout ? (
        <p className="py-8 text-center">This workout doesn't exist (anymore).</p>
      ) : (
        <Workout workout={workout} />
      )}
    </section>
  )
}

function Workout({ workout }: { workout: WorkoutDetail }) {
  const prs = useHistoryPrs()?.get(workout.id) // the PRs you set in it, as you saw them then
  const navigate = useNavigate()
  const remove = useAction(deleteWorkout)
  const [editing, setEditing] = useState(false)

  function onDelete() {
    if (!window.confirm('Delete this workout? This can’t be undone.')) return
    remove.run(workout.id).then(
      () => navigate('/history', { replace: true }),
      () => {},
    )
  }

  return (
    <article className="flex flex-col gap-4">
      <header>
        <div className="flex items-start justify-between gap-2">
          <h1 className="text-2xl font-bold">{workout.name ?? 'Workout'}</h1>
          {!editing && workout.status === 'completed' && (
            <button type="button" className="btn py-1" onClick={() => setEditing(true)}>
              Edit
            </button>
          )}
        </div>
        <p className="text-neutral-500">{formatDay(workout.performed_on)}</p>
        {workout.started_at && workout.ended_at && (
          // How long it took (workouts imported without times don't know).
          <p className="text-sm text-neutral-500 tabular-nums">
            {formatTimeOfDay(workout.started_at)}–{formatTimeOfDay(workout.ended_at)} ·{' '}
            {formatDuration(Date.parse(workout.ended_at) - Date.parse(workout.started_at))}
          </p>
        )}
        {workout.notes && !editing && (
          <p className="mt-2 whitespace-pre-line text-neutral-700 dark:text-neutral-300">
            {workout.notes}
          </p>
        )}
      </header>

      {editing ? (
        <EditSets workout={workout} onDone={() => setEditing(false)} />
      ) : (
        <>
          {workout.exercises.map((we) => {
            const labels = setLabels(we.sets)
            return (
              <section
                key={we.id}
                className="card flex flex-col gap-2 p-3"
                aria-label={we.exercise.name}
              >
                <Link to={`/exercises/${we.exercise.id}`} className="flex items-center gap-3">
                  <ExerciseThumb exercise={we.exercise} />
                  <span className="font-semibold">{we.exercise.name}</span>
                </Link>
                {we.notes && <p className="text-sm text-neutral-500 italic">{we.notes}</p>}
                <ol className="flex flex-col gap-1">
                  {we.sets.map((set, i) => (
                    <li key={set.id} className="flex items-baseline gap-3 text-sm">
                      <span
                        className={`w-6 text-center font-semibold ${set.is_warmup ? 'text-ticket-900 dark:text-ticket-400' : 'text-neutral-500'}`}
                      >
                        {labels[i]}
                      </span>
                      <span className="tabular-nums">{formatSet(set.weight_kg, set.reps)}</span>
                      {prs?.has(set.id) && <PrBadge prs={prs.get(set.id)!} />}
                      {set.notes && <span className="text-neutral-500 italic">{set.notes}</span>}
                    </li>
                  ))}
                </ol>
              </section>
            )
          })}

          {workout.status === 'completed' && <WorkoutStamps workoutId={workout.id} />}

          <button
            type="button"
            className="btn mx-auto text-error-600 dark:text-error-400"
            onClick={onDelete}
            disabled={remove.isPending}
          >
            Delete workout
          </button>
          <ErrorMessage error={remove.error} prefix="Couldn't delete:" className="text-center" />
        </>
      )}
    </article>
  )
}

type Draft = { set: WorkoutSet; weight: string; reps: string }

const input =
  'w-full rounded-md border border-transparent bg-neutral-100 px-1 py-1.5 text-center tabular-nums outline-none focus:border-train-500 dark:bg-neutral-800'

const toDraft = (set: WorkoutSet): Draft => ({
  set,
  weight: weightInputText(set.weight_kg),
  reps: set.reps === null ? '' : String(set.reps),
})

/** Weight and reps as typed; a set is valid with a weight (0 for bodyweight) and 1 rep or more. */
const isValid = (d: Draft) => parseWeight(d.weight) !== null && (parseReps(d.reps) ?? 0) >= 1

type SaveEdits = (
  sets: Map<string, WorkoutSet[]>,
  notes: { day: string | null; exercises: Map<string, string | null> },
  exercises: { id: string; exercise_id: string }[],
) => Promise<void>

/**
 * Correcting a workout afterwards: change the numbers, remove sets you didn't do, add ones (or
 * exercises) you forgot. Nothing is written until Save, then all at once (records and stamps
 * follow). `isNew`: a workout added from memory, not saved yet (`save` writes it).
 */
export function EditSets({
  workout,
  onDone,
  isNew = false,
  save: saveEdits = (sets, notes, exercises) => editSets(workout.id, sets, notes, exercises),
}: {
  workout: WorkoutDetail
  onDone: () => void
  isNew?: boolean
  save?: SaveEdits
}) {
  const [exercises, setExercises] = useState<WorkoutExercise[]>(workout.exercises)
  const [picking, setPicking] = useState(false)
  const [drafts, setDrafts] = useState(
    () => new Map(workout.exercises.map((we) => [we.id, we.sets.map(toDraft)])),
  )
  // The notes on the day and on each exercise, as they'll be saved (a set's note is in its draft).
  const [dayNote, setDayNote] = useState(workout.notes)
  const [exerciseNotes, setExerciseNotes] = useState(
    () => new Map(workout.exercises.map((we) => [we.id, we.notes])),
  )
  // The note sheet: for which exercise (null: just the day), and what it opens on.
  const [writing, setWriting] = useState<{ exerciseId: string | null; at: string } | null>(null)
  const save = useAction(saveEdits)
  const rows = (id: string) => drafts.get(id) ?? []
  const change = (id: string, next: Draft[]) => setDrafts((prev) => new Map(prev).set(id, next))
  const allDrafts = [...drafts.values()].flat()
  const valid = allDrafts.every(isValid) && (!isNew || allDrafts.length > 0)

  /** A forgotten exercise: with the sets of the time before this workout, to correct. */
  const addExercise = useAction(async (exercise: ExerciseSummary) => {
    setPicking(false)
    const id = uuid()
    const sets = await setsFromTimeBefore(exercise.id, id, workout.performed_on)
    setExercises((prev) => [
      ...prev,
      { id, position: prev.length + 1, notes: null, sets, exercise },
    ])
    change(id, sets.map(toDraft))
  })

  /** What the sheet can write a note on: the day, and (for an exercise) it and its sets. */
  function noteTargets(exerciseId: string | null): NoteTarget[] {
    const day = { note: dayNote, onChange: setDayNote }
    const we = exercises.find((e) => e.id === exerciseId)
    if (!we) return [{ id: DAY, label: 'Whole day', what: 'the day', ...day }]
    const sets = rows(we.id)
    const labels = setLabels(sets.map((d) => d.set))
    return [
      ...dayAndExercise(we.exercise.name, day, {
        note: exerciseNotes.get(we.id) ?? null,
        onChange: (note) => setExerciseNotes((prev) => new Map(prev).set(we.id, note)),
      }),
      ...sets.map((d, i) => ({
        id: d.set.id,
        label: `Set ${labels[i]}`,
        what: `set ${labels[i]} · ${we.exercise.name}`,
        note: d.set.notes,
        onChange: (notes: string | null) =>
          change(
            we.id,
            sets.map((other) =>
              other.set.id === d.set.id ? { ...other, set: { ...other.set, notes } } : other,
            ),
          ),
      })),
    ]
  }

  function onSave() {
    const sets = new Map(
      [...drafts].map(([id, ds]) => [
        id,
        ds.map((d) => ({ ...d.set, weight_kg: parseWeight(d.weight), reps: parseReps(d.reps) })),
      ]),
    )
    const listed = exercises.map((we) => ({ id: we.id, exercise_id: we.exercise.id }))
    save.run(sets, { day: dayNote, exercises: exerciseNotes }, listed).then(onDone, () => {})
  }

  return (
    <>
      <p className="text-sm text-neutral-500">
        {isNew
          ? 'Filled in with what you did the time before: change it to what you did that day, and remove the sets you didn’t do.'
          : 'Change what you did. Every set you keep counts as done; remove the ones you didn’t do.'}
      </p>
      <button
        type="button"
        className="flex items-center gap-2 text-left text-sm"
        onClick={() => setWriting({ exerciseId: null, at: DAY })}
      >
        {dayNote ? (
          <span>
            <span className="text-neutral-500">Note on the day: </span>
            <span className="italic">{dayNote}</span>
          </span>
        ) : (
          <span className="font-medium text-train-700 dark:text-train-500">
            + Add a note on the day
          </span>
        )}
      </button>
      {writing && (
        <NoteSheet
          targets={noteTargets(writing.exerciseId)}
          initial={writing.at}
          onClose={() => setWriting(null)}
        />
      )}
      <SortableExercises
        items={exercises.map((we) => ({ id: we.id, name: we.exercise.name, we }))}
        onMove={({ we }, toIndex) =>
          setExercises((prev) => {
            const rest = prev.filter((other) => other.id !== we.id)
            return [...rest.slice(0, toIndex), we, ...rest.slice(toIndex)]
          })
        }
      >
        {({ we }, dragHandle) => {
          const sets = rows(we.id)
          const labels = setLabels(sets.map((d) => d.set))
          const note = exerciseNotes.get(we.id) ?? null
          const hasNotes = !!note || sets.some((d) => d.set.notes)
          return (
            <section
              key={we.id}
              className="card flex flex-col gap-2 p-3"
              aria-label={we.exercise.name}
            >
              <div className="flex items-center gap-2">
                {exercises.length > 1 && dragHandle}
                <span className="flex-1 font-semibold">{we.exercise.name}</span>
                <NoteIconButton
                  label={`${hasNotes ? 'Notes' : 'Add a note'} on ${we.exercise.name}`}
                  filled={hasNotes}
                  onClick={() => setWriting({ exerciseId: we.id, at: EXERCISE })}
                  className="p-1"
                />
              </div>
              {note && (
                <button
                  type="button"
                  aria-label={`Note on ${we.exercise.name}: ${note}`}
                  onClick={() => setWriting({ exerciseId: we.id, at: EXERCISE })}
                  className="-mt-1 text-left text-sm text-neutral-500 italic"
                >
                  {note}
                </button>
              )}
              <ol className="flex flex-col gap-1.5">
                {sets.map((d, i) => {
                  const update = (patch: Partial<Draft>) =>
                    change(
                      we.id,
                      sets.map((other, j) => (j === i ? { ...other, ...patch } : other)),
                    )
                  return (
                    <li
                      key={d.set.id}
                      className="grid grid-cols-[1.5rem_1fr_auto_1fr_auto_2rem] items-center gap-1.5 text-sm"
                    >
                      <span
                        className={`text-center font-semibold ${d.set.is_warmup ? 'text-ticket-900 dark:text-ticket-400' : 'text-neutral-500'}`}
                      >
                        {labels[i]}
                      </span>
                      <input
                        aria-label={`Set ${labels[i]} weight (kg)`}
                        aria-invalid={parseWeight(d.weight) === null}
                        inputMode="decimal"
                        value={d.weight}
                        onChange={(e) => update({ weight: e.target.value })}
                        onFocus={(e) => e.target.select()}
                        className={`${input} ${parseWeight(d.weight) === null ? 'border-error-500!' : ''}`}
                      />
                      <span className="text-neutral-500">kg ×</span>
                      <input
                        aria-label={`Set ${labels[i]} reps`}
                        aria-invalid={(parseReps(d.reps) ?? 0) < 1}
                        inputMode="numeric"
                        value={d.reps}
                        onChange={(e) => update({ reps: e.target.value })}
                        onFocus={(e) => e.target.select()}
                        className={`${input} ${(parseReps(d.reps) ?? 0) < 1 ? 'border-error-500!' : ''}`}
                      />
                      <span className="text-neutral-500">reps</span>
                      <button
                        type="button"
                        aria-label={`Remove set ${labels[i]}`}
                        className="rounded-md p-1 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                        onClick={() =>
                          change(
                            we.id,
                            sets.filter((_, j) => j !== i),
                          )
                        }
                      >
                        ✕
                      </button>
                      {d.set.notes && (
                        <button
                          type="button"
                          aria-label={`Note on set ${labels[i]}: ${d.set.notes}`}
                          onClick={() => setWriting({ exerciseId: we.id, at: d.set.id })}
                          className="col-span-full truncate pl-8 text-left text-neutral-500 italic"
                        >
                          {d.set.notes}
                        </button>
                      )}
                    </li>
                  )
                })}
              </ol>
              <button
                type="button"
                className="self-start text-sm font-medium text-train-700 dark:text-train-500"
                onClick={() => {
                  // A forgotten set is usually like the one before it.
                  const last = sets.at(-1)
                  change(we.id, [
                    ...sets,
                    {
                      set: newSet(we.id, sets.length + 1),
                      weight: last?.weight ?? '',
                      reps: last?.reps ?? '',
                    },
                  ])
                }}
              >
                + Add set
              </button>
            </section>
          )
        }}
      </SortableExercises>
      <button
        type="button"
        className="btn self-start"
        onClick={() => setPicking(true)}
        disabled={addExercise.isPending}
      >
        + Add exercise
      </button>
      <ErrorMessage error={addExercise.error} prefix="Couldn't add it:" />
      {picking && (
        <ExercisePicker
          onPick={(exercise) => void addExercise.run(exercise).catch(() => {})}
          onClose={() => setPicking(false)}
        />
      )}
      <div className="flex gap-2">
        <button type="button" className="btn flex-1" onClick={onDone} disabled={save.isPending}>
          Cancel
        </button>
        <button
          type="button"
          className="btn btn-primary flex-1"
          onClick={onSave}
          disabled={!valid || save.isPending}
        >
          {isNew ? 'Save workout' : 'Save changes'}
        </button>
      </div>
      {!valid && (
        <p className="text-center text-sm text-neutral-500">
          {allDrafts.length === 0
            ? 'Add the exercises you did.'
            : 'Every set needs a weight (0 for bodyweight) and at least 1 rep.'}
        </p>
      )}
      <ErrorMessage error={save.error} prefix="Couldn't save:" className="text-center" />
    </>
  )
}
