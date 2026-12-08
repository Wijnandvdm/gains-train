// What the weight you log means, chosen once per dumbbell or barbell exercise, on its page: one
// or two dumbbells (each or together); a barbell with the bar, its plates, or one side's plates
// (with the bar's weight). Switching asks whether to convert the sets you logged before. The
// rules live in data/weightModes.ts.
import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import {
  chooseWeightMode,
  convertLoggedSets,
  convertWeight,
  loadOf,
  loggedWeights,
  useWeightChoice,
  type WeightMode,
  weightUnit,
} from '../data/weightModes'
import type { ExerciseSummary } from '../data/types'
import { parseWeight, plural, weightInputText } from '../lib/format'
import { useAction } from '../lib/useAction'
import { ErrorMessage } from './ErrorMessage'

type Choice = { mode: WeightMode; label: string; detail: string }
const DUMBBELLS: Choice[] = [
  { mode: 'one', label: 'One dumbbell', detail: 'You log its weight.' },
  { mode: 'each', label: 'Two, weight of each', detail: '2 × 20 kg: log 20. Volume counts both.' },
  { mode: 'total', label: 'Two, total weight', detail: '2 × 20 kg: log 40.' },
]
const BARBELL: Choice[] = [
  { mode: 'with_bar', label: 'Total, with the bar', detail: '100 kg on a 20 kg bar: log 100.' },
  { mode: 'plates', label: 'Plates only, both sides', detail: 'Log 80. Volume counts the bar.' },
  { mode: 'side', label: 'Plates on one side', detail: 'Log 40. Volume counts it all.' },
]

export function WeightChoice({ exercise }: { exercise: ExerciseSummary }) {
  const choice = useWeightChoice(exercise)
  const logged = useLiveQuery(() => loggedWeights(exercise.id), [exercise.id])
  // You switched with sets logged: how they were logged, until you say what to do with them.
  const [before, setBefore] = useState<{ mode: WeightMode; bar_kg: number } | null>(null)
  const convert = useAction(convertLoggedSets)
  if (!choice) return null // no dumbbells or barbell (or still loading)

  const barbell = exercise.equipment === 'barbell'
  const title = barbell ? 'Barbell' : 'Dumbbells'
  const from = before && loadOf(before.mode, before.bar_kg)
  const to = loadOf(choice.mode, choice.bar_kg)
  // One dumbbell ↔ two as a total: the numbers already mean the same, nothing to convert.
  const differs = from && (from.count !== to.count || from.plus_kg !== to.plus_kg)
  const kg = (value: number, mode: WeightMode) => `${weightInputText(value)} ${weightUnit(mode)}`

  function choose(mode: WeightMode) {
    // Back to how the sets were logged: nothing to convert after all.
    if (before?.mode === mode) setBefore(null)
    else if (!before && logged?.sets) setBefore(choice!)
    void chooseWeightMode(exercise.id, mode)
  }

  return (
    <section className="flex flex-col gap-2">
      <h2 className="font-semibold">{title}</h2>
      <div role="radiogroup" aria-label={title} className="flex flex-col gap-1.5">
        {(barbell ? BARBELL : DUMBBELLS).map((c) => (
          <label key={c.mode} className="flex items-start gap-2 text-sm">
            <input
              type="radio"
              name={`weight-${exercise.id}`}
              checked={choice.mode === c.mode}
              onChange={() => choose(c.mode)}
              className="mt-0.5 accent-train-600"
            />
            <span>
              <span className="font-medium">{c.label}</span>{' '}
              <span className="text-neutral-500">{c.detail}</span>
            </span>
          </label>
        ))}
      </div>
      {barbell && choice.mode !== 'with_bar' && (
        <BarWeight
          key={choice.bar_kg}
          kg={choice.bar_kg}
          onChange={(bar) => void chooseWeightMode(exercise.id, choice.mode, bar)}
        />
      )}
      {before && from && differs && logged?.latest != null && (
        <div
          role="group"
          aria-label="Convert logged sets"
          className="flex flex-col gap-2 rounded-lg bg-neutral-100 p-3 text-sm dark:bg-neutral-800"
        >
          <p className="font-medium">Convert your {plural(logged.sets, 'logged set')} too?</p>
          <p className="text-neutral-500">
            Your last one, {kg(logged.latest, before.mode)}, becomes{' '}
            {kg(convertWeight(logged.latest, from, to), choice.mode)}. Leave them when they were
            always logged this way.
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              className="btn btn-primary flex-1"
              disabled={convert.isPending}
              onClick={() =>
                void convert.run(exercise.id, from, to).then(
                  () => setBefore(null),
                  () => {},
                )
              }
            >
              Convert them
            </button>
            <button type="button" className="btn flex-1" onClick={() => setBefore(null)}>
              Leave them
            </button>
          </div>
          <ErrorMessage error={convert.error} prefix="Couldn't convert them:" />
        </div>
      )}
    </section>
  )
}

/** The bar's weight: saved when you leave the field (anything but a weight above 0 is undone). */
function BarWeight({ kg, onChange }: { kg: number; onChange: (kg: number) => void }) {
  const [text, setText] = useState(weightInputText(kg))
  return (
    <label className="flex items-center gap-2 text-sm">
      Bar weight
      <input
        aria-label="Bar weight (kg)"
        inputMode="decimal"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onFocus={(e) => e.target.select()}
        onBlur={() => {
          const bar = parseWeight(text)
          if (bar && bar !== kg) onChange(bar)
          else setText(weightInputText(kg))
        }}
        className="input w-20 py-1 text-center"
      />
      kg
    </label>
  )
}
