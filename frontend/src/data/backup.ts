/**
 * Backups: everything on the device in one file, and restoring from it. The data only lives
 * on your phone, so this file is your safety net (and how you move to a new phone).
 *
 * The file is a zip of CSV tables, so every part opens in a spreadsheet:
 *   workouts.csv          one row per set (readable columns first, ids last); a set's side
 *                         (L or R) for exercises done one side at a time (since 4), and
 *                         whether it's a drop set (since 5), and whether its exercise is in a
 *                         superset with the one above (since 6)
 *   routine.csv           one row per exercise in each routine day; whether it's in a superset
 *                         with the one above (since 6)
 *   custom-exercises.csv  your own exercises
 *   rest-times.csv        your rest time per exercise
 *   machine-settings.csv  your machine settings per exercise, one row per setting (since 3)
 *   dumbbells.csv         what the weight you log means per dumbbell or barbell exercise, as
 *                         you chose it, with the bar's weight for barbells (since 3)
 *   sides.csv             the order of the sides, per exercise done one side at a time (since 4)
 *   drop-sets.csv         drop sets on or off, per exercise you chose for (since 5)
 *   settings.csv          your settings, plus the file's format, version and date
 */
import { readCsv, toCsv } from '../lib/csv'
import { saveFile } from '../lib/saveFile'
import {
  db,
  DEFAULT_SETTINGS,
  getSettings,
  getStoredRoutine,
  type MachineSettings,
  type RestPref,
  updateSettings,
} from './db'
import { WEIGHT_MODES, type WeightChoice, type WeightMode } from './weightModes'
import { SIDE_ORDERS, type SideChoice, type SideOrder } from './sides'
import type { DropSetChoice } from './dropSets'
import { loadLibrary } from './library'
import { syncWithLibrary } from './migrate'
import type {
  ExerciseSummary,
  Settings,
  StoredRoutine,
  StoredWorkout,
  StoredWorkoutExercise,
} from './types'

const BACKUP_FORMAT = 'gains-train-backup'
const BACKUP_VERSION = 6
/** What the import file picker accepts: backups (.zip). */
export const BACKUP_FILE_TYPES = '.zip,application/zip'
/** Reminder choices in months (0 = never). */
export const BACKUP_REMINDER_MONTHS = [1, 3, 6, 12, 0]

export type Backup = {
  format: typeof BACKUP_FORMAT
  version: number
  exported_at: string
  workouts: StoredWorkout[]
  custom_exercises: ExerciseSummary[]
  rest_prefs: RestPref[]
  /** Since version 3; older backups have none. */
  machine_settings: MachineSettings[]
  /** Since version 3; older backups have none. */
  dumbbell_modes: WeightChoice[]
  /** Since version 4; older backups have none. */
  side_orders: SideChoice[]
  /** Since version 5; older backups have none. */
  drop_set_choices: DropSetChoice[]
  routine: StoredRoutine | null
  settings: Settings
}

export class BackupError extends Error {}

async function createBackup(now = new Date()): Promise<Backup> {
  const settings = await getSettings()
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exported_at: now.toISOString(),
    workouts: await db.workouts.toArray(),
    custom_exercises: await db.customExercises.toArray(),
    rest_prefs: await db.restPrefs.toArray(),
    machine_settings: await db.machineSettings.toArray(),
    dumbbell_modes: await db.dumbbellModes.toArray(),
    side_orders: await db.sideOrders.toArray(),
    drop_set_choices: await db.dropSetChoices.toArray(),
    routine: await getStoredRoutine(),
    settings: {
      ...settings,
      // This one, if it's your first. From before this was kept, only the last one is known.
      first_backup_at: settings.first_backup_at ?? settings.last_backup_at ?? now.toISOString(),
    },
  }
}

export function backupFileName(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `gains-train-backup-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.zip`
}

