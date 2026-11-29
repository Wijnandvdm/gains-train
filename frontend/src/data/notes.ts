// Notes on sets ("left shoulder twinge"): the ones you wrote before come back as suggestions.
import type { StoredWorkout } from './types'

/** The most suggestions shown at once. */
const MAX_SUGGESTIONS = 6

/**
 * Your earlier notes, each once: the ones you wrote most often first, then the most recent.
 * Notes that differ only in capitals or spaces count as one (the latest spelling is kept).
 */
export function earlierNotes(workouts: StoredWorkout[]): string[] {
  const notes = new Map<string, { text: string; count: number; last: string }>()
  for (const w of workouts) {
    for (const we of w.exercises) {
      for (const s of we.sets) {
        const text = s.notes?.trim()
        if (!text) continue
        const key = text.toLowerCase().replace(/\s+/g, ' ')
        const when = s.completed_at ?? w.performed_on
        const note = notes.get(key)
        if (!note) notes.set(key, { text, count: 1, last: when })
        else {
          note.count++
          if (when >= note.last) Object.assign(note, { text, last: when })
        }
      }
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
