import { type ReactNode, useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { BackupFileHint } from '../components/BackupFileHint'
import { FilePicker } from '../components/FilePicker'
import { DepotControls } from '../components/GainsLine'
import { DepotIcon } from '../components/icons'
import {
  BACKUP_FILE_TYPES,
  BACKUP_REMINDER_MONTHS,
  exportBackup,
  readBackupFile,
  restoreBackup,
} from '../data/backup'
import { WEEKLY_TARGETS } from '../data/line'
import { DEFAULT_SETTINGS } from '../data/db'
import type { CalendarView, DropSets, ThemeChoice, WeightChange } from '../data/types'
import { formatClock, formatDay, plural } from '../lib/format'
import { REST_CHOICES } from '../lib/rest'
import { useGainsLine } from '../line'
import { useAction } from '../lib/useAction'
import { updateSettings, useSettings } from '../settings'
import { ErrorMessage } from '../components/ErrorMessage'
import { applyTheme } from '../theme'

export function SettingsPage() {
  const settings = useSettings()
  const line = useGainsLine()
  // Coming from "Change it →" (a Gains Line bubble): straight to the weekly target.
  const { hash } = useLocation()
  const weeklyTarget = useRef<HTMLSelectElement>(null)
  useEffect(() => {
    if (hash !== '#weekly-target' || !settings) return
    weeklyTarget.current?.scrollIntoView({ block: 'center' })
    weeklyTarget.current?.focus()
  }, [hash, settings])
  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold">Settings</h1>

      <Card title="Appearance">
        <ThemePicker choice={settings?.theme ?? DEFAULT_SETTINGS.theme} />
        <p className="text-sm text-neutral-500">
          Phone: light or dark, like the rest of your phone.
        </p>
      </Card>

      <Card title="Rest timer">
        <Switch
          label="Start a rest timer after each set"
          checked={settings?.rest_timer_enabled ?? DEFAULT_SETTINGS.rest_timer_enabled}
          onChange={(on) => void updateSettings({ rest_timer_enabled: on })}
        />
        <label className="flex items-center justify-between gap-3 text-sm">
          Default rest (when an exercise has no smart default)
          <select
            value={settings?.default_rest_seconds ?? DEFAULT_SETTINGS.default_rest_seconds}
            onChange={(e) => void updateSettings({ default_rest_seconds: Number(e.target.value) })}
            className="input w-auto py-1 text-base"
          >
            {REST_CHOICES.map((s) => (
              <option key={s} value={s}>
                {formatClock(s)}
              </option>
            ))}
          </select>
        </label>
        <p className="text-sm text-neutral-500">
          Per-exercise rest times are set on each exercise's card during a workout.
        </p>
      </Card>

      <Card title="During a workout">
        <label className="flex items-center justify-between gap-3 text-sm">
          When you change the weight during an exercise
          <select
            value={settings?.weight_change ?? DEFAULT_SETTINGS.weight_change}
            onChange={(e) => void updateSettings({ weight_change: e.target.value as WeightChange })}
            className="input w-auto py-1 text-base"
          >
            <option value="ask">Ask</option>
            <option value="keep">Keep it</option>
            <option value="never">Don't keep it</option>
          </select>
        </label>
        <p className="text-sm text-neutral-500">
          Keep it: the rest of the exercise's sets start at the new weight. Don't keep it: they stay
          as planned, from last time.
        </p>
        <DropSetsChoice mode={settings?.drop_sets ?? DEFAULT_SETTINGS.drop_sets} />
        <Switch
          label="Offer supersets"
          checked={settings?.supersets ?? DEFAULT_SETTINGS.supersets}
          onChange={(on) => void updateSettings({ supersets: on })}
        />
        <p className="text-sm text-neutral-500">
          Link exercises in your routine or during a workout (“⛓ Make a superset”): you do a set of
          each in turn, and rest after the round.
        </p>
      </Card>

      <Card title="History">
        <label className="flex items-center justify-between gap-3 text-sm">
          Calendar
          <select
            value={settings?.calendar_view ?? DEFAULT_SETTINGS.calendar_view}
            onChange={(e) => void updateSettings({ calendar_view: e.target.value as CalendarView })}
            className="input w-auto py-1 text-base"
          >
            <option value="week">Week</option>
            <option value="month">Month</option>
            <option value="year">Year</option>
          </select>
        </label>
        <p className="text-sm text-neutral-500">
          How much the calendar in History shows at a time.
        </p>
      </Card>

      <Card title="Weekly goal">
        <label className="flex items-center justify-between gap-3 text-sm">
          Workouts per week
          <select
            id="weekly-target"
            ref={weeklyTarget}
            value={settings?.weekly_target ?? DEFAULT_SETTINGS.weekly_target}
            onChange={(e) => void updateSettings({ weekly_target: Number(e.target.value) })}
            className="input w-auto py-1 text-base"
          >
            {WEEKLY_TARGETS.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <h3 className="border-t border-neutral-200 pt-3 text-sm font-semibold dark:border-neutral-800">
          The Gains Line
        </h3>
        <p className="text-sm text-neutral-500">
          Every week you reach your goal adds to your streak. You earn a ticket for every 4 weeks in
          a row and for every extra workout, and a ticket saves your streak when a week falls short.
          Changing the number recalculates your whole streak.
        </p>
        {line && (
          <div className="flex flex-col gap-2 border-t border-neutral-200 pt-3 dark:border-neutral-800">
            <h3 className="flex items-center gap-1.5 text-sm font-semibold">
              <DepotIcon className="h-4 w-4" />
              The depot
            </h3>
            <DepotControls line={line} />
          </div>
        )}
      </Card>

      <Card title="Routine">
        <Link to="/routine" className="btn">
          Edit routine
        </Link>
      </Card>

      <BackupCard />
      <StorageCard />
      <AboutCard />
    </section>
  )
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="card flex flex-col gap-3 p-4" aria-label={title}>
      <h2 className="font-semibold">{title}</h2>
      {children}
    </section>
  )
}

