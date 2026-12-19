// Drop sets for one exercise, on its page (in its advanced settings). Only there when drop sets
// are on in Settings. The rules live in data/dropSets.ts.
import { chooseDropSets } from '../data/dropSets'
import type { ExerciseSummary } from '../data/types'

export function DropSetChoice({ exercise, on }: { exercise: ExerciseSummary; on: boolean }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="font-semibold">Drop sets</h2>
      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          checked={on}
          onChange={(e) => void chooseDropSets(exercise.id, e.target.checked)}
          className="mt-0.5 accent-train-600"
        />
        <span>
          <span className="font-medium">Offer a drop set after each set</span>
          <span className="text-neutral-500">
            {' '}
            Straight after a set, lower the weight (about a fifth) and keep going, without a rest.
            It shows as 2↓ under set 2, counts for the workout’s volume, but not as a planned set
            nor for records.
          </span>
        </span>
      </label>
    </section>
  )
}
