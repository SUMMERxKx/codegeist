import type { Step } from '../../shared/step'

export const summarizeStep = (step: Step): Record<string, unknown> => {
  switch (step.state) {
    case 'running':
    case 'done':
      return { step: step.state, done: step.done, total: step.total }
    case 'failed':
      return { step: step.state, code: step.code }
    case 'paused':
      return { step: step.state, until: step.until }
    case 'busy':
      return { step: step.state }
  }
}
