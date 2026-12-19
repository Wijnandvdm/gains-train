import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import {
  customExerciseUse,
  deleteCustomExercise,
  updateCustomExercise,
} from '../data/customExercises'
import { db } from '../data/db'
import { moveExercise } from '../data/migrate'
import type { ExerciseSummary } from '../data/types'
import { plural } from '../lib/format'
import { ExercisePicker } from '../components/workout/ExercisePicker'
import { CustomExerciseForm } from '../components/CustomExerciseForm'
import { WeightChoice } from '../components/WeightChoice'
import { SideChoice } from '../components/SideChoice'
import { DropSetChoice } from '../components/DropSetChoice'
import { isOneSided } from '../data/sides'
import { useDropSetChoice } from '../data/dropSets'
import { weightMode } from '../data/weightModes'
import { MachineSettings } from '../components/MachineSettings'
import { ErrorMessage } from '../components/ErrorMessage'
import { useAction } from '../lib/useAction'
import { Drawing } from '../components/ExerciseImage'
import { ExerciseProgress } from '../components/ExerciseProgress'
import { BackIcon } from '../components/icons'
import { MuscleMap } from '../components/MuscleMap'
import { Spinner } from '../components/Spinner'
import { useExercise } from '../exercises'

/** Who to watch for good form (instead of written steps): change the list here. */
const FORM_COACHES = ['Jeff Nippard', 'Mike Israetel', 'Dom Mazzetti', 'Eric Janicki']
const formTip = `For good form, watch ${new Intl.ListFormat('en', { type: 'disjunction' }).format(FORM_COACHES)} on YouTube.`

export function ExerciseDetailPage() {
  const { data: exercise, isPending, isError, retry } = useExercise(useParams().exerciseId ?? '')

  return (
    <section className="flex flex-col gap-4">
      <BackButton />
      {isPending ? (
        <Spinner />
      ) : isError ? (
        <div className="py-8 text-center">
          <p className="mb-3">Couldn't load the exercise library.</p>
          <button className="btn" onClick={retry}>
            Try again
          </button>
        </div>
      ) : !exercise ? (
        <NotFound />
      ) : (
        <Exercise exercise={exercise} />
      )}
    </section>
  )
}

/** Goes back (keeping search + scroll position), or to the list when opened directly. */
function BackButton() {
  const navigate = useNavigate()
  const location = useLocation()
  const hasHistory = location.key !== 'default'
  return (
    <button
      type="button"
      onClick={() => (hasHistory ? navigate(-1) : navigate('/exercises'))}
      className="back-link"
    >
      <BackIcon />
      Exercises
    </button>
  )
}

function NotFound() {
  return (
    <div className="py-8 text-center">
      <p className="mb-3">This exercise doesn't exist.</p>
      <Link to="/exercises" className="btn">
        Browse exercises
      </Link>
    </div>
  )
}

/**
 * Settings most people never need, folded away: what the logged weight means (dumbbells and
 * barbells), one side at a time (one-sided exercises) and drop sets (when they're on in
 * Settings). Not there when none applies.
 */
function AdvancedSettings({ exercise }: { exercise: ExerciseSummary }) {
  const sided = isOneSided(exercise)
  const drops = useDropSetChoice(exercise.id) // null: off in Settings
  if (weightMode(exercise) === null && !sided && drops == null) return null
  return (
    <details className="card p-3">
      <summary className="cursor-pointer font-semibold">Advanced settings</summary>
      <div className="mt-3 flex flex-col gap-5">
        <WeightChoice exercise={exercise} />
        {sided && <SideChoice exercise={exercise} />}
        {drops != null && <DropSetChoice exercise={exercise} on={drops} />}
      </div>
    </details>
  )
}

