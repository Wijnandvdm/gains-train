import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo } from 'react'
import { db } from './data/db'
import { gainsLine, type GainsLine } from './data/line'
import { useToday } from './lib/today'
import { useSettings } from './settings'

/** Your weekly streak (weeks reached, tickets), live from your finished workouts. */
export function useGainsLine(): GainsLine | undefined {
  const settings = useSettings()
  const today = useToday()
  const days = useLiveQuery(
    async () =>
      (await db.workouts.where('status').equals('completed').toArray()).map((w) => w.performed_on),
    [],
  )
  return useMemo(
    () =>
      days && settings
        ? gainsLine(days, settings.weekly_target, today, new Set(settings.depot_weeks))
        : undefined,
    [days, settings, today],
  )
}
