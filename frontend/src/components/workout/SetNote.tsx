// A note on a set ("left shoulder twinge"): the 💬 button, and the dialog to write it, with
// your earlier notes as suggestions. Used on the workout card, in the set list and in Edit.
import { useEffect, useRef, useState } from 'react'
import { suggestNotes } from '../../data/notes'
import { useEarlierNotes } from '../../workout/hooks'
import { NoteIcon } from '../icons'

type Props = {
  note: string | null
  /** What the note is on, for the dialog's title and the button's label: "set 3". */
  what: string
  /** The exercise, for the dialog's title. */
  exercise: string
  /** The new note, or null when it's removed. */
  onChange: (note: string | null) => void
  className?: string
}

/** The 💬 button (filled when there's a note) and its dialog. */
export function NoteButton({ note, what, exercise, onChange, className = '' }: Props) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        type="button"
        aria-label={note ? `Note on ${what}: ${note}` : `Add a note on ${what}`}
        onClick={() => setOpen(true)}
        className={`flex shrink-0 items-center justify-center rounded-lg ${
          note
            ? 'text-train-600 dark:text-train-500'
            : 'text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200'
        } ${className}`}
      >
        <NoteIcon filled={!!note} />
      </button>
      {open && (
        <NoteDialog
          note={note}
          title={`Note on ${what} · ${exercise}`}
          onClose={() => setOpen(false)}
          onSave={(next) => {
            onChange(next)
            setOpen(false)
          }}
        />
      )}
    </>
  )
}

function NoteDialog({
  note,
  title,
  onClose,
  onSave,
}: {
  note: string | null
  title: string
  onClose: () => void
  onSave: (note: string | null) => void
}) {
  const [text, setText] = useState(note ?? '')
  const suggestions = suggestNotes(useEarlierNotes(), text)
  const input = useRef<HTMLTextAreaElement>(null)
  useEffect(() => input.current?.focus(), [])
  const save = (value: string) => onSave(value.trim() || null)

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
        <textarea
          ref={input}
          aria-label="Note"
          rows={2}
          maxLength={200}
          value={text}
          placeholder="E.g. left shoulder twinge, stopped early"
          onChange={(e) => setText(e.target.value)}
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
          {note ? (
            <button type="button" className="btn flex-1" onClick={() => onSave(null)}>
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
