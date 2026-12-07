// Notes ("left shoulder twinge"): the 💬 button and the sheet to write one, with your earlier
// notes as suggestions. One sheet for all three kinds: a switch at the top says what the note
// is about (the whole day, the whole exercise, or one set). Used on the workout card, in the
// set list and in Edit.
import { useEffect, useRef, useState } from 'react'
import { suggestNotes } from '../../data/notes'
import { useEarlierNotes } from '../../workout/hooks'
import { NoteIcon } from '../icons'
import type { NoteTarget } from '../../workout/noteTargets'

/** The 💬 itself (filled when there's a note). */
export function NoteIconButton({
  label,
  filled,
  onClick,
  className = '',
}: {
  label: string
  filled: boolean
  onClick: () => void
  className?: string
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className={`flex shrink-0 items-center justify-center rounded-lg ${
        filled
          ? 'text-train-600 dark:text-train-500'
          : 'text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200'
      } ${className}`}
    >
      <NoteIcon filled={filled} />
    </button>
  )
}

/**
 * The sheet. `targets` are what the note can be about, `initial` the one it opens on. Saving
 * (or tapping an earlier note) writes to the chosen one and closes.
 */
export function NoteSheet({
  targets,
  initial,
  onClose,
}: {
  targets: NoteTarget[]
  initial: string
  onClose: () => void
}) {
  const [chosen, setChosen] = useState(initial)
  const target = targets.find((t) => t.id === chosen) ?? targets[0]!
  const [text, setText] = useState(target.note ?? '')
  // What you typed moves along when you switch; an untouched box shows the other one's note.
  const [typed, setTyped] = useState(false)
  const suggestions = suggestNotes(useEarlierNotes(), text)
  const input = useRef<HTMLTextAreaElement>(null)
  useEffect(() => input.current?.focus(), [])
  const title = `Note on ${target.what}`

  function save(value: string | null) {
    target.onChange(value?.trim() || null)
    onClose()
  }

  return (
    <div
      className="fixed inset-0 z-40 flex items-end justify-center bg-black/40 sm:items-center"
      onClick={onClose}
      onKeyDown={(e) => e.key === 'Escape' && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className="flex w-full max-w-md flex-col gap-3 rounded-t-2xl bg-white p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-xl sm:rounded-2xl dark:bg-neutral-900"
      >
        <h2 className="font-semibold">{title}</h2>
        {targets.length > 1 && (
          <div role="group" aria-label="What the note is about" className="flex flex-wrap gap-1.5">
            {targets.map((t) => (
              <button
                key={t.id}
                type="button"
                aria-pressed={t.id === target.id}
                onClick={() => {
                  setChosen(t.id)
                  if (!typed) setText(t.note ?? '')
                }}
                className={`chip normal-case ${t.id === target.id ? 'chip-active' : ''}`}
              >
                {t.label}
                {t.note && t.id !== target.id ? ' •' : ''}
              </button>
            ))}
          </div>
        )}
        <textarea
          ref={input}
          aria-label="Note"
          rows={2}
          maxLength={200}
          value={text}
          placeholder="E.g. left shoulder twinge, stopped early"
          onChange={(e) => {
            setText(e.target.value)
            setTyped(true)
          }}
          className="w-full resize-none rounded-lg border border-neutral-300 bg-transparent p-2 outline-none focus:border-train-500 dark:border-neutral-700"
        />
        {suggestions.length > 0 && (
          <div className="flex flex-col gap-1.5">
            <p className="text-xs text-neutral-500">Earlier notes</p>
            <ul className="flex flex-wrap gap-1.5" aria-label="Earlier notes">
              {suggestions.map((s) => (
                <li key={s}>
                  <button
                    type="button"
                    className="chip text-left whitespace-normal normal-case"
                    onClick={() => save(s)}
                  >
                    {s}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="flex gap-2">
          {target.note ? (
            <button type="button" className="btn flex-1" onClick={() => save(null)}>
              Remove
            </button>
          ) : (
            <button type="button" className="btn flex-1" onClick={onClose}>
              Cancel
            </button>
          )}
          <button type="button" className="btn btn-primary flex-1" onClick={() => save(text)}>
            Save
          </button>
        </div>
      </div>
    </div>
  )
}