/**
 * Make a backup and hand it to you (share sheet or download). Returns the backup, or null
 * when you closed the share sheet without saving it. Remembers when you last backed up.
 */
export async function exportBackup(now = new Date()): Promise<Backup | null> {
  const backup = await createBackup(now)
  const saved = await saveFile(backupFileName(now), await backupToZip(backup), 'application/zip')
  if (!saved) return null
  await updateSettings({
    last_backup_at: backup.exported_at,
    first_backup_at: backup.settings.first_backup_at,
    backup_reminded_at: null,
  })
  return backup
}

/** The zip library, loaded only when you export or import a backup. */
const zipLibrary = () => import('fflate')

// --- Writing ------------------------------------------------------------------------------

const WORKOUT_COLUMNS = [
  'date',
  'workout',
  'exercise',
  'set',
  'weight_kg',
  'reps',
  'side',
  'warm_up',
  'drop',
  'set_notes',
  'done_at',
  'status',
  'started_at',
  'ended_at',
  'workout_notes',
  'exercise_notes',
  'superset',
  'workout_id',
  'routine_day_id',
  'import_key',
  'exercise_id',
  'workout_exercise_id',
  'exercise_position',
  'set_id',
]
const ROUTINE_COLUMNS = ['day', 'exercise', 'sets', 'superset', 'day_id', 'exercise_id']
const CUSTOM_COLUMNS = [
  'name',
  'equipment',
  'category',
  'level',
  'mechanic',
  'force',
  'primary_muscles',
  'secondary_muscles',
  'id',
]
const REST_COLUMNS = ['exercise', 'rest_seconds', 'exercise_id']
const MACHINE_COLUMNS = ['exercise', 'setting', 'value', 'exercise_id']
const DUMBBELL_COLUMNS = ['exercise', 'dumbbells', 'bar_kg', 'exercise_id']
const SIDES_COLUMNS = ['exercise', 'sides', 'exercise_id']
const DROP_SETS_COLUMNS = ['exercise', 'drop_sets', 'exercise_id']
const SETTINGS_COLUMNS = ['setting', 'value']

const text = (v: string | number | null | undefined) =>
  v === null || v === undefined ? '' : String(v)
const yesNo = (v: boolean) => (v ? 'yes' : 'no')
/** Lists inside one cell: muscles separated by "; ", instruction steps one per line. */
const LIST = '; '

