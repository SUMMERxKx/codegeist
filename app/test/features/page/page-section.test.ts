import { describe, expect, test } from 'vitest'
import {
  findSection,
  replaceSection,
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

    expect(replaceSection(`<p>a</p>${edited}`, section)).toBe(`<p>a</p>${section}`)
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

    expect(replaceSection(body, section)).toBe(
      `<p>Above &amp; beyond</p>${section}<h2>Notes</h2><p>Below</p>`,
    )
  })

  test('a page without the section gets it at the top, with the rest kept', () => {
    expect(replaceSection('<p>Only notes</p>', section)).toBe(`${section}<p>Only notes</p>`)
  })

  test('a stray closing tag is ignored', () => {
    expect(findSection(`</ac:structured-macro>${section}`)).toEqual({
      start: 22,
      end: 22 + section.length,
    })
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
