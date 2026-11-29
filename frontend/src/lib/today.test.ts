import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useToday } from './today'

afterEach(() => {
  vi.useRealTimers()
})

describe('useToday', () => {
  it('moves on to the new day when the app comes back to the front', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 10, 28, 22, 0))
    const { result } = renderHook(() => useToday())
    expect(result.current).toBe('2026-11-28')

    // Left in the background overnight (timers don't run there).
    vi.setSystemTime(new Date(2026, 10, 29, 7, 30))
    expect(result.current).toBe('2026-11-28')
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(result.current).toBe('2026-11-29')
  })

  it('moves on at midnight while the app is open', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 10, 28, 23, 59))
    const { result } = renderHook(() => useToday())
    act(() => {
      vi.advanceTimersByTime(2 * 60_000)
    })
    expect(result.current).toBe('2026-11-29')
  })
})