function Exercise({ exercise }: { exercise: ExerciseSummary }) {
  const details = [exercise.level, exercise.equipment, exercise.mechanic, exercise.force].filter(
    (d): d is string => Boolean(d),
  )

  return (
    <article className="flex flex-col gap-5">
      {exercise.image_urls.length > 0 && <MotionImages urls={exercise.image_urls} />}

      <header className="flex flex-col gap-2">
        <h1 className="text-2xl font-bold">{exercise.name}</h1>
        <ul className="flex flex-wrap gap-1.5" aria-label="Details">
          {exercise.is_custom && (
            <li className="rounded bg-train-100 px-2 py-0.5 text-sm font-medium text-train-700 dark:bg-train-900 dark:text-train-100">
              Custom
            </li>
          )}
          {details.map((detail) => (
            <li
              key={detail}
              className="rounded bg-neutral-200 px-2 py-0.5 text-sm capitalize dark:bg-neutral-800"
            >
              {detail}
            </li>
          ))}
        </ul>
        {exercise.description && (
          <p className="text-sm text-neutral-600 dark:text-neutral-300">{exercise.description}</p>
        )}
      </header>

      {exercise.is_custom && <CustomControls exercise={exercise} />}
      <MoveToAnother exercise={exercise} />

      <section className="flex flex-col gap-2">
        <h2 className="font-semibold">Exercise preferences</h2>
        <MachineSettings exerciseId={exercise.id} />
      </section>

      <AdvancedSettings exercise={exercise} />

      <MusclesWorked primary={exercise.primary_muscles} secondary={exercise.secondary_muscles} />

      <ExerciseProgress exerciseId={exercise.id} />

      <section>
        <h2 className="mb-1 font-semibold">Good form</h2>
        <p className="text-neutral-700 dark:text-neutral-300">{formTip}</p>
      </section>
    </article>
  )
}

/** Your own exercise: change it (name, muscle), or delete it while unused. */
function CustomControls({ exercise }: { exercise: ExerciseSummary }) {
  const navigate = useNavigate()
  const [editing, setEditing] = useState(false)
  const use = useLiveQuery(() => customExerciseUse(exercise.id), [exercise.id])
  const remove = useAction(deleteCustomExercise)

  if (editing) {
    return (
      <CustomExerciseForm
        title="Change exercise"
        initial={{
          name: exercise.name,
          muscle: exercise.primary_muscles[0] ?? null,
        }}
        submitLabel="Save"
        onSave={(input) => updateCustomExercise(exercise.id, input)}
        onSaved={() => setEditing(false)}
        onCancel={() => setEditing(false)}
      />
    )
  }
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn" onClick={() => setEditing(true)}>
          Edit
        </button>
        {use === null && (
          <button
            type="button"
            className="btn text-error-600 dark:text-error-400"
            disabled={remove.isPending}
            onClick={() => {
              if (!window.confirm(`Delete “${exercise.name}”?`)) return
              remove.run(exercise.id).then(
                () => navigate('/exercises', { replace: true }),
                () => {},
              )
            }}
          >
            Delete
          </button>
        )}
      </div>
      {use && (
        <p className="text-sm text-neutral-500">
          {use === 'workouts'
            ? 'You’ve logged this exercise, so it can’t be deleted: your history needs it.'
            : 'It’s in your routine, so it can’t be deleted; take it out there first.'}
        </p>
      )}
      <ErrorMessage error={remove.error} prefix="Couldn't delete:" />
    </div>
  )
}

/**
 * Logged it as the wrong exercise (Wide-Grip Lat Pulldown, but it was Lat Pulldown), or made
 * your own and the library has it? Move everything of yours (workouts, records, routine,
 * preferences) to another exercise. Only shows when there is something to move.
 */
