const accountIdPattern = /^[A-Za-z0-9:_-]{1,128}$/

// Atlassian uses "unknown" for an account it no longer knows, so it is never a person.
export const isAccountId = (value: unknown): value is string =>
  typeof value === 'string' && accountIdPattern.test(value) && value !== 'unknown'
