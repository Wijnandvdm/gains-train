// The passport on the Progress tab: stamps you've earned (newest first) and the next one of
// each kind, or every stamp grouped by kind. Tap a stamp for what it's for, with a link to the
// workout that earned it (under its own row: a bubble would be cut off in the row that scrolls
// sideways). A workout in History shows the stamps it earned. The rules live in data/passport.ts.
import { Fragment, useState } from 'react'
import { Link } from 'react-router-dom'
import type { Passport as PassportData, Stamp, StampKind } from '../data/passport'
import { formatDay, formatShortDay, plural } from '../lib/format'
import { usePassport } from '../passport'

const KINDS: { kind: StampKind; name: string; unit: string }[] = [
  { kind: 'rides', name: 'Rides', unit: 'rides' },
  { kind: 'weight', name: 'Weight hauled', unit: 'tonnes' },
  { kind: 'prs', name: 'Personal records', unit: 'PRs' },
  { kind: 'big3', name: 'Big three: bench, squat & deadlift', unit: 'kg' },
  { kind: 'streak', name: 'Gains Line', unit: 'in a row' },
  { kind: 'steam', name: 'Full steam ahead', unit: 'weeks' },
  { kind: 'explorer', name: 'Explorer', unit: 'explored' },
  { kind: 'hours', name: 'Odd hours', unit: 'train' },
  { kind: 'express', name: 'Express', unit: 'days' },
  { kind: 'holiday', name: 'Holiday specials', unit: 'special' },
  { kind: 'features', name: 'Off the beaten track', unit: 'found' },
  { kind: 'gear', name: 'Train yard', unit: 'rides' },
  { kind: 'collection', name: 'Stamp collection', unit: 'stamps' },
]
const unitOf = (stamp: Stamp) => stamp.unit ?? KINDS.find((k) => k.kind === stamp.kind)!.unit
/** Stamps you earn once and then keep counting (×3). */
const repeats = (stamp: Stamp) => stamp.times !== undefined

/** What a stamp is for, and when you earned it or how far you are. */
function stampStory(stamp: Stamp, progress: number): string {
  const g = stamp.goal
  const rule = {
    rides:
      (g === 1 ? 'Your first finished workout.' : `${g} finished workouts.`) +
      (stamp.note ? ` ${stamp.note}` : ''),
    weight: `${g} tonnes lifted in total (weight × reps over all your workouts), as much as ${stamp.detail.toLowerCase()}.`,
    prs:
      g === 1
        ? 'Your first personal record: beating your best on an exercise.'
        : `${g} workouts where you beat your best on an exercise.`,
    streak: `Your weekly goal reached ${g} weeks in a row.`,
    steam: `One exercise stronger every week, ${g} weeks in a row.`,
    big3: `Bench press, squat and deadlift, each lifted at ${g} kg or more (a set of at least 1 rep; sumo deadlifts count too).`,
    explorer:
      stamp.badge === 'All'
        ? 'Every exercise in the library, done at least once.'
        : `${g} different exercises from the library, done at least once.`,
    // The stamps you can earn again say what they're for themselves (stamp.detail, above).
    hours: stamp.detail,
    express: stamp.detail,
    holiday: stamp.detail,
    features: stamp.detail,
    gear: stamp.detail,
    collection: `${stamp.detail[0]!.toUpperCase()}${stamp.detail.slice(1)}.`,
  }[stamp.kind]
  if (repeats(stamp)) {
    const again = stamp.repeatable ? ' ↻ Repeatable' : ''
    return `${stamp.detail} ${repeatStatus(stamp, progress)}${again}`
  }
  const status = stamp.earnedOn
    ? `Earned ${formatDay(stamp.earnedOn)}.`
    : stamp.kind === 'streak' || stamp.kind === 'steam'
      ? `Best so far: ${progress}.`
      : stamp.lifts
        ? liftsSoFar(stamp.lifts)
        : `So far: ${progress} of ${g}.`
  return `${rule} ${status}`
}

/** The big three: which lifts got there already. */
function liftsSoFar(lifts: string[]): string {
  if (lifts.length === 0) return 'None of the three at this weight yet.'
  const [last, ...rest] = [...lifts].reverse()
  const list = rest.length ? `${rest.reverse().join(', ')} and ${last}` : last
  return `So far: ${list} (${lifts.length} of 3).`
}

