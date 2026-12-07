import { describe, expect, it } from 'vitest'
import { earlierNotes, suggestNotes } from './notes'
import { set, workout } from '../test/device'

const noted = (id: string, day: string, notes: (string | null)[]) =>
  workout({ id, performed_on: day }, [
    [
      'Rows',
      notes.map((n, i) =>
        set(`${id}-${i}`, `${id}-we`, i + 1, 50, 10, {
          notes: n,
          completed_at: `${day}T18:0${i}:00Z`,
        }),
      ),
    ],
  ])

describe('earlier notes', () => {
  it('lists each note once, the ones you wrote most often first, then the latest', () => {
    const notes = earlierNotes([
      noted('a', '2026-09-01', ['Left shoulder twinge', null, 'Felt strong']),
      noted('b', '2026-09-03', ['left shoulder  twinge ', 'Knee sore']), // the same, typed differently
      noted('c', '2026-09-05', ['', 'Felt strong']),
      noted('d', '2026-09-07', ['Left Shoulder Twinge']),
    ])
    // Twinge 3×, Felt strong 2×, Knee sore once; the latest spelling of a note is kept.
    expect(notes).toEqual(['Left Shoulder Twinge', 'Felt strong', 'Knee sore'])
  })

  it('also counts the notes on a day and on an exercise', () => {
    const w = noted('a', '2026-09-01', ['Felt strong'])
    w.notes = 'Slept badly'
    w.exercises[0]!.notes = 'felt strong'
    expect(earlierNotes([w])).toEqual(['Felt strong', 'Slept badly'])
  })

  it('suggests the ones containing what you typed, not the exact note itself', () => {
    const earlier = ['Left shoulder twinge', 'Left knee sore', 'Felt strong']
    expect(suggestNotes(earlier, '')).toEqual(earlier)
    expect(suggestNotes(earlier, ' LEFT')).toEqual(['Left shoulder twinge', 'Left knee sore'])
    expect(suggestNotes(earlier, 'felt strong')).toEqual([])
  })
})
