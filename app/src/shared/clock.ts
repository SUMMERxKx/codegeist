export type Clock = { now: () => number; pause: (ms: number) => Promise<void> }

export const systemClock: Clock = {
  now: () => Date.now(),
  pause: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
}
