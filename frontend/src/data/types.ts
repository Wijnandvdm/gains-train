/**
 * The app's data shapes. Field names match what the screens have always used
 * (performed_on, weight_kg, …) so the move from server to device didn't ripple through them.
 *
 * Stored* types are what IndexedDB keeps; the others are "hydrated" for the screens
 * (e.g. a stored workout references exercises by id, the screens get the full exercise).
 */

// --- Exercises ----------------------------------------------------------------------------

/** Library exercises use the dataset's id ("Hack_Squat"); custom ones "custom-<uuid>". */
export type ExerciseId = string

export type ExerciseSummary = {
  id: ExerciseId
  name: string
  equipment: string | null
  category: string | null
  level: string | null
  mechanic: string | null
  force: string | null
  is_custom: boolean
  primary_muscles: string[]
  secondary_muscles: string[]
  image_urls: string[]
  /** A word about where it comes from, for the few that need one. */
  description?: string
}

export type ExerciseFilters = { muscles: string[]; equipment: string[] }

// --- Workouts -----------------------------------------------------------------------------

type WorkoutStatus = 'in_progress' | 'completed'

/** Left or right, for exercises done one side at a time (data/sides.ts). */
export type Side = 'L' | 'R'

export type WorkoutSet = {
  id: string
  workout_exercise_id: string
  position: number
  weight_kg: number | null
  reps: number | null
  is_warmup: boolean
  notes: string | null
  completed_at: string | null
  /** The side, when the exercise logs each side as its own set; absent: both sides at once. */
  side?: Side
  /** A drop set: straight after the set before it, lighter (data/dropSets.ts). */
  is_drop?: boolean
}

export type StoredWorkoutExercise = {
  id: string
  exercise_id: ExerciseId
  position: number
  notes: string | null
  sets: WorkoutSet[]
  /** In a superset with the exercise above (data/supersets.ts). */
  superset?: boolean
}

export type StoredWorkout = {
  id: string
  name: string | null
  routine_day_id: string | null
  performed_on: string // YYYY-MM-DD (local)
  status: WorkoutStatus
  started_at: string | null
  ended_at: string | null
  notes: string | null
  /** Set on workouts imported from the old Google Sheet: their sets were never ticked off
   *  one by one, but all count (see isPerformed). */
  import_key: string | null
  exercises: StoredWorkoutExercise[]
  /** Derived from `exercises`, for the "last time" lookup index. */
  exercise_ids: ExerciseId[]
}

export type WorkoutExercise = Omit<StoredWorkoutExercise, 'exercise_id'> & {
  exercise: ExerciseSummary
}

export type WorkoutDetail = Omit<StoredWorkout, 'exercises' | 'exercise_ids' | 'import_key'> & {
  exercises: WorkoutExercise[]
}

export type WorkoutSummary = Omit<WorkoutDetail, 'exercises' | 'notes'> & {
  exercise_names: string[]
  set_count: number
  volume_kg: number
}

/** One past workout's sets for one exercise (for "last time" hints). */
export type ExerciseSession = {
  workout_id: string
  performed_on: string
  sets: WorkoutSet[]
  /** The note on the whole exercise that time. */
  notes: string | null
}

// --- Routine ------------------------------------------------------------------------------

export type StoredRoutine = {
  days: {
    id: string
    name: string
    /** `superset`: in a superset with the exercise above (data/supersets.ts). */
    exercises: { exercise_id: ExerciseId; sets: number; superset?: boolean }[]
  }[]
}

export type RoutineDay = {
  id: string
  position: number
  name: string
  exercises: { exercise: ExerciseSummary; sets: number; superset?: boolean }[]
}

export type Routine = { days: RoutineDay[]; next_day_id: string | null }

// --- Settings -----------------------------------------------------------------------------

/** Light or dark: like the rest of the phone, or always light or always dark. */
export type ThemeChoice = 'phone' | 'light' | 'dark'

/**
 * When you change the weight during an exercise (set 2 at 20 kg after 10): ask whether to keep
 * it for the rest of the sets, always keep it, or never (the sets stay as planned).
 */
export type WeightChange = 'ask' | 'keep' | 'never'
/** Drop sets: off, only on the exercises you pick, or on every exercise (data/dropSets.ts). */
export type DropSets = 'off' | 'picked' | 'all'
/** How History's calendar shows your workouts: a week, a month or a whole year at a time. */
export type CalendarView = 'week' | 'month' | 'year'

export type Settings = {
  setup_completed_at: string | null
  theme: ThemeChoice
  rest_timer_enabled: boolean
  default_rest_seconds: number
  weight_change: WeightChange
  /** Your weekly goal: rides a week that count for the streak on the Gains Line. */
  weekly_target: number
  /** Weeks parked in the depot (their Mondays): holiday or injury, the streak waits. */
  depot_weeks: string[]
  /** When you last exported a backup (or the date of the backup you restored). */
  last_backup_at: string | null
  /** When you first exported a backup (for the Safe and sound stamp); it never moves. */
  first_backup_at: string | null
  /** Remind to back up after this many months without one; 0 = never. */
  backup_reminder_months: number
  /** When you last said "not now" to the reminder (it waits a week before asking again). */
  backup_reminded_at: string | null
  /** Which exercises offer a drop set after each set (data/dropSets.ts). */
  drop_sets: DropSets
  calendar_view: CalendarView
  /** Link exercises into supersets (data/supersets.ts). */
  supersets: boolean
}

// --- Stats --------------------------------------------------------------------------------

/** A record set, and the workout it was done in (to open it). */
export type SetRecord = {
  weight_kg: number
  reps: number
  performed_on: string
  workout_id: string
}

export type Records = {
  heaviest: SetRecord
  best_e1rm: SetRecord
  best_e1rm_kg: number
  /** The best session's volume per set (its volume ÷ its sets). */
  best_session_per_set_kg: number
  best_session_on: string
  rep_records: SetRecord[]
}

export type SessionPoint = {
  workout_id: string
  performed_on: string
  top_weight_kg: number
  top_weight_reps: number
  best_e1rm_kg: number
  volume_kg: number
  /** The session's volume divided by its sets: fair between a 3-set and a 5-set day. */
  volume_per_set_kg: number
  set_count: number
}

export type ExerciseStats = { records: Records | null; sessions: SessionPoint[] }

export type ExerciseOverview = {
  exercise: ExerciseSummary
  sets_logged: number
  last_performed_on: string
  last_top_weight_kg: number
  max_weight_kg: number
  best_e1rm_kg: number
  total_volume_kg: number
  /** All its volume divided by all its sets. */
  volume_per_set_kg: number
}