const THEMES: { choice: ThemeChoice; label: string }[] = [
  { choice: 'phone', label: 'Phone' },
  { choice: 'light', label: 'Light' },
  { choice: 'dark', label: 'Dark' },
]

/** Light, dark, or like the phone: three buttons, the chosen one filled in. */
function ThemePicker({ choice }: { choice: ThemeChoice }) {
  return (
    <div
      role="group"
      aria-label="Theme"
      className="grid grid-cols-3 gap-1 rounded-lg bg-neutral-100 p-1 dark:bg-neutral-800"
    >
      {THEMES.map((t) => (
        <button
          key={t.choice}
          type="button"
          aria-pressed={choice === t.choice}
          onClick={() => {
            applyTheme(t.choice) // straight away, before the setting is saved
            void updateSettings({ theme: t.choice })
          }}
          className={`rounded-md py-1.5 text-sm font-medium transition ${
            choice === t.choice
              ? 'bg-train-600 text-white shadow-sm'
              : 'text-neutral-600 hover:text-neutral-900 dark:text-neutral-300 dark:hover:text-white'
          }`}
        >
          {t.label}
        </button>
      ))}
    </div>
  )
}

/** Drop sets: a switch, then (when on) for which exercises: the ones you pick, or all. */
function DropSetsChoice({ mode }: { mode: DropSets }) {
  const options: { mode: DropSets; label: string; detail: string }[] = [
    {
      mode: 'picked',
      label: 'Only on exercises I pick',
      detail: 'Switch them on in an exercise’s advanced settings.',
    },
    {
      mode: 'all',
      label: 'On every exercise',
      detail: 'Switch them off in an exercise’s advanced settings.',
    },
  ]
  return (
    <>
      <Switch
        label="Offer drop sets"
        checked={mode !== 'off'}
        onChange={(on) => void updateSettings({ drop_sets: on ? 'picked' : 'off' })}
      />
      {mode !== 'off' && (
        <div role="radiogroup" aria-label="Drop sets on" className="flex flex-col gap-1.5">
          {options.map((o) => (
            <label key={o.mode} className="flex items-start gap-2 text-sm">
              <input
                type="radio"
                name="drop-sets"
                checked={mode === o.mode}
                onChange={() => void updateSettings({ drop_sets: o.mode })}
                className="mt-0.5 accent-train-600"
              />
              <span>
                <span className="font-medium">{o.label}</span>
                <span className="text-neutral-500"> {o.detail}</span>
              </span>
            </label>
          ))}
        </div>
      )}
      <p className="text-sm text-neutral-500">
        After a set, “↓ Drop set” lowers the weight and you keep going, without a rest.
      </p>
    </>
  )
}

