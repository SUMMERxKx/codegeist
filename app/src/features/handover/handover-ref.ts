import { AppError } from '../../shared/errors'

export type HandoverRef = { handoverId: string }

const handoverIdPattern = /^[1-9]\d{0,18}$/

export const readHandoverRef = (payload: unknown): HandoverRef => {
  const handoverId = (payload as { handoverId?: unknown } | null | undefined)?.handoverId
  if (typeof handoverId !== 'string' || !handoverIdPattern.test(handoverId)) {
    throw new AppError('INVALID_INPUT')
  }
  return { handoverId }
}
