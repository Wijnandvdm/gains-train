// Between two exercises (only while supersets are on in Settings): link the lower one to the
// one above in a superset, or take it out. The rules live in data/supersets.ts.
export function SupersetLink({
  linked,
  name,
  above,
  onChange,
}: {
  linked: boolean
  name: string
  above: string
  onChange: (linked: boolean) => void
}) {
  return (
    <div className="-my-1 flex justify-center">
      <button
        type="button"
        aria-pressed={linked}
        aria-label={`Superset ${name} with ${above}`}
        onClick={() => onChange(!linked)}
        className={`rounded-full px-3 py-1 text-xs font-medium transition ${
          linked
            ? 'bg-train-600 text-white dark:bg-train-500 dark:text-neutral-950'
            : 'text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800'
        }`}
      >
        {linked ? '⛓ Superset' : '⛓ Make a superset'}
      </button>
    </div>
  )
}
