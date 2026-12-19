import { useState } from 'react'
import { Link } from 'react-router-dom'
import { formatSet, parseReps, parseWeight, weightInputText } from '../../lib/format'
import { fitFontSize } from '../../lib/fitText'
import type { SetRecord, WorkoutSet } from '../../data/types'
import { type NextSet, weightStep } from '../../workout/plan'
import { useWeightChoice, weightUnit } from '../../data/weightModes'
import { SIDE_NAMES } from '../../data/sides'
import { ExerciseThumb } from '../ExerciseImage'
import { MachineSettings } from '../MachineSettings'
import { useExerciseStats } from '../../stats'
import { NoteIconButton, NoteSheet } from './SetNote'
import { dayAndExercise, EXERCISE } from '../../workout/noteTargets'
import { setLabels } from '../../workout/sets'

type KeepAnswer = 'yes' | 'no' | 'always' | 'never'

type Props = {
  next: NextSet
  onConfirm: (values: { weight_kg: number; reps: number; notes: string | null }) => void
  onSkipExercise?: () => void
  /** The notes on the whole day and on this exercise, and where their changes go. */
  dayNote: string | null
  exerciseNote: string | null
  onDayNote: (note: string | null) => void
  onExerciseNote: (note: string | null) => void
  /** You changed the weight on the set before: keep it for the rest of the sets? */
  askKeep?: { weight: number; onAnswer: (answer: KeepAnswer) => void } | null
  /** This card is a drop set (label "2↓"), not a planned set; onCancel goes back. */
  drop?: { label: string; onCancel: () => void }
  /** The set you just did can get a drop set: the button to start one. */
  offerDrop?: { label: string; onClick: () => void } | null
}

const toText = weightInputText

/**
 * The set to do now, prefilled from last time: one tap on ✓ logs it. Mount it with a
 * key per set (see WorkoutPage) so the prefill resets when the next set comes up.
 */
