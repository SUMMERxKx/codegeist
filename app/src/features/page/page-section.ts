export const sectionName = 'handover'

type Opened = { start: number; tagEnd: number }

export type Span = { start: number; end: number }

type Section = Span & { number: number }

const macroTags = /<ac:structured-macro\b[^>]*?(\/?)>|<\/ac:structured-macro>/g
const nameParameter = new RegExp(
  `<ac:parameter ac:name="name">\\s*${sectionName}(?:-([2-9]|[1-9]\\d+))?\\s*</ac:parameter>`,
)

// Section 1 is the summary. A plan with more people than one section holds adds numbered ones.
export const wrapSection = (inner: string, number = 1): string =>
  [
    '<ac:structured-macro ac:name="excerpt" ac:schema-version="1">',
    `<ac:parameter ac:name="name">${number === 1 ? sectionName : `${sectionName}-${number}`}</ac:parameter>`,
    '<ac:parameter ac:name="hidden">false</ac:parameter>',
    `<ac:rich-text-body>${inner}</ac:rich-text-body>`,
    '</ac:structured-macro>',
  ].join('')

const numberOf = (body: string, { start, tagEnd }: Opened, close: number): number | undefined => {
  if (!body.slice(start, tagEnd).includes('ac:name="excerpt"')) return undefined
  const [parameters = ''] = body.slice(tagEnd, close).split('<ac:rich-text-body>')
  const named = nameParameter.exec(parameters)
  return named ? Number(named[1] ?? 1) : undefined
}

// Handover's sections are named excerpts. Macros nest, so the scan pairs each closing tag with
// its own opening tag rather than the first one.
const sectionsIn = (body: string): Section[] => {
  const found: Section[] = []
  const open: Opened[] = []
  for (const tag of body.matchAll(macroTags)) {
    if (tag[0].startsWith('</')) {
      const opened = open.pop()
      const number = opened && numberOf(body, opened, tag.index)
      if (opened && number !== undefined) {
        found.push({ number, start: opened.start, end: tag.index + tag[0].length })
      }
    } else if (tag[1] !== '/') {
      open.push({ start: tag.index, tagEnd: tag.index + tag[0].length })
    }
  }
  return found
}

export const findSection = (body: string, number = 1): Span | undefined => {
  const section = sectionsIn(body).find((candidate) => candidate.number === number)
  return section && { start: section.start, end: section.end }
}

const spliced = (body: string, { start, end }: Span, section: string) =>
  `${body.slice(0, start)}${section}${body.slice(end)}`

const endOfSectionBefore = (body: string, number: number): number =>
  sectionsIn(body)
    .filter((section) => section.number < number)
    .sort((a, b) => b.number - a.number)[0]?.end ?? 0

// A section missing from the page goes after the one before it, or at the top.
export const putSection = (body: string, number: number, section: string): string => {
  const at = endOfSectionBefore(body, number)
  return spliced(body, findSection(body, number) ?? { start: at, end: at }, section)
}

export const dropSectionsAfter = (body: string, last: number): string => {
  const extra = sectionsIn(body).find(({ number }) => number > last)
  return extra ? dropSectionsAfter(spliced(body, extra, ''), last) : body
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
