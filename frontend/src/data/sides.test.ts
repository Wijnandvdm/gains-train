import { describe, expect, it } from 'vitest'
import { isOneSided, sideOf } from './sides'

describe('one side at a time', () => {
  it('is for single-arm and single-leg exercises, and those that are without saying so', () => {
    const sided = (name: string) => isOneSided({ name })
    expect(sided('Single-Arm Dumbbell Row')).toBe(true)
    expect(sided('Single-Leg Glute Bridge')).toBe(true)
    expect(sided('Bulgarian Split Squat')).toBe(true)
    expect(sided('Reverse Lunge')).toBe(true)
    expect(sided('Concentration Curl')).toBe(true)
    expect(sided('Machine Glute Kickback')).toBe(true)
    expect(sided('Iso-Lateral DY Row')).toBe(true)
    // Your own exercises, named your way.
    expect(sided('Cable Step Up')).toBe(true)
    expect(sided('cable step-up')).toBe(true)
    // Walking lunges alternate as you walk; a tricep kickback takes two dumbbells.
    expect(sided('Walking Lunge')).toBe(false)
    expect(sided('Tricep Kickback')).toBe(false)
    expect(sided('Dumbbell Row')).toBe(false)
  })

  it('puts the sets in the order you chose', () => {
    const order = (o: Parameters<typeof sideOf>[0]) =>
      [0, 1, 2, 3, 4, 5].map((i) => sideOf(o, i, 3)).join('')
    expect(order('LR')).toBe('LRLRLR')
    expect(order('RL')).toBe('RLRLRL')
    expect(order('LLRR')).toBe('LLLRRR')
    expect(order('RRLL')).toBe('RRRLLL')
  })
})
