import { render, screen, waitFor, within } from '@testing-library/react'
import type { UserEvent } from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { expect, vi } from 'vitest'
import type { ExerciseSummary } from '../data/types'
import { lazyPage, routes } from '../routes'
import { libraryExercise } from './library'

// The screens the app loads only when first opened (see routes.tsx) load now, as a test file
// imports this one: the first load of one, with the whole suite running, took over 10s, and the
// router keeps showing the old screen meanwhile, so a test waiting for the new one timed out.
// (Not in setup.ts: that runs before a test file's vi.mock, which would then miss them.)
await Promise.all(Object.values(lazyPage).map((load) => load()))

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

/**
 * jsdom doesn't lay out pages, so dragging has nowhere to go: give each draggable row a place,
 * one under the other in page order, so the keyboard can move it (Space, arrows, Space).
 */
export function layOutRows() {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const rows = [...document.querySelectorAll('[aria-roledescription="sortable"]')].map(
      (handle) => handle.closest('[style]') ?? handle,
    )
    const i = rows.findIndex((row) => row === this || row.contains(this))
    const top = i < 0 ? 0 : i * 50
    return {
      x: 0,
      y: top,
      top,
      left: 0,
      width: 300,
      height: i < 0 ? 0 : 40,
      bottom: top + 40,
      right: 300,
      toJSON: () => ({}),
    } as DOMRect
  })
}