async function backupToZip(backup: Backup): Promise<Uint8Array> {
  const { strToU8, zipSync } = await zipLibrary()
  const library = await loadLibrary().catch(() => new Map<string, ExerciseSummary>())
  const customs = new Map(backup.custom_exercises.map((c) => [c.id, c]))
  const nameOf = (id: string) => library.get(id)?.name ?? customs.get(id)?.name ?? id

  const workouts = backup.workouts.flatMap((w) => {
    const common = {
      date: w.performed_on,
      workout: text(w.name),
      status: w.status,
      started_at: text(w.started_at),
      ended_at: text(w.ended_at),
      workout_notes: text(w.notes),
      workout_id: w.id,
      routine_day_id: text(w.routine_day_id),
      import_key: text(w.import_key),
    }
    if (w.exercises.length === 0) return [common]
    return w.exercises.flatMap((we) => {
      const exercise = {
        ...common,
        exercise: nameOf(we.exercise_id),
        exercise_notes: text(we.notes),
        superset: yesNo(!!we.superset),
        exercise_id: we.exercise_id,
        workout_exercise_id: we.id,
        exercise_position: text(we.position),
      }
      if (we.sets.length === 0) return [exercise]
      return we.sets.map((s) => ({
        ...exercise,
        set: text(s.position),
        weight_kg: text(s.weight_kg),
        reps: text(s.reps),
        side: text(s.side),
        warm_up: yesNo(s.is_warmup),
        drop: yesNo(!!s.is_drop),
        set_notes: text(s.notes),
        done_at: text(s.completed_at),
        set_id: s.id,
      }))
    })
  })

  const routine = (backup.routine?.days ?? []).flatMap((d) =>
    d.exercises.length === 0
      ? [{ day: d.name, day_id: d.id }]
      : d.exercises.map((e) => ({
          day: d.name,
          exercise: nameOf(e.exercise_id),
          sets: text(e.sets),
          superset: yesNo(!!e.superset),
          day_id: d.id,
          exercise_id: e.exercise_id,
        })),
  )

  const custom = backup.custom_exercises.map((c) => ({
    name: c.name,
    equipment: text(c.equipment),
    category: text(c.category),
    level: text(c.level),
    mechanic: text(c.mechanic),
    force: text(c.force),
    primary_muscles: c.primary_muscles.join(LIST),
    secondary_muscles: c.secondary_muscles.join(LIST),
    id: c.id,
  }))

  const rest = backup.rest_prefs.map((r) => ({
    exercise: nameOf(r.exercise_id),
    rest_seconds: text(r.rest_seconds),
    exercise_id: r.exercise_id,
  }))

  const machine = backup.machine_settings.flatMap((m) =>
    m.settings.map((s) => ({
      exercise: nameOf(m.exercise_id),
      setting: s.name,
      value: s.value,
      exercise_id: m.exercise_id,
    })),
  )

  const dumbbells = backup.dumbbell_modes.map((d) => ({
    exercise: nameOf(d.exercise_id),
    dumbbells: d.mode,
    bar_kg: text(d.bar_kg),
    exercise_id: d.exercise_id,
  }))
  const sides = backup.side_orders.map((d) => ({
    exercise: nameOf(d.exercise_id),
    sides: d.order,
    exercise_id: d.exercise_id,
  }))
  const dropSets = backup.drop_set_choices.map((d) => ({
    exercise: nameOf(d.exercise_id),
    drop_sets: yesNo(d.on),
    exercise_id: d.exercise_id,
  }))

  const s = backup.settings
  const settings = Object.entries({
    format: backup.format,
    version: text(backup.version),
    exported_at: backup.exported_at,
    setup_completed_at: text(s.setup_completed_at),
    theme: s.theme,
    rest_timer_enabled: yesNo(s.rest_timer_enabled),
    default_rest_seconds: text(s.default_rest_seconds),
    weight_change: s.weight_change,
    weekly_target: text(s.weekly_target),
    depot_weeks: s.depot_weeks.join(LIST),
    backup_reminder_months: text(s.backup_reminder_months),
    first_backup_at: text(s.first_backup_at),
    drop_sets: s.drop_sets,
    calendar_view: s.calendar_view,
    supersets: yesNo(s.supersets),
  }).map(([setting, value]) => ({ setting, value }))

  return zipSync({
    'workouts.csv': strToU8(toCsv(WORKOUT_COLUMNS, workouts)),
    'routine.csv': strToU8(toCsv(ROUTINE_COLUMNS, routine)),
    'custom-exercises.csv': strToU8(toCsv(CUSTOM_COLUMNS, custom)),
    'rest-times.csv': strToU8(toCsv(REST_COLUMNS, rest)),
    'machine-settings.csv': strToU8(toCsv(MACHINE_COLUMNS, machine)),
    'dumbbells.csv': strToU8(toCsv(DUMBBELL_COLUMNS, dumbbells)),
    'sides.csv': strToU8(toCsv(SIDES_COLUMNS, sides)),
    'drop-sets.csv': strToU8(toCsv(DROP_SETS_COLUMNS, dropSets)),
    'settings.csv': strToU8(toCsv(SETTINGS_COLUMNS, settings)),
  })
}

// --- Reading ------------------------------------------------------------------------------

