// Notes ("left shoulder twinge") on a day, an exercise or a set: the ones you wrote before come
// back as suggestions, whatever they were on.
import type { StoredWorkout } from './types'

/** The most suggestions shown at once. */
const MAX_SUGGESTIONS = 6

/**
 * Your earlier notes, each once: the ones you wrote most often first, then the most recent.
 * Notes that differ only in capitals or spaces count as one (the latest spelling is kept).
 */
export function earlierNotes(workouts: StoredWorkout[]): string[] {
  const notes = new Map<string, { text: string; count: number; last: string }>()
  function add(written: string | null, when: string) {
    const text = written?.trim()
    if (!text) return
    const key = text.toLowerCase().replace(/\s+/g, ' ')
    const note = notes.get(key)
    if (!note) notes.set(key, { text, count: 1, last: when })
    else {
      note.count++
      if (when >= note.last) Object.assign(note, { text, last: when })
    }
  }
  for (const w of workouts) {
    const day = w.ended_at ?? w.performed_on
    add(w.notes, day)
    for (const we of w.exercises) {
      add(we.notes, day)
      for (const s of we.sets) add(s.notes, s.completed_at ?? w.performed_on)
    }
  }
  return [...notes.values()]
    .sort((a, b) => b.count - a.count || b.last.localeCompare(a.last))
    .map((n) => n.text)
}

/** The suggestions for what you've typed so far: earlier notes that contain it. */
export function suggestNotes(earlier: string[], typed: string): string[] {
  const words = typed.trim().toLowerCase()
  return earlier
    .filter((note) => note.toLowerCase().includes(words) && note.toLowerCase() !== words)
    .slice(0, MAX_SUGGESTIONS)
}