export function FocusCard({
  next,
  onConfirm,
  onSkipExercise,
  askKeep,
  dayNote,
  exerciseNote,
  onDayNote,
  onExerciseNote,
  drop,
  offerDrop,
}: Props) {
  const { exercise } = next.item
  const { side } = next
  const [weight, setWeight] = useState(toText(next.prefill.weight))
  const [reps, setReps] = useState(toText(next.prefill.reps))
  const step = weightStep(exercise)
  // "kg each" or "kg total" for two-dumbbell exercises, so it's clear what to type.
  const unit = weightUnit(useWeightChoice(exercise)?.mode ?? null)
  // Exercise preferences show while you set up the machine, until the exercise's first set is
  // done; after that the ⚙ shows them again.
  const setUp = next.item.sets.some((s) => s.completed_at)
  const [showSettings, setShowSettings] = useState(false)
  // A note on this set (a twinge, stopped early): any time, saved with the set on Done. The
  // 💬 also takes a note on the whole exercise (where it opens) or on the whole day.
  const [note, setNote] = useState(next.openSet?.notes ?? null)
  const [writing, setWriting] = useState(false)
  // Last time's notes on this exercise, so you remember before you lift.
  const lastNotes = lastTimeNotes(next.item.lastTime, next.item.lastNote)
  // Your heaviest set ever, to beat (the numbers to do are prefilled from last time already).
  const best = heaviest(useExerciseStats(exercise.id).data?.records?.heaviest, next.item.sets)

  const repCount = parseReps(reps)
  const weightKg = weight.trim() === '' ? 0 : parseWeight(weight)
  const valid = repCount !== null && repCount > 0 && weightKg !== null

  function nudge(value: string, delta: number, parse: (v: string) => number | null) {
    const current = parse(value) ?? 0
    return weightInputText(Math.max(0, current + delta))
  }

  return (
    <section
      aria-label="Current set"
      className="card flex flex-col gap-4 border-train-500 p-4 shadow-sm"
    >
      <header className="flex items-start gap-3">
        <ExerciseThumb exercise={exercise} />
        <div className="min-w-0 flex-1">
          <p className="line-clamp-3 text-lg leading-snug font-semibold">{exercise.name}</p>
          {best &&
            (best.workout_id ? (
              // Tap through to the workout it was, to fix it with Edit when it was a typo.
              <Link
                to={`/history/${best.workout_id}`}
                className="text-sm text-neutral-500 underline decoration-dotted underline-offset-2"
              >
                best {formatSet(best.weight_kg, best.reps)}
              </Link>
            ) : (
              <p className="text-sm text-neutral-500">
                best {formatSet(best.weight_kg, best.reps)} (today)
              </p>
            ))}
        </div>
        {/* The set number, with the 💬 and ⚙ under it: the name gets the rest of the width. */}
        <div className="flex shrink-0 flex-col items-center gap-1">
          {/* One side at a time: the set on this side, and which side ("2/3 Left"). */}
          <div
            aria-label={
              drop
                ? `Drop set ${drop.label}`
                : side
                  ? `Set ${side.number} of ${side.of}, ${SIDE_NAMES[side.side].toLowerCase()}`
                  : `Set ${next.setNumber} of ${next.plannedSets}`
            }
            className="flex shrink-0 flex-col items-center rounded-xl bg-train-600 px-3 py-1 text-white"
          >
            <span aria-hidden="true" className="text-2xl leading-tight font-bold tabular-nums">
              {drop
                ? drop.label
                : side
                  ? `${side.number}/${side.of}`
                  : `${next.setNumber}/${next.plannedSets}`}
            </span>
            <span
              aria-hidden="true"
              className="text-[10px] font-semibold tracking-widest uppercase"
            >
              {drop ? 'Drop' : side ? SIDE_NAMES[side.side] : 'Set'}
            </span>
          </div>
          <div className="flex items-center">
            <NoteIconButton
              label={`${exerciseNote || note ? 'Notes' : 'Add a note'} on ${exercise.name}`}
              filled={!!(exerciseNote || note)}
              onClick={() => setWriting(true)}
              className="px-1 py-1.5"
            />
            {setUp && !showSettings && (
              <button
                type="button"
                aria-label="Show exercise preferences"
                onClick={() => setShowSettings(true)}
                className="shrink-0 rounded-lg px-1 py-1.5 text-lg leading-none text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800"
              >
                ⚙
              </button>
            )}
          </div>
        </div>
        {writing && (
          <NoteSheet
            targets={[
              ...dayAndExercise(
                exercise.name,
                { note: dayNote, onChange: onDayNote },
                { note: exerciseNote, onChange: onExerciseNote },
              ),
              {
                id: 'set',
                label: `Only set ${drop?.label ?? next.setNumber}`,
                what: `set ${drop?.label ?? next.setNumber} · ${exercise.name}`,
                note,
                onChange: setNote,
              },
            ]}
            initial={EXERCISE}
            onClose={() => setWriting(false)}
          />
        )}
      </header>
      {lastNotes.length > 0 && (
        <ul aria-label="Notes from last time" className="-mt-2 flex flex-col gap-0.5 text-sm">
          {lastNotes.map((n) => (
            <li key={n.label} className="text-neutral-500">
              Last time{n.label && `, set ${n.label}`}: <span className="italic">{n.text}</span>
            </li>
          ))}
        </ul>
      )}
      {(exerciseNote || note) && (
        <div className="-mt-2 flex flex-col gap-0.5 text-sm">
          {exerciseNote && (
            <p>
              <span className="text-neutral-500">Note: </span>
              <span className="italic">{exerciseNote}</span>
            </p>
          )}
          {note && (
            <p>
              <span className="text-neutral-500">Note on this set: </span>
              <span className="italic">{note}</span>
            </p>
          )}
        </div>
      )}
      {(!setUp || showSettings) && <MachineSettings exerciseId={exercise.id} />}
      {askKeep && <KeepWeight {...askKeep} unit={unit} />}

      {/* Weight a little wider than reps (rarely more than 2 digits), so 100 kg fits too. */}
      <div className="grid grid-cols-[1.15fr_1fr] gap-2">
        <Stepper
          label={unit}
          value={weight}
          inputMode="decimal"
          onChange={setWeight}
          onMinus={() => setWeight(nudge(weight, -step, parseWeight))}
          onPlus={() => setWeight(nudge(weight, step, parseWeight))}
          step={step}
        />
        <Stepper
          label="reps"
          value={reps}
          inputMode="numeric"
          onChange={setReps}
          onMinus={() => setReps(nudge(reps, -1, parseReps))}
          onPlus={() => setReps(nudge(reps, 1, parseReps))}
          step={1}
        />
      </div>

      <button
        type="button"
        disabled={!valid}
        onClick={() => valid && onConfirm({ weight_kg: weightKg, reps: repCount, notes: note })}
        className="btn btn-primary py-4 text-lg"
      >
        ✓ Done
      </button>
      {offerDrop && !drop && (
        <button
          type="button"
          onClick={offerDrop.onClick}
          className="-mt-1 self-center text-sm font-medium text-train-700 dark:text-train-500"
        >
          {offerDrop.label}
        </button>
      )}
      {drop && (
        <button
          type="button"
          onClick={drop.onCancel}
          className="-mt-2 text-sm text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200"
        >
          No drop set after all
        </button>
      )}
      {onSkipExercise && !drop && (
        <button
          type="button"
          onClick={onSkipExercise}
          aria-label={`Skip ${exercise.name}`}
          className="-mt-2 text-sm text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200"
        >
          Skip this stop
        </button>
      )}
    </section>
  )
}