const orNull = (v: string | undefined) => (v === undefined || v === '' ? null : v)
function num(v: string | undefined, what: string): number | null {
  if (v === undefined || v === '') return null
  const n = Number(v)
  if (!Number.isFinite(n)) throw new BackupError(`The backup is damaged (${what}: "${v}").`)
  return n
}
const list = (v: string | undefined) =>
  v
    ? v
        .split(LIST.trim())
        .map((x) => x.trim())
        .filter(Boolean)
    : []

function table(
  files: Record<string, Uint8Array>,
  name: string,
  required: string[],
  strFromU8: (bytes: Uint8Array) => string,
) {
  const file = files[name]
  if (!file) throw new BackupError(`The backup is incomplete (${name} is missing).`)
  try {
    return readCsv(strFromU8(file), required)
  } catch (e) {
    throw new BackupError(`The backup is damaged (${name}: ${(e as Error).message}).`)
  }
}

async function zipToBackup(bytes: Uint8Array): Promise<Backup> {
  const { strFromU8, unzipSync } = await zipLibrary()
  let files: Record<string, Uint8Array>
  try {
    files = unzipSync(bytes)
  } catch {
    throw new BackupError("This isn't a Gains Train backup file.")
  }
  if (!files['settings.csv']) throw new BackupError("This isn't a Gains Train backup file.")
  const settingsRows = table(files, 'settings.csv', SETTINGS_COLUMNS, strFromU8)
  const setting = Object.fromEntries(settingsRows.map((r) => [r.setting!, r.value!]))
  if (setting.format !== BACKUP_FORMAT)
    throw new BackupError("This isn't a Gains Train backup file.")
  const version = num(setting.version, 'version') ?? BACKUP_VERSION
  if (version > BACKUP_VERSION) {
    throw new BackupError('This backup was made by a newer version of the app. Update first.')
  }

  // Workouts: rows grouped by workout, then by exercise, in file order.
  const workouts = new Map<string, StoredWorkout>()
  const exercises = new Map<string, StoredWorkoutExercise>()
  for (const r of table(files, 'workouts.csv', ['date', 'workout_id'], strFromU8)) {
    let w = workouts.get(r.workout_id!)
    if (!w) {
      if (!r.workout_id || !/^\d{4}-\d{2}-\d{2}$/.test(r.date!)) {
        throw new BackupError('The backup is damaged (a workout is incomplete).')
      }
      w = {
        id: r.workout_id!,
        name: orNull(r.workout),
        routine_day_id: orNull(r.routine_day_id),
        performed_on: r.date!,
        status: r.status === 'in_progress' ? 'in_progress' : 'completed',
        started_at: orNull(r.started_at),
        ended_at: orNull(r.ended_at),
        notes: orNull(r.workout_notes),
        import_key: orNull(r.import_key),
        exercises: [],
        exercise_ids: [],
      }
      workouts.set(w.id, w)
    }
    if (!r.workout_exercise_id) continue
    let we = exercises.get(r.workout_exercise_id)
    if (!we) {
      we = {
        id: r.workout_exercise_id,
        exercise_id: r.exercise_id!,
        position: num(r.exercise_position, 'exercise_position') ?? w.exercises.length + 1,
        notes: orNull(r.exercise_notes),
        sets: [],
        ...(r.superset === 'yes' && { superset: true }),
      }
      exercises.set(we.id, we)
      w.exercises.push(we)
      if (!w.exercise_ids.includes(we.exercise_id)) w.exercise_ids.push(we.exercise_id)
    }
    if (!r.set_id) continue
    we.sets.push({
      id: r.set_id,
      workout_exercise_id: we.id,
      position: num(r.set, 'set') ?? we.sets.length + 1,
      weight_kg: num(r.weight_kg, 'weight_kg'),
      reps: num(r.reps, 'reps'),
      is_warmup: r.warm_up === 'yes',
      notes: orNull(r.set_notes),
      completed_at: orNull(r.done_at),
      ...((r.side === 'L' || r.side === 'R') && { side: r.side }),
      ...(r.drop === 'yes' && { is_drop: true }),
    })
  }

  // Routine: rows grouped by day, in file order.
  const days = new Map<string, StoredRoutine['days'][number]>()
  for (const r of table(files, 'routine.csv', ['day', 'day_id'], strFromU8)) {
    let day = days.get(r.day_id!)
    if (!day) {
      day = { id: r.day_id!, name: r.day!, exercises: [] }
      days.set(day.id, day)
    }
    if (r.exercise_id)
      day.exercises.push({
        exercise_id: r.exercise_id,
        sets: num(r.sets, 'sets') ?? 3,
        ...(r.superset === 'yes' && { superset: true }),
      })
  }

  const custom_exercises = table(files, 'custom-exercises.csv', ['id', 'name'], strFromU8).map(
    (r): ExerciseSummary => ({
      id: r.id!,
      name: r.name!,
      equipment: orNull(r.equipment),
      category: orNull(r.category),
      level: orNull(r.level),
      mechanic: orNull(r.mechanic),
      force: orNull(r.force),
      is_custom: true,
      primary_muscles: list(r.primary_muscles),
      secondary_muscles: list(r.secondary_muscles),
      image_urls: [],
    }),
  )

  const rest_prefs = table(files, 'rest-times.csv', ['exercise_id', 'rest_seconds'], strFromU8).map(
    (r) => ({
      exercise_id: r.exercise_id!,
      rest_seconds: num(r.rest_seconds, 'rest_seconds') ?? 0,
    }),
  )

  // Since version 3: one row per setting, gathered per exercise.
  const machine = new Map<string, MachineSettings>()
  if (files['machine-settings.csv']) {
    for (const r of table(files, 'machine-settings.csv', ['exercise_id'], strFromU8)) {
      const m = machine.get(r.exercise_id!) ?? { exercise_id: r.exercise_id!, settings: [] }
      m.settings.push({ name: r.setting ?? '', value: r.value ?? '' })
      machine.set(m.exercise_id, m)
    }
  }

  const dumbbell_modes: WeightChoice[] = files['dumbbells.csv']
    ? table(files, 'dumbbells.csv', ['exercise_id', 'dumbbells'], strFromU8).flatMap((r) => {
        if (!WEIGHT_MODES.includes(r.dumbbells as WeightMode)) return []
        const bar = Number(r.bar_kg)
        return [
          {
            exercise_id: r.exercise_id!,
            mode: r.dumbbells as WeightMode,
            ...(bar > 0 && { bar_kg: bar }),
          },
        ]
      })
    : []

  const side_orders: SideChoice[] = files['sides.csv']
    ? table(files, 'sides.csv', ['exercise_id', 'sides'], strFromU8).flatMap((r) =>
        SIDE_ORDERS.includes(r.sides as SideOrder)
          ? [{ exercise_id: r.exercise_id!, order: r.sides as SideOrder }]
          : [],
      )
    : []

  const drop_set_choices: DropSetChoice[] = files['drop-sets.csv']
    ? table(files, 'drop-sets.csv', ['exercise_id'], strFromU8).map((r) => ({
        exercise_id: r.exercise_id!,
        on: r.drop_sets === 'yes',
      }))
    : []

  return {
    format: BACKUP_FORMAT,
    version,
    exported_at: setting.exported_at ?? new Date().toISOString(),
    workouts: [...workouts.values()],
    custom_exercises,
    rest_prefs,
    machine_settings: [...machine.values()],
    dumbbell_modes,
    side_orders,
    drop_set_choices,
    routine: days.size ? { days: [...days.values()] } : null,
    settings: {
      ...DEFAULT_SETTINGS,
      setup_completed_at: orNull(setting.setup_completed_at),
      first_backup_at: orNull(setting.first_backup_at),
      theme: setting.theme === 'light' || setting.theme === 'dark' ? setting.theme : 'phone',
      rest_timer_enabled: setting.rest_timer_enabled !== 'no',
      default_rest_seconds:
        num(setting.default_rest_seconds, 'default_rest_seconds') ??
        DEFAULT_SETTINGS.default_rest_seconds,
      weight_change:
        setting.weight_change === 'keep' || setting.weight_change === 'never'
          ? setting.weight_change
          : 'ask',
      weekly_target: num(setting.weekly_target, 'weekly_target') ?? DEFAULT_SETTINGS.weekly_target,
      depot_weeks: list(setting.depot_weeks),
      backup_reminder_months:
        num(setting.backup_reminder_months, 'backup_reminder_months') ??
        DEFAULT_SETTINGS.backup_reminder_months,
      drop_sets:
        setting.drop_sets === 'picked' || setting.drop_sets === 'all' ? setting.drop_sets : 'off',
      calendar_view:
        setting.calendar_view === 'week' || setting.calendar_view === 'year'
          ? setting.calendar_view
          : 'month',
      supersets: setting.supersets === 'yes',
    },
  }
}

