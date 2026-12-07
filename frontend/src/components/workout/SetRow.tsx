import { useState } from 'react'
import type { WorkoutSet } from '../../data/types'
import { formatSet, parseReps, parseWeight, weightInputText } from '../../lib/format'
import type { PrKind } from '../../workout/prs'
import { PrBadge } from './PrBadge'

type Props = {
  set: WorkoutSet
  /** "1", "2", … for work sets; "W" for warm-ups */
  label: string
  /** The matching set from last time, shown as a hint and used when ticking an empty row. */
  previous: WorkoutSet | undefined
  /** Records this set beat (empty if none). */
  prs: PrKind[]
  /** Opens this set's note, to change it. */
  onNote: () => void
  onSave: (set: WorkoutSet) => void
  onDelete: () => void
  onCompleted: () => void
}

const toText = weightInputText

export function SetRow({
  set,
  label,
  previous,
  prs,
  onNote,
  onSave,
  onDelete,
  onCompleted,
}: Props) {
  // Typing edits a local draft; it's saved on blur or when ticking (not per keystroke).
  const [weight, setWeight] = useState(toText(set.weight_kg))
  const [reps, setReps] = useState(toText(set.reps))
  const [needsReps, setNeedsReps] = useState(false)
  // When the saved values change elsewhere (e.g. the focus card filled this row), show them.
  // (React's "adjust state when a prop changes" pattern: no remount, so focus is kept.)
  // Per field: saving the weight lands a moment later and mustn't wipe reps being typed.
  const [saved, setSaved] = useState({ weight: set.weight_kg, reps: set.reps })
  if (saved.weight !== set.weight_kg || saved.reps !== set.reps) {
    setSaved({ weight: set.weight_kg, reps: set.reps })
    if (saved.weight !== set.weight_kg) setWeight(toText(set.weight_kg))
    if (saved.reps !== set.reps) setReps(toText(set.reps))
  }
  const done = set.completed_at !== null

  function commitDraft() {
    const next = { ...set, weight_kg: parseWeight(weight), reps: parseReps(reps) }
    setWeight(toText(next.weight_kg)) // normalise, e.g. "82,50" → "82.5"
    setReps(toText(next.reps))
    if (next.weight_kg !== set.weight_kg || next.reps !== set.reps) onSave(next)
  }

  function toggleDone() {
    if (done) {
      onSave({ ...set, completed_at: null })
      return
    }
    // Empty fields take last time's numbers (what the faint placeholders showed).
    const weightKg = parseWeight(weight) ?? previous?.weight_kg ?? 0
    const repCount = parseReps(reps) ?? previous?.reps ?? null
    if (repCount === null) {
      setNeedsReps(true)
      return
    }
    setNeedsReps(false)
    setWeight(toText(weightKg))
    setReps(toText(repCount))
    onSave({ ...set, weight_kg: weightKg, reps: repCount, completed_at: new Date().toISOString() })
    onCompleted()
  }

  const input =
    'w-full rounded-md border border-transparent bg-neutral-100 px-1 py-1.5 text-center tabular-nums outline-none placeholder:text-neutral-400 focus:border-train-500 dark:bg-neutral-800 dark:placeholder:text-neutral-500'

  return (
    <li
      className={`grid grid-cols-[2.25rem_1fr_4.5rem_3.5rem_2.5rem_1.75rem] items-center gap-1.5 rounded-lg px-1 py-1 ${
        done ? 'bg-done-50 dark:bg-done-900/40' : ''
      }`}
    >
      <button
        type="button"
        onClick={() => onSave({ ...set, is_warmup: !set.is_warmup })}
        className={`rounded-md py-1.5 text-sm font-semibold ${
          set.is_warmup ? 'text-ticket-900 dark:text-ticket-400' : 'text-neutral-500'
        }`}
        aria-label={`Set ${label}${set.is_warmup ? ' (warm-up)' : ''}: toggle warm-up`}
      >
        {label}
      </button>
      <span className="flex min-w-0 items-center gap-1 text-sm text-neutral-400 tabular-nums">
        {prs.length > 0 ? (
          <PrBadge prs={prs} />
        ) : (
          <span className="truncate">
            {previous ? formatSet(previous.weight_kg, previous.reps) : '–'}
          </span>
        )}
      </span>
      <input
        aria-label={`Set ${label} weight (kg)`}
        inputMode="decimal"
        value={weight}
        placeholder={previous?.weight_kg != null ? weightInputText(previous.weight_kg) : 'kg'}
        onChange={(e) => setWeight(e.target.value)}
        onBlur={commitDraft}
        onFocus={(e) => e.target.select()}
        className={input}
      />
      <input
        aria-label={`Set ${label} reps`}
        inputMode="numeric"
        value={reps}
        placeholder={previous?.reps != null ? String(previous.reps) : 'reps'}
        onChange={(e) => {
          setReps(e.target.value)
          setNeedsReps(false)
        }}
        onBlur={commitDraft}
        onFocus={(e) => e.target.select()}
        className={`${input} ${needsReps ? 'border-error-500!' : ''}`}
      />
      <button
        type="button"
        onClick={toggleDone}
        aria-pressed={done}
        aria-label={`Set ${label} done`}
        className={`flex h-9 items-center justify-center rounded-md text-lg font-bold transition ${
          done
            ? 'bg-done-700 text-white'
            : 'bg-neutral-100 text-neutral-400 hover:text-neutral-700 dark:bg-neutral-800'
        }`}
      >
        ✓
      </button>
      <button
        type="button"
        onClick={onDelete}
        aria-label={`Delete set ${label}`}
        className="text-lg text-neutral-400 hover:text-error-600 dark:hover:text-error-400"
      >
        ×
      </button>
      {set.notes && (
        // The set's note: tap it to change it (new ones come from the exercise's 💬).
        <button
          type="button"
          aria-label={`Note on set ${label}: ${set.notes}`}
          onClick={onNote}
          className="col-span-full -mt-0.5 truncate pl-10 text-left text-sm text-neutral-500 italic"
        >
          {set.notes}
        </button>
      )}
    </li>
  )
}