function Switch({
  label,
  checked,
  onChange,
}: {
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between gap-3 text-left text-sm"
    >
      {label}
      <span
        aria-hidden="true"
        className={`relative h-6 w-11 shrink-0 rounded-full transition ${checked ? 'bg-done-600' : 'bg-neutral-300 dark:bg-neutral-700'}`}
      >
        <span
          className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-[left] ${checked ? 'left-5.5' : 'left-0.5'}`}
        />
      </span>
    </button>
  )
}

function BackupCard() {
  const settings = useSettings()
  const [message, setMessage] = useState<string | null>(null)
  const exporting = useAction(async () => {
    const backup = await exportBackup()
    if (backup) setMessage(`Backup made: ${plural(backup.workouts.length, 'workout')}.`)
  })
  const restoring = useAction(async (file: File) => {
    const backup = await readBackupFile(file)
    if (!window.confirm('Replace everything on this phone with this backup?')) return
    await restoreBackup(backup)
    setMessage(
      `Restored ${plural(backup.workouts.length, 'workout')} from ${backup.exported_at.slice(0, 10)}.`,
    )
  })
  const error = exporting.error ?? restoring.error
  const last = settings?.last_backup_at

  return (
    <Card title="Backup">
      <p className="text-sm text-neutral-500">
        Your data only lives on this phone. Export a backup now and then, and keep the file
        somewhere safe (e.g. Google Drive). The same file restores everything on a new phone, and
        each part of it opens in a spreadsheet.
      </p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="btn btn-primary"
          disabled={exporting.isPending}
          onClick={() => void exporting.run().catch(() => {})}
        >
          Export backup
        </button>
        <FilePicker
          label="Import backup"
          accept={BACKUP_FILE_TYPES}
          disabled={restoring.isPending}
          onFile={(file) => void restoring.run(file).catch(() => {})}
        />
      </div>
      <BackupFileHint />
      {message && (
        <p role="status" className="text-sm text-done-700 dark:text-done-500">
          {message}
        </p>
      )}
      <ErrorMessage error={error} />
      <p className="text-sm text-neutral-500">
        Last backup: {last ? formatDay(last.slice(0, 10)) : 'none yet'}
      </p>
      <label className="flex items-center justify-between gap-3 text-sm">
        Remind me to back up
        <select
          value={settings?.backup_reminder_months ?? DEFAULT_SETTINGS.backup_reminder_months}
          onChange={(e) => void updateSettings({ backup_reminder_months: Number(e.target.value) })}
          className="input w-auto py-1 text-base"
        >
          {BACKUP_REMINDER_MONTHS.map((m) => (
            <option key={m} value={m}>
              {m === 0
                ? 'Never'
                : m === 1
                  ? 'Every month'
                  : m === 12
                    ? 'Every year'
                    : `Every ${m} months`}
            </option>
          ))}
        </select>
      </label>
    </Card>
  )
}

function StorageCard() {
  return (
    <Card title="Storage">
      <p className="text-sm text-neutral-500">
        Your data stays in the app until you uninstall it (or clear its storage), so export a backup
        before you do.
      </p>
    </Card>
  )
}

/** Credits, as the drawings' licence (CC BY-SA 4.0) asks. */
function AboutCard() {
  const link = (href: string, text: string) => (
    <a href={href} target="_blank" rel="noreferrer" className="underline">
      {text}
    </a>
  )
  return (
    <Card title="About">
      <p className="text-sm text-neutral-500">
        Exercise drawings: {link('https://github.com/bryllim/workout-guide', 'Workout Guide')} by
        Bryl Lim, based on {link('https://github.com/everkinetic/data', 'Everkinetic')}, under{' '}
        {link('https://creativecommons.org/licenses/by-sa/4.0/', 'CC BY-SA 4.0')}; recoloured to fit
        the app's theme. Exercise details (muscles, equipment):{' '}
        {link('https://github.com/yuhonas/free-exercise-db', 'free-exercise-db')} (public domain).
      </p>
      <Link
        to="/privacy"
        className="text-sm font-medium text-train-600 underline dark:text-train-500"
      >
        Privacy policy
      </Link>
    </Card>
  )
}
