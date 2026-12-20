/**
 * Supersets: two or more exercises done in rounds, a set of each in turn, without a rest in
 * between; the rest comes after the round. Off until you switch them on in Settings; then you
 * link an exercise to the one above it, in the routine editor or during a workout.
 *
 * An exercise's `superset` flag means "linked to the exercise above". Moving, adding or removing
 * an exercise breaks the links around it (relink), so a superset never pairs exercises by
 * accident. Sets still belong to their own exercise: volume, "last time" and records don't change.
 */

/**
 * The same list after a change (a move, an exercise added or removed): each link kept only
 * where the exercise above is still the same one (or the exercise is new to the list).
 */
export function relink<T extends { superset?: boolean }>(
  before: T[],
  after: T[],
  id: (item: T) => string,
): T[] {
  const above = new Map(before.map((item, i) => [id(item), i > 0 ? id(before[i - 1]!) : null]))
  // An exercise just added comes with its own link.
  const kept = (item: T, i: number) =>
    i > 0 && (!above.has(id(item)) || above.get(id(item)) === id(after[i - 1]!))
  if (after.every((item, i) => !item.superset || kept(item, i))) return after // nothing broke
  return after.map((item, i) =>
    !item.superset || kept(item, i) ? item : { ...item, superset: false },
  )
}

/** The supersets in a list: for each item, the index of the first item of its group. */
export function groupStarts(items: { superset?: boolean }[]): number[] {
  const starts: number[] = []
  items.forEach((item, i) => starts.push(i > 0 && item.superset ? starts[i - 1]! : i))
  return starts
}
