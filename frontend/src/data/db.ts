/**
 * The on-device database (IndexedDB via Dexie). This is the only place data lives: nothing
 * is sent to a server. Back it up with Settings → Export.
 */
import { DEFAULT_REST_SECONDS } from '../lib/rest'
import { DEFAULT_WEEKLY_TARGET } from './line'
import Dexie, { type EntityTable } from 'dexie'
import type { WeightChoice } from './weightModes'
import type { SideChoice } from './sides'
import type { DropSetChoice } from './dropSets'
import type { MatchSuggestion } from './libraryMatches'
import type { ExerciseSummary, Settings, StoredRoutine, StoredWorkout } from './types'

export type RestPref = { exercise_id: string; rest_seconds: number } // 0 = no rest timer

/** How you set up the machine for an exercise, e.g. Seat 4, Pad L (see data/machineSettings.ts). */
export type MachineSetting = { name: string; value: string }
export type MachineSettings = { exercise_id: string; settings: MachineSetting[] }

/** Small singleton documents (the routine, settings), stored by key. */
type KeyValue =
  | { key: 'routine'; value: StoredRoutine }
  | { key: 'settings'; value: Settings }
  /** The library exercises the app has seen, to tell which ones an update added. */
  | { key: 'librarySeen'; value: string[] }
  /** Your exercises that may be one of those new ones: asked on the Workout screen. */
  | { key: 'librarySuggestions'; value: MatchSuggestion[] }

class GainsDb extends Dexie {
  workouts!: EntityTable<StoredWorkout, 'id'>
  customExercises!: EntityTable<ExerciseSummary, 'id'>
  restPrefs!: EntityTable<RestPref, 'exercise_id'>
  machineSettings!: EntityTable<MachineSettings, 'exercise_id'>
  dumbbellModes!: EntityTable<WeightChoice, 'exercise_id'>
  sideOrders!: EntityTable<SideChoice, 'exercise_id'>
  dropSetChoices!: EntityTable<DropSetChoice, 'exercise_id'>
  kv!: EntityTable<KeyValue, 'key'>

  constructor(name = 'gains-train') {
    super(name)
    // Only indexed fields are listed; every other field is stored too.
    // "*exercise_ids" is a multi-entry index: find workouts containing an exercise.
    this.version(1).stores({
      workouts: 'id, performed_on, status, routine_day_id, import_key, *exercise_ids',
      customExercises: 'id',
      restPrefs: 'exercise_id',
      kv: 'key',
    })
    // 2: machine settings per exercise. Dexie adds the table and keeps everything else.
    this.version(2).stores({ machineSettings: 'exercise_id' })
    // 3: what the logged weight means per dumbbell or barbell exercise (data/weightModes.ts).
    this.version(3).stores({ dumbbellModes: 'exercise_id' })
    // 4: which side first, per exercise done one side at a time (data/sides.ts).
    this.version(4).stores({ sideOrders: 'exercise_id' })
    // 5: drop sets on or off, per exercise (data/dropSets.ts).
    this.version(5).stores({ dropSetChoices: 'exercise_id' })
  }
}

export const db = new GainsDb()

export const DEFAULT_SETTINGS: Settings = {
  setup_completed_at: null,
  theme: 'phone',
  rest_timer_enabled: true,
  default_rest_seconds: DEFAULT_REST_SECONDS,
  weight_change: 'ask',
  weekly_target: DEFAULT_WEEKLY_TARGET,
  depot_weeks: [],
  last_backup_at: null,
  first_backup_at: null,
  backup_reminder_months: 6,
  backup_reminded_at: null,
  drop_sets: 'off',
  calendar_view: 'month',
  supersets: false,
}

export async function getSettings(): Promise<Settings> {
  const row = await db.kv.get('settings')
  return row?.key === 'settings' ? { ...DEFAULT_SETTINGS, ...row.value } : DEFAULT_SETTINGS
}

export async function updateSettings(patch: Partial<Settings>): Promise<Settings> {
  const next = { ...(await getSettings()), ...patch }
  await db.kv.put({ key: 'settings', value: next })
  return next
}

export async function getStoredRoutine(): Promise<StoredRoutine | null> {
  const row = await db.kv.get('routine')
  return row?.key === 'routine' ? row.value : null
}
