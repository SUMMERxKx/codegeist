import type { Clock } from '../../src/shared/clock'

export type FakeClock = Clock & { advance: (ms: number) => void; tickMs: number }

export const fakeClock = (start = Date.parse('2026-12-11T09:00:00Z')): FakeClock => {
  let time = start
  const clock: FakeClock = {
    tickMs: 0,
    now: () => {
      time += clock.tickMs
      return time
    },
    advance: (ms) => {
      time += ms
    },
    pause: (ms) => {
      time += ms
      return new Promise((resolve) => setTimeout(resolve, 0))
    },
  }
  return clock
}