function repeatStatus(stamp: Stamp, progress: number): string {
  if (!stamp.earnedOn) {
    if (stamp.soFar !== undefined) return `So far: ${stamp.soFar} of ${stamp.goal}.`
    return stamp.goal > 1 ? `Most so far: ${plural(progress, 'day')} in a row.` : 'Not yet.'
  }
  // Earned on your first backup; it also tells when your latest was.
  if (stamp.id === 'features-backup' && stamp.latestOn && stamp.latestOn !== stamp.earnedOn) {
    return `Earned ${formatDay(stamp.earnedOn)}. Your latest backup: ${formatDay(stamp.latestOn)}.`
  }
  const times = stamp.times ?? 1
  return times === 1
    ? `Earned ${formatDay(stamp.earnedOn)}.`
    : `First on ${formatDay(stamp.earnedOn)}; ${times} times so far.`
}

export function Passport() {
  const data = usePassport()
  const [all, setAll] = useState(false)
  const [open, setOpen] = useState<string | null>(null) // the stamp explained
  if (!data) return null
  const list = { data, open, onOpen: (id: string) => setOpen(open === id ? null : id) }
  // Counted like End of the line: the stamp-collection stamps are about your stamps, not part of them.
  const counted = data.stamps.filter((s) => s.kind !== 'collection')
  const earned = counted.filter((s) => s.earnedOn)

  return (
    <section aria-labelledby="passport-heading" className="card flex flex-col gap-3 p-3">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="passport-heading" className="font-semibold">
          Passport
        </h2>
        <span className="text-sm text-neutral-500">
          {earned.length} of {counted.length} stamps
        </span>
      </div>

      {all ? (
        KINDS.map(({ kind, name }) => (
          <div key={kind} className="flex flex-col gap-2">
            <h3 className="text-sm font-medium text-neutral-500">{name}</h3>
            <StampList stamps={data.stamps.filter((s) => s.kind === kind)} {...list} wrap />
          </div>
        ))
      ) : (
        <StampList stamps={highlights(data)} {...list} />
      )}

      <button
        type="button"
        onClick={() => setAll(!all)}
        className="self-start text-sm text-neutral-500 underline"
      >
        {all ? 'Show less' : 'Show all stamps'}
      </button>
    </section>
  )
}

/** Earned stamps, newest first, then the next one to earn of each kind. */
function highlights(data: PassportData): Stamp[] {
  const earned = data.stamps
    .filter((s) => s.earnedOn)
    .sort((a, b) => b.earnedOn!.localeCompare(a.earnedOn!))
  const next = KINDS.flatMap(({ kind }) => {
    const stamp = data.stamps.find((s) => s.kind === kind && !s.earnedOn)
    return stamp ? [stamp] : []
  })
  return [...earned, ...next]
}

function StampList({
  stamps,
  data,
  open,
  onOpen,
  wrap = false,
  from,
}: {
  stamps: Stamp[]
  data: PassportData
  /** The stamp whose explanation shows (under its row, when it's in this list). */
  open: string | null
  onOpen: (id: string) => void
  wrap?: boolean
  /** The workout page it's on: no link to that workout itself. */
  from?: string
}) {
  const explained = stamps.find((s) => s.id === open)
  const note = explained && <StampNote stamp={explained} data={data} from={from} />
  return (
    <div className="flex flex-col gap-2">
      <ul
        className={
          wrap
            ? // A grid that fills gaps with later stamps (dense): the explanation takes a whole
              // row right after the tapped stamp, and the rest of that stamp's row moves up
              // before it. So it shows under the stamp's own row.
              'grid grid-flow-row-dense grid-cols-[repeat(auto-fill,5.25rem)] justify-between gap-3'
            : 'scrollbar-none -mx-3 flex gap-3 overflow-x-auto px-3 pt-2 pb-1'
        }
      >
        {stamps.map((stamp, i) => (
          <Fragment key={stamp.id}>
            <li>
              <button
                type="button"
                aria-expanded={open === stamp.id}
                onClick={() => onOpen(stamp.id)}
                className={`rounded-lg p-0.5 ${open === stamp.id ? 'bg-neutral-100 dark:bg-neutral-800' : ''}`}
              >
                <StampBadge
                  stamp={stamp}
                  progress={data.progress[stamp.kind]}
                  tilt={i % 2 ? 6 : -8}
                />
              </button>
            </li>
            {wrap && stamp.id === open && <li className="col-span-full">{note}</li>}
          </Fragment>
        ))}
      </ul>
      {!wrap && note}
    </div>
  )
}

