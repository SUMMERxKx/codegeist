import { AppError } from '../../shared/errors'

export const longestReason = 500
export const longestName = 128

const fieldOf = (payload: unknown, name: string): unknown =>
  (payload as Record<string, unknown> | null | undefined)?.[name]

export const readOptionalText = (payload: unknown, name: string, longest: number) => {
  const value = fieldOf(payload, name)
  if (value === undefined || value === null) return null
  if (typeof value !== 'string' || value.length > longest) throw new AppError('INVALID_INPUT')
  const text = value.trim()
  return text === '' ? null : text
}

export const readText = (payload: unknown, name: string, longest: number): string => {
  const text = readOptionalText(payload, name, longest)
  if (text === null) throw new AppError('INVALID_INPUT')
  return text
}

export const readOptionalBoolean = (payload: unknown, name: string): boolean | null => {
  const value = fieldOf(payload, name)
  if (value === undefined || value === null) return null
  if (typeof value !== 'boolean') throw new AppError('INVALID_INPUT')
  return value
}

export const readReason = (payload: unknown): string => readText(payload, 'reason', longestReason)
