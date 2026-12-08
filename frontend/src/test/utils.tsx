import { render, screen, waitFor, within } from '@testing-library/react'
import type { UserEvent } from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { expect } from 'vitest'
import type { ExerciseSummary } from '../data/types'
import { routes } from '../routes'
import { libraryExercise } from './library'

/** Renders the real app routes at `path`. Seed the device first (see ./device). */
export function renderApp(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(<RouterProvider router={router} />)
  return router
}

/** An exercise as the screens get it. */
export function exercise(
  id: string,
  name: string,
  overrides: Partial<ExerciseSummary> = {},
): ExerciseSummary {
  return libraryExercise(id, name, overrides)
}

/**
 * Logs the set on the workout card: waits until the card shows `shows` (its final numbers, when
 * they come from last time), types `kg` and `reps` when given, and taps ✓ Done.
 */
export async function doSetOnCard(
  user: UserEvent,
  { shows, kg, reps }: { shows?: { kg: string; reps: string }; kg?: string; reps?: string } = {},
) {
  const card = () => screen.getByRole('region', { name: 'Current set' })
  await waitFor(() => {
    if (shows) expect(within(card()).getByLabelText('kg')).toHaveValue(shows.kg)
    if (shows) expect(within(card()).getByLabelText('reps')).toHaveValue(shows.reps)
    expect(card()).toBeVisible()
  })
  for (const [label, value] of [
    ['kg', kg],
    ['reps', reps],
  ] as const) {
    if (value === undefined) continue
    await user.clear(within(card()).getByLabelText(label))
    await user.type(within(card()).getByLabelText(label), value)
  }
  await user.click(within(card()).getByRole('button', { name: '✓ Done' }))
}
