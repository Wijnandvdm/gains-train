import { screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { db } from '../data/db'
import { ROW, seedDevice, set, workout } from '../test/device'
import { renderApp } from '../test/utils'

const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString()

describe('a workout you forgot to finish', () => {
  it('is finished at its last set when you open the app, 30 minutes on', async () => {
    const lastSet = minutesAgo(40)
    await seedDevice({
      workouts: [
        workout({ id: 'forgot', status: 'in_progress', started_at: minutesAgo(90) }, [
          [ROW.id, [set('s1', 'we-r', 1, 80, 12, { completed_at: lastSet })]],
        ]),
      ],
    })
    renderApp('/workout')

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Start empty workout' })).toBeVisible(),
    )
    expect(await db.workouts.get('forgot')).toMatchObject({
      status: 'completed',
      ended_at: lastSet,
    })
  })
})
