import { useSyncExternalStore } from 'react'
import { localDateString } from './format'

/**
 * Today's local date ("YYYY-MM-DD"), and the screen redraws when it changes. Phones keep the
 * app open in the background for days: when you come back to it (or at midnight, while it's
 * open), the week, the calendar and the stamps move on to the new day, without a reload.
 */
export function useToday(): string {
  return useSyncExternalStore(subscribe, localDateString)
}

function subscribe(changed: () => void): () => void {
  // Back in front: the date may have moved on while the app was in the background.
  const onShow = () => {
    if (document.visibilityState === 'visible') changed()
  }
  document.addEventListener('visibilitychange', onShow)
  window.addEventListener('focus', changed)

  // Open at midnight: just after it, the next day. (Timers pause in the background, so
  // coming back to the front covers that.)
  let timer: ReturnType<typeof setTimeout>
  const atMidnight = () => {
    const now = new Date()
    const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1)
    timer = setTimeout(() => {
      changed()
      atMidnight()
    }, next.getTime() - now.getTime())
  }
  atMidnight()

  return () => {
    document.removeEventListener('visibilitychange', onShow)
    window.removeEventListener('focus', changed)
    clearTimeout(timer)
  }
}
