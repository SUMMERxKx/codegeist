export const sectionName = 'handover'

type Opened = { start: number; tagEnd: number }

export type Span = { start: number; end: number }

const macroTags = /<ac:structured-macro\b[^>]*?(\/?)>|<\/ac:structured-macro>/g
const nameParameter = new RegExp(
  `<ac:parameter ac:name="name">\\s*${sectionName}\\s*</ac:parameter>`,
)

export const wrapSection = (inner: string): string =>
  [
    '<ac:structured-macro ac:name="excerpt" ac:schema-version="1">',
    `<ac:parameter ac:name="name">${sectionName}</ac:parameter>`,
    '<ac:parameter ac:name="hidden">false</ac:parameter>',
    `<ac:rich-text-body>${inner}</ac:rich-text-body>`,
    '</ac:structured-macro>',
  ].join('')

const isSection = (body: string, { start, tagEnd }: Opened, close: number) => {
  if (!body.slice(start, tagEnd).includes('ac:name="excerpt"')) return false
  const [parameters = ''] = body.slice(tagEnd, close).split('<ac:rich-text-body>')
  return nameParameter.test(parameters)
}

// Handover's section is a named excerpt. Macros nest, so the scan pairs each closing tag with
// its own opening tag rather than the first one.
export const findSection = (body: string): Span | undefined => {
  const open: Opened[] = []
  for (const tag of body.matchAll(macroTags)) {
    if (tag[0].startsWith('</')) {
      const opened = open.pop()
      if (opened && isSection(body, opened, tag.index)) {
        return { start: opened.start, end: tag.index + tag[0].length }
      }
    } else if (tag[1] !== '/') {
      open.push({ start: tag.index, tagEnd: tag.index + tag[0].length })
    }
  }
  return undefined
}

export const replaceSection = (body: string, section: string): string => {
  const span = findSection(body)
  return span === undefined
    ? `${section}${body}`
    : `${body.slice(0, span.start)}${section}${body.slice(span.end)}`
}

const plainText = (storage: string) =>
  storage
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

// A task is known again by its first link, or by its words when it has none, because Confluence
// renumbers task ids when people edit the page.
export const taskKey = (taskBody: string): string => {
  const link = /<a\b[^>]*?href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/.exec(taskBody)
  return link ? `${link[1] ?? ''} ${plainText(link[2] ?? '')}` : plainText(taskBody)
}

const tasks = /<ac:task>([\s\S]*?)<\/ac:task>/g
const completeStatus = /<ac:task-status>\s*complete\s*<\/ac:task-status>/
const taskBody = /<ac:task-body>([\s\S]*?)<\/ac:task-body>/

export const tickedIn = (body: string): Set<string> => {
  const span = findSection(body)
  const section = span === undefined ? '' : body.slice(span.start, span.end)
  return new Set(
    [...section.matchAll(tasks)]
      .map(([, task = '']) => task)
      .filter((task) => completeStatus.test(task))
      .map((task) => taskKey(taskBody.exec(task)?.[1] ?? '')),
  )
}
