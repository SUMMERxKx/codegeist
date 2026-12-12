export type CannotMove = { what: string; why: string; where: string }

export const cannotMove: readonly CannotMove[] = [
  {
    what: 'Private dashboards the leaver owns',
    why: 'Jira leaves private dashboards out of search, even for an admin.',
    where: 'Ask the leaver to share or hand them over in Jira before they go.',
  },
  {
    what: 'Board admins and board settings',
    why: 'Handover moves the filter behind a board, and the board keeps working, but it does not change board admins.',
    where: 'Board settings, in each board the leaver administers.',
  },
  {
    what: 'Filter subscriptions',
    why: 'A subscription belongs to the person who set it up and stops when their account does.',
    where: 'Each filter’s Subscriptions, set up again by the successor.',
  },
  {
    what: 'Automation rules',
    why: 'Handover cannot read or change automation rules.',
    where: 'Jira settings, then System, then Automation rules.',
  },
  {
    what: 'Release drivers',
    why: 'Handover lists them, and the successor sets themselves as driver.',
    where: 'Each project’s Releases page.',
  },
  {
    what: 'Confluence content restricted from you, and unpublished drafts',
    why: 'Confluence hides restricted content and other people’s drafts from search.',
    where: 'Ask a space admin, or the leaver before they go.',
  },
]