/** "Keep 20 kg for the rest of the sets?": one tap, or remember the answer for good. */
function KeepWeight({
  weight,
  unit,
  onAnswer,
}: {
  weight: number
  unit: string
  onAnswer: (answer: KeepAnswer) => void
}) {
  const kg = `${weightInputText(weight)} ${unit}`
  const link = 'text-neutral-500 underline'
  return (
    <div
      role="group"
      aria-label="Keep the weight"
      className="-mt-1 flex flex-col gap-2 rounded-lg bg-neutral-100 p-3 text-sm dark:bg-neutral-800"
    >
      <p className="font-medium">Keep {kg} for the rest of the sets?</p>
      <div className="flex gap-2">
        <button type="button" className="btn btn-primary flex-1" onClick={() => onAnswer('yes')}>
          Keep {kg}
        </button>
        <button type="button" className="btn flex-1" onClick={() => onAnswer('no')}>
          No
        </button>
      </div>
      <div className="flex flex-wrap justify-between gap-x-3 gap-y-1 text-xs">
        <button type="button" className={link} onClick={() => onAnswer('always')}>
          Always keep it, don't ask
        </button>
        <button type="button" className={link} onClick={() => onAnswer('never')}>
          Never ask again
        </button>
      </div>
    </div>
  )
}

function Stepper({
  label,
  value,
  inputMode,
  onChange,
  onMinus,
  onPlus,
  step,
}: {
  label: string
  value: string
  inputMode: 'decimal' | 'numeric'
  onChange: (value: string) => void
  onMinus: () => void
  onPlus: () => void
  step: number
}) {
  const button =
    'h-12 w-10 shrink-0 rounded-lg bg-neutral-100 text-xl font-semibold active:bg-neutral-200 dark:bg-neutral-800 dark:active:bg-neutral-700'
  return (
    <div className="flex flex-col items-center gap-1">
      <div className="flex w-full items-center gap-1">
        <button
          type="button"
          className={button}
          onClick={onMinus}
          aria-label={`− ${step} ${label}`}
        >
          −
        </button>
        {/* A size container: the number shrinks to fit when it’s long (102.5 kg). Without
            container units (a very old WebView) it stays text-3xl, as before. */}
        <div className="@container min-w-0 flex-1">
          <input
            aria-label={label}
            inputMode={inputMode}
            value={value}
            placeholder="–"
            onChange={(e) => onChange(e.target.value)}
            onFocus={(e) => e.target.select()}
            style={{ fontSize: fitFontSize(value || '–') }}
            className="w-full min-w-0 rounded-lg bg-transparent py-2 text-center text-3xl leading-9 font-bold tabular-nums outline-none focus:ring-2 focus:ring-train-500"
          />
        </div>
        <button type="button" className={button} onClick={onPlus} aria-label={`+ ${step} ${label}`}>
          +
        </button>
      </div>
      <span className="text-xs text-neutral-500 uppercase">{label}</span>
    </div>
  )
}

/**
 * The heaviest set ever (then the most reps at that weight): from your finished workouts, or
 * from today's done sets when one beat it (without a workout to open).
 */
type Best = Pick<SetRecord, 'weight_kg' | 'reps'> & { workout_id: string | null }
function heaviest(record: SetRecord | undefined, today: WorkoutSet[]): Best | undefined {
  let best: Best | undefined = record
  for (const s of today) {
    if (
      !s.completed_at ||
      s.is_warmup ||
      s.is_drop ||
      s.weight_kg === null ||
      s.reps === null ||
      s.reps < 1
    )
      continue
    if (
      !best ||
      s.weight_kg > best.weight_kg ||
      (s.weight_kg === best.weight_kg && s.reps > best.reps)
    )
      best = { weight_kg: s.weight_kg, reps: s.reps, workout_id: null }
  }
  return best
}

/**
 * Last time's notes on the exercise: the one on the whole exercise (no label), then the ones on
 * its sets, with the set's label ("3", or "W").
 */
function lastTimeNotes(
  sets: WorkoutSet[],
  onExercise: string | null | undefined,
): { label: string; text: string }[] {
  const labels = setLabels(sets)
  return [
    ...(onExercise?.trim() ? [{ label: '', text: onExercise.trim() }] : []),
    ...sets.flatMap((s, i) =>
      s.notes?.trim() ? [{ label: labels[i]!, text: s.notes.trim() }] : [],
    ),
  ]
}
