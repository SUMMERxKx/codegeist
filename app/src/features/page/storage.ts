const entities: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}

export const escaped = (text: string): string =>
  text.replace(/[&<>"']/g, (character) => entities[character] ?? character)

export const mention = (accountId: string): string =>
  `<ac:link><ri:user ri:account-id="${escaped(accountId)}" /></ac:link>`

// An inline smart link shows each reader the title only if Jira or Confluence lets them see it.
export const smartLink = (href: string): string =>
  `<a href="${escaped(href)}" data-card-appearance="inline">${escaped(href)}</a>`

export const plainLink = (href: string, text: string): string =>
  `<a href="${escaped(href)}">${escaped(text)}</a>`