/** Read and check a picked backup file (.zip); nothing is changed yet. */
export async function readBackupFile(file: Blob): Promise<Backup> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  // Zip files start with "PK".
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
    throw new BackupError("This isn't a Gains Train backup file.")
  }
  return zipToBackup(bytes)
}

/** Replace everything on the device with the backup's contents (all or nothing). */
export async function restoreBackup(backup: Backup): Promise<Backup> {
  const tables = [
    db.workouts,
    db.customExercises,
    db.restPrefs,
    db.machineSettings,
    db.dumbbellModes,
    db.sideOrders,
    db.dropSetChoices,
    db.kv,
  ]
  await db.transaction('rw', tables, async () => {
    await Promise.all(tables.map((t) => t.clear()))
    await db.workouts.bulkAdd(backup.workouts)
    await db.customExercises.bulkAdd(backup.custom_exercises)
    await db.restPrefs.bulkAdd(backup.rest_prefs)
    await db.machineSettings.bulkAdd(backup.machine_settings)
    await db.dumbbellModes.bulkAdd(backup.dumbbell_modes)
    await db.sideOrders.bulkAdd(backup.side_orders)
    await db.dropSetChoices.bulkAdd(backup.drop_set_choices)
    if (backup.routine) await db.kv.put({ key: 'routine', value: backup.routine })
    // The backup you restore from counts as your last backup (and your first, if it was).
    await db.kv.put({
      key: 'settings',
      value: {
        ...backup.settings,
        last_backup_at: backup.exported_at,
        first_backup_at: backup.settings.first_backup_at ?? backup.exported_at,
        backup_reminded_at: null,
      },
    })
  })
  // A backup from an older version may use exercises that have left the library since.
  await syncWithLibrary().catch((e: unknown) => console.warn('Exercise library sync failed', e))
  return backup
}

// --- Reminder -----------------------------------------------------------------------------

const WEEK_MS = 7 * 24 * 60 * 60 * 1000

/**
 * Whether to suggest a backup: your last one (or, if you never made one, your first
 * workout) is at least `backup_reminder_months` old, and you didn't say "not now" in the
 * past week. Never without workouts, or with the reminder switched off.
 */
export function backupDue(
  settings: Settings,
  firstWorkoutDay: string | null,
  now = new Date(),
): boolean {
  const months = settings.backup_reminder_months
  if (months <= 0 || !firstWorkoutDay) return false
  const since = new Date(settings.last_backup_at ?? `${firstWorkoutDay}T00:00:00`)
  const dueAt = new Date(since)
  dueAt.setMonth(dueAt.getMonth() + months)
  if (now < dueAt) return false
  const reminded = settings.backup_reminded_at ? new Date(settings.backup_reminded_at) : null
  return !reminded || now.getTime() - reminded.getTime() >= WEEK_MS
}
