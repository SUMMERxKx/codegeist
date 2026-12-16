import type { ErrorCode } from '../../shared/errors'

// The model reads these and tells the person in its own words, so each says what happened and
// what the person can do next.
export const aiErrorWords: Record<ErrorCode, string> = {
  NOT_ALLOWED:
    'The person chatting may not do this. Preparing handovers needs Handover’s Prepare handovers permission or Jira admin rights.',
  INVALID_INPUT:
    'Handover could not use these inputs, or the handover is not at a stage where this can be done. Nothing was changed.',
  NOT_VISIBLE:
    'Handover found no such handover or item that the person chatting may work on. Name a handover by the HO number a Handover answer gave. Nothing was changed.',
  REFUSED: 'Atlassian turned the request down. Nothing was changed.',
  RATE_LIMITED: 'Atlassian asked Handover to slow down. Try again in a minute.',
  CONFLICT: 'Someone changed this at the same moment. Read it again, then try again.',
  PRODUCT_NOT_CONNECTED: 'Handover is not installed in one of the products it needs on this site.',
  PRODUCT_UNAVAILABLE: 'An Atlassian product did not answer. Try again in a minute.',
  SCHEMA_NOT_READY: 'Handover’s database is still being set up. Try again in a minute.',
  NO_PAGE_SPACE: 'No space is chosen for handover pages yet. A Jira admin chooses one in Handover.',
  LOCKED:
    'This plan is waiting for a Jira admin’s approval, so it cannot be changed. The admin approves it or sends it back.',
  OWN_HANDOVER: 'Nobody prepares their own handover. Ask a Jira admin or another preparer.',
  OTHER_PREPARER:
    'This person already has an open handover that someone else prepares. Only they, or a Jira admin, can carry it on.',
  AI_WRITES_OFF:
    'This company has not allowed AI to change handovers. Nothing was changed. A Jira admin can allow it in Handover’s Get started page, or the person can make the change on the Handover page.',
  BULK_UNCONFIRMED:
    'Jira did not confirm this change. A Jira admin can retry it on the Handover page, which reads the work item again first.',
  UNKNOWN: 'Something went wrong in Handover. Nothing more is known; try again.',
}
