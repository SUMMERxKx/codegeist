import type { Paged } from '../../src/platform/atlassian/paged'

export const fakePageSize = 50

export const pageFrom = <Value>(values: Value[], startAt: number): Paged<Value, number> => ({
  values: values.slice(startAt, startAt + fakePageSize),
  next: startAt + fakePageSize < values.length ? startAt + fakePageSize : null,
})

export const tokenPageFrom = <Value>(
  values: Value[],
  token: string | null,
): Paged<Value, string> => {
  const page = pageFrom(values, token === null ? 0 : Number(token))
  return { values: page.values, next: page.next === null ? null : String(page.next) }
}
