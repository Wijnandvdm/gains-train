// What a note can be about: the whole day, the whole exercise, or one set. The note sheet
// (components/workout/SetNote.tsx) shows them as a switch.

/** Something a note can be about. */
export type NoteTarget = {
  id: string
  /** On the switch: "Whole day", "Whole exercise", "Set 2". */
  label: string
  /** In the sheet's title, after "Note on": "the day", "Seated Cable Rows", "set 2". */
  what: string
  note: string | null
  /** The new note, or null when it's removed. */
  onChange: (note: string | null) => void
}

export const DAY = 'day'
export const EXERCISE = 'exercise'

/** The whole day and the whole exercise, as things to write a note about. */
export function dayAndExercise(
  exerciseName: string,
  day: { note: string | null; onChange: (note: string | null) => void },
  exercise: { note: string | null; onChange: (note: string | null) => void },
): NoteTarget[] {
  return [
    { id: DAY, label: 'Whole day', what: 'the day', ...day },
    { id: EXERCISE, label: 'Whole exercise', what: exerciseName, ...exercise },
  ]
}
