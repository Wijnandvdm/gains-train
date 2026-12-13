// One side at a time, chosen per exercise on its page (in its advanced settings): left and right
// logged as one set (as out of the box), or each side its own set, in the order you like. The
// rules live in data/sides.ts.
import { chooseSides, SIDE_ORDER_LABELS, SIDE_ORDERS, useSideChoice } from '../data/sides'
import type { ExerciseSummary } from '../data/types'

export function SideChoice({ exercise }: { exercise: ExerciseSummary }) {
  const order = useSideChoice(exercise.id)
  if (order === undefined) return null // still loading
  const options = [
    {
      order: null,
      label: 'Left and right as one set',
      detail: 'Do both sides, log the reps of one side (10 each arm: log 10).',
    },
    ...SIDE_ORDERS.map((o) => ({ order: o, label: SIDE_ORDER_LABELS[o], detail: '' })),
  ]
  return (
    <section className="flex flex-col gap-2">
      <h2 className="font-semibold">Sides</h2>
      <p className="text-sm text-neutral-500">
        Log each side as its own set, to see an uneven left and right. Every planned set is then
        done on both sides. That doubles the sets, and workout totals count both sides; the per-set
        numbers in Progress stay comparable.
      </p>
      <div role="radiogroup" aria-label="Sides" className="flex flex-col gap-1.5">
        {options.map((o) => (
          <label key={o.order ?? 'both'} className="flex items-start gap-2 text-sm">
            <input
              type="radio"
              name={`sides-${exercise.id}`}
              checked={order === o.order}
              onChange={() => void chooseSides(exercise.id, o.order)}
              className="mt-0.5 accent-train-600"
            />
            <span>
              <span className="font-medium">{o.label}</span>
              {o.detail && <span className="text-neutral-500"> {o.detail}</span>}
            </span>
          </label>
        ))}
      </div>
    </section>
  )
}