/** What a stamp is for, and links to the workouts that earned it (the first and the latest). */
function StampNote({ stamp, data, from }: { stamp: Stamp; data: PassportData; from?: string }) {
  const first = stamp.earnedBy
  const latest = stamp.againBy !== first ? stamp.againBy : null
  const links = [
    first && { id: first, label: latest ? 'First workout →' : 'Open workout →' },
    latest && { id: latest, label: 'Latest →' },
  ].filter((l): l is { id: string; label: string } => !!l && l.id !== from)
  return (
    <p role="note" className="rounded-lg bg-neutral-100 px-3 py-2 text-sm dark:bg-neutral-800">
      <span className="font-semibold">{stamp.title}:</span>{' '}
      {stampStory(stamp, data.progress[stamp.kind])}
      {links.map(({ id, label }) => (
        <Fragment key={id}>
          {' '}
          <Link to={`/history/${id}`} className="font-medium whitespace-nowrap underline">
            {label}
          </Link>
        </Fragment>
      ))}
    </p>
  )
}

/** The stamps a workout earned, for its page in History. */
export function WorkoutStamps({ workoutId }: { workoutId: string }) {
  const data = usePassport()
  const [open, setOpen] = useState<string | null>(null)
  const stamps = data?.stamps.filter(
    (s) => s.earnedBy === workoutId || s.allBy?.includes(workoutId),
  )
  if (!data || !stamps?.length) return null
  return (
    <section aria-label="Stamps earned" className="card flex flex-col gap-2 p-3">
      <h2 className="font-semibold">Stamps earned</h2>
      <StampList
        stamps={stamps}
        data={data}
        open={open}
        onOpen={(id) => setOpen(open === id ? null : id)}
        wrap
        from={workoutId}
      />
    </section>
  )
}

/** A rubber stamp: double ring in the kind's ink, a little crooked. Unearned: dashed and grey. */
export function StampBadge({
  stamp,
  progress,
  tilt = -8,
}: {
  stamp: Stamp
  progress?: number
  tilt?: number
}) {
  const earned = stamp.earnedOn !== null
  const value =
    stamp.badge ??
    (stamp.kind === 'weight' ? `${stamp.goal}t` : stamp.goal === 1 ? '1st' : String(stamp.goal))
  const times = earned && (stamp.times ?? 1) > 1 ? stamp.times! : null
  // Stamps you can earn again explain themselves when tapped; their name says enough here.
  const name = repeats(stamp) ? stamp.title : `${stamp.title} (${stamp.detail})`
  const label = earned
    ? `${name}, earned ${formatShortDay(stamp.earnedOn!)}${times ? `, ${times} times` : ''}`
    : repeats(stamp) && stamp.goal === 1
      ? `${name}: not yet`
      : stamp.lifts
        ? `${name}: ${stamp.lifts.length} of 3 exercises`
        : `${name}: ${stamp.soFar ?? progress ?? 0} of ${stamp.goal}`
  // Words (Night, Xmas) in smaller letters than numbers, to fit the ring.
  const word = /^[^0-9]/.test(value) && value.length > 3

  return (
    <div
      role="img"
      aria-label={label}
      className="flex w-20 flex-col items-center gap-1 text-center"
    >
      <div
        aria-hidden="true"
        className={`relative grid h-16 w-16 place-items-center rounded-full border-[3px] ${
          earned
            ? 'shadow-[inset_0_0_0_3px_var(--chart-surface),inset_0_0_0_5px_currentColor]'
            : 'border-dashed border-neutral-300 text-neutral-400 dark:border-neutral-700 dark:text-neutral-500'
        }`}
        style={earned ? { color: `var(--ink-${stamp.kind})`, rotate: `${tilt}deg` } : undefined}
      >
        <span className="flex flex-col leading-none">
          <span className={`${word ? 'text-sm' : 'text-lg'} font-black tabular-nums`}>{value}</span>
          <span className="text-[8px] font-bold tracking-wider uppercase">{unitOf(stamp)}</span>
        </span>
        {times && (
          // How often you earned it: a little tag on the ring, in the stamp's ink.
          <span className="absolute -top-1.5 -right-2.5 rounded-full bg-current px-1.5 py-0.5 text-[10px] leading-none font-bold">
            <span className="text-white dark:text-neutral-950">×{times}</span>
          </span>
        )}
      </div>
      <span
        aria-hidden="true"
        className="line-clamp-2 text-[11px] leading-tight text-neutral-600 dark:text-neutral-300"
      >
        {stamp.kind === 'weight' && !repeats(stamp) ? stamp.detail : stamp.title}
      </span>
      <span aria-hidden="true" className="text-[11px] leading-tight text-neutral-500 tabular-nums">
        {earned
          ? formatShortDay(stamp.earnedOn!)
          : repeats(stamp) && stamp.goal === 1
            ? 'not yet'
            : stamp.lifts
              ? `${stamp.lifts.length}/3`
              : `${stamp.soFar ?? progress ?? 0}/${stamp.goal}`}
      </span>
    </div>
  )
}
