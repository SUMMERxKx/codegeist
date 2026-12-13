import { describe, expect, test } from 'vitest'
import { personWords, shownWords } from '../../../src/screens/ui/messages'

const people = {
  a: { name: 'Alana Grant', email: null },
  b: { name: 'Sam Okafor', email: 'sam@example.com' },
  c: { name: 'Ana Silva', email: null },
  d: { name: 'Ana Silva', email: null },
  e: { name: '', email: null },
}

describe('naming people on screens that are read', () => {
  test('a name with its email when Jira shows it, and the name alone when Jira hides it', () => {
    expect(shownWords('b', people)).toBe('Sam Okafor · sam@example.com')
    expect(shownWords('a', people)).toBe('Alana Grant')
  })

  test('the account id only tells apart two people on the page with the same name', () => {
    expect(shownWords('c', people)).toBe('Ana Silva · c')
    expect(shownWords('d', people)).toBe('Ana Silva · d')
  })

  test('an account Jira no longer names is still told apart by its id', () => {
    expect(shownWords('e', { ...people, f: { name: '', email: null } })).toBe('Unnamed account · e')
    expect(shownWords('e', people)).toBe('Unnamed account')
    expect(shownWords('z', { a: people.a })).toBe('Unnamed account')
  })

  test('pickers keep the account id when Jira hides the email, since two people may share a name', () => {
    expect(personWords('a', people.a)).toBe('Alana Grant · a')
  })
})