function MoveToAnother({ exercise }: { exercise: ExerciseSummary }) {
  const navigate = useNavigate()
  const use = useLiveQuery(() => customExerciseUse(exercise.id), [exercise.id])
  const [picking, setPicking] = useState(false)
  const move = useAction(async (to: ExerciseSummary) => {
    const workouts = await db.workouts.where('exercise_ids').equals(exercise.id).count()
    const what = workouts > 0 ? `your ${plural(workouts, 'workout')} and records` : 'your routine'
    // Your own exercise has nothing left after the move, so it goes; a library one stays.
    const after = exercise.is_custom ? ` “${exercise.name}” goes away.` : ''
    if (!window.confirm(`Move ${what} from “${exercise.name}” to “${to.name}”?${after}`)) return
    setPicking(false)
    await moveExercise(exercise.id, to.id)
    navigate(`/exercises/${to.id}`, { replace: true })
  })
  if (!use) return null

  return (
    <div className="flex flex-col gap-2">
      <button type="button" className="btn self-start" onClick={() => setPicking(true)}>
        Move to another exercise
      </button>
      <ErrorMessage error={move.error} prefix="Couldn't move it:" />
      {picking && (
        <ExercisePicker
          label="Move to another exercise"
          moveFrom={exercise.id}
          onPick={(to) => void move.run(to).catch(() => {})}
          onClose={() => setPicking(false)}
        />
      )}
    </div>
  )
}

function MusclesWorked({ primary, secondary }: { primary: string[]; secondary: string[] }) {
  if (primary.length + secondary.length === 0) return null
  const chip = (muscle: string, isPrimary: boolean) => (
    <li key={muscle}>
      <Link
        to={`/exercises?muscle=${encodeURIComponent(muscle)}`}
        className={`chip ${isPrimary ? 'chip-active' : ''}`}
      >
        {muscle}
      </Link>
    </li>
  )
  return (
    <section aria-labelledby="muscles-heading">
      <h2 id="muscles-heading" className="mb-2 font-semibold">
        Muscles worked
      </h2>
      <div className="flex items-center gap-4">
        <MuscleMap primary={primary} secondary={secondary} />
        <div className="flex min-w-0 flex-col gap-2">
          <ul className="flex flex-wrap gap-2" aria-label="Primary muscles">
            {primary.map((m) => chip(m, true))}
          </ul>
          {secondary.length > 0 && (
            <ul className="flex flex-wrap gap-2" aria-label="Secondary muscles">
              {secondary.map((m) => chip(m, false))}
            </ul>
          )}
          <p className="flex gap-3 text-xs text-neutral-500">
            <span className="flex items-center gap-1">
              <span
                className="h-2.5 w-2.5 rounded-sm"
                style={{ background: 'var(--map-primary)' }}
              />
              primary
            </span>
            {secondary.length > 0 && (
              <span className="flex items-center gap-1">
                <span
                  className="h-2.5 w-2.5 rounded-sm"
                  style={{ background: 'var(--map-secondary)' }}
                />
                secondary
              </span>
            )}
          </p>
        </div>
      </div>
    </section>
  )
}

function prefersReducedMotion(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
}

/**
 * Each exercise has a start and an end position drawing. Alternating them reads
 * like a slow animation. With reduced motion enabled it waits for a tap instead.
 */
function MotionImages({ urls }: { urls: string[] }) {
  const [index, setIndex] = useState(0)
  const [autoplay] = useState(() => !prefersReducedMotion())

  useEffect(() => {
    if (!autoplay || urls.length < 2) return
    const timer = setInterval(() => setIndex((i) => (i + 1) % urls.length), 1200)
    return () => clearInterval(timer)
  }, [autoplay, urls.length])

  return (
    <button
      type="button"
      onClick={() => setIndex((i) => (i + 1) % urls.length)}
      className="relative -mx-4 aspect-[4/3] overflow-hidden bg-neutral-100 text-neutral-800 sm:mx-0 sm:rounded-xl dark:bg-neutral-900 dark:text-neutral-100"
      aria-label={`Show position ${((index + 1) % urls.length) + 1} of ${urls.length}`}
    >
      {/* All drawings stay mounted (preloaded); only opacity changes, so there's no flicker. */}
      {urls.map((url, i) => (
        <Drawing
          key={url}
          src={url}
          className={`absolute inset-4 transition-opacity duration-300 ${
            i === index ? 'opacity-100' : 'opacity-0'
          }`}
        />
      ))}
    </button>
  )
}
