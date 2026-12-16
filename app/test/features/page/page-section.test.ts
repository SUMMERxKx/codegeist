import { describe, expect, test } from 'vitest'
import {
  dropSectionsAfter,
  findSection,
  putSection,
  taskKey,
  tickedIn,
  wrapSection,
} from '../../../src/features/page/page-section'

const section = wrapSection('<p>Handover’s part</p>')

const panel = (inner: string) =>
  `<ac:structured-macro ac:name="panel" ac:macro-id="p1"><ac:rich-text-body>${inner}</ac:rich-text-body></ac:structured-macro>`

const task = (status: 'complete' | 'incomplete', body: string) =>
  `<ac:task><ac:task-id>9</ac:task-id><ac:task-status>${status}</ac:task-status><ac:task-body>${body}</ac:task-body></ac:task>`

describe('Handover’s own section of the page', () => {
  test('is a named excerpt that shows its body', () => {
    expect(section).toBe(
      '<ac:structured-macro ac:name="excerpt" ac:schema-version="1"><ac:parameter ac:name="name">handover</ac:parameter><ac:parameter ac:name="hidden">false</ac:parameter><ac:rich-text-body><p>Handover’s part</p></ac:rich-text-body></ac:structured-macro>',
    )
  })

  test('is found between what people wrote above and below it', () => {
    const body = `<p>Above</p>${section}<p>Below</p>`

    expect(findSection(body)).toEqual({ start: 12, end: 12 + section.length })
  })

  test('is found whole when people put macros inside it or next to it', () => {
    const inner = wrapSection(
      `<p>a</p>${panel('<p>b</p>')}<ac:structured-macro ac:name="toc" /><p>c</p>`,
    )
    const body = `${panel('<p>x</p>')}${inner}${panel('<p>y</p>')}`

    const span = findSection(body)

    expect(span && body.slice(span.start, span.end)).toBe(inner)
  })

  test('the excerpt is still found when Confluence adds a macro id and reorders its parameters', () => {
    const edited =
      '<ac:structured-macro ac:name="excerpt" ac:schema-version="1" ac:macro-id="abc"><ac:parameter ac:name="hidden">false</ac:parameter><ac:parameter ac:name="name">handover</ac:parameter><ac:rich-text-body><p>old</p></ac:rich-text-body></ac:structured-macro>'

    expect(putSection(`<p>a</p>${edited}`, 1, section)).toBe(`<p>a</p>${section}`)
  })

  test('another excerpt, or one only mentioning the name in its body, is not Handover’s', () => {
    const other =
      '<ac:structured-macro ac:name="excerpt"><ac:parameter ac:name="name">team</ac:parameter><ac:rich-text-body><p>t</p></ac:rich-text-body></ac:structured-macro>'
    const quoted = `<ac:structured-macro ac:name="excerpt"><ac:rich-text-body>${panel('<p>x</p>')}<ac:parameter ac:name="name">handover</ac:parameter></ac:rich-text-body></ac:structured-macro>`
    const named = `<ac:structured-macro ac:name="panel"><ac:parameter ac:name="name">handover</ac:parameter><ac:rich-text-body /></ac:structured-macro>`

    expect(findSection(`${other}${quoted}${named}`)).toBeUndefined()
  })

  test('replacing keeps everything outside the section exactly as it was', () => {
    const body = `<p>Above &amp; beyond</p>${wrapSection('<p>old</p>')}<h2>Notes</h2><p>Below</p>`

    expect(putSection(body, 1, section)).toBe(
      `<p>Above &amp; beyond</p>${section}<h2>Notes</h2><p>Below</p>`,
    )
  })

  test('a page without the section gets it at the top, with the rest kept', () => {
    expect(putSection('<p>Only notes</p>', 1, section)).toBe(`${section}<p>Only notes</p>`)
  })

  test('a stray closing tag is ignored', () => {
    expect(findSection(`</ac:structured-macro>${section}`)).toEqual({
      start: 22,
      end: 22 + section.length,
    })
  })
})

describe('the further sections of a large plan', () => {
  const second = wrapSection('<p>second</p>', 2)
  const third = wrapSection('<p>third</p>', 3)

  test('each is a named excerpt of its own, never taken for the summary', () => {
    expect(second).toContain('<ac:parameter ac:name="name">handover-2</ac:parameter>')
    expect(findSection(second)).toBeUndefined()
    expect(findSection(`${section}${second}`, 2)).toEqual({
      start: section.length,
      end: section.length + second.length,
    })
  })

  test('a new one goes after the one before it, above what people wrote below', () => {
    const body = `<p>Above</p>${section}<p>Notes</p>`

    const withSecond = putSection(body, 2, second)

    expect(withSecond).toBe(`<p>Above</p>${section}${second}<p>Notes</p>`)
    expect(putSection(withSecond, 3, third)).toBe(
      `<p>Above</p>${section}${second}${third}<p>Notes</p>`,
    )
  })

  test('one already there is replaced where people moved it', () => {
    const body = `${section}<p>Notes</p>${second}<p>End</p>`
    const updated = wrapSection('<p>new</p>', 2)

    expect(putSection(body, 2, updated)).toBe(`${section}<p>Notes</p>${updated}<p>End</p>`)
  })

  test('without the one before it, it goes after the closest earlier one, or at the top', () => {
    expect(putSection(`${section}<p>Notes</p>`, 3, third)).toBe(`${section}${third}<p>Notes</p>`)
    expect(putSection('<p>Notes</p>', 2, second)).toBe(`${second}<p>Notes</p>`)
  })

  test('those a smaller plan no longer needs are removed, and nothing else', () => {
    const body = `${section}${second}<p>Notes</p>${third}<p>End</p>`

    expect(dropSectionsAfter(body, 2)).toBe(`${section}${second}<p>Notes</p><p>End</p>`)
    expect(dropSectionsAfter(body, 1)).toBe(`${section}<p>Notes</p><p>End</p>`)
    expect(dropSectionsAfter(body, 3)).toBe(body)
  })
})

describe('ticked checklist rows', () => {
  test('are known again by their first link and its words', () => {
    expect(taskKey('Filter: <a href="https://x/issues/?filter=1">filter 1</a>. Change it.')).toBe(
      'https://x/issues/?filter=1 filter 1',
    )
  })

  test('without a link are known by their words', () => {
    expect(taskKey('<strong>Automation  rules</strong>. Check\nthem.')).toBe(
      'Automation rules . Check them.',
    )
  })

  test('are read only from Handover’s section, and only when complete', () => {
    const link = '<a href="https://x/browse/A-1">A-1</a>'
    const body = [
      task('complete', 'Outside'),
      wrapSection(
        `<ac:task-list>${task('complete', link)}${task('incomplete', 'Open')}${task('complete', '<strong>Words</strong>')}</ac:task-list>`,
      ),
    ].join('')

    expect(tickedIn(body)).toEqual(new Set(['https://x/browse/A-1 A-1', 'Words']))
  })

  test('a ticked task without a body is known by no words', () => {
    const body = wrapSection(
      '<ac:task-list><ac:task><ac:task-status>complete</ac:task-status></ac:task></ac:task-list>',
    )

    expect(tickedIn(body)).toEqual(new Set(['']))
  })

  test('a page without the section has none ticked', () => {
    expect(tickedIn(task('complete', 'Outside'))).toEqual(new Set())
  })
})
