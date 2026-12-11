import type { Readiness } from '../../features/setup/check-readiness'
import type { ErrorCode } from '../../shared/errors'

type Check = keyof Readiness

export const checkLabels: Record<Check | 'jiraAdmin', string> = {
  jiraAdmin: 'You are a Jira admin',
  confluence: 'Confluence is connected',
  teamworkGraph: 'Teamwork Graph answers',
  otherUsers: 'Other active people exist',
  serviceProjects: 'A service project exists',
  database: 'Database is set up',
}

const errorWords: Record<ErrorCode, string> = {
  NOT_ALLOWED: 'You do not have permission for this.',
  NOT_VISIBLE:
    'The product answered "not found". It may not be on this site, or you cannot see it.',
  RATE_LIMITED: 'Atlassian asked Handover to slow down. Try again in a minute.',
  PRODUCT_NOT_CONNECTED: 'Handover is not installed in this product on this site.',
  PRODUCT_UNAVAILABLE: 'The product did not answer. Try again in a minute.',
  SCHEMA_NOT_READY: 'The database is still being set up. Try again in a minute.',
  UNKNOWN: 'Something went wrong. Try again, and check the app logs if it keeps happening.',
}

export const wordsForError = (code: ErrorCode): string => errorWords[code]

export const notAdminWords =
  'Only Jira admins can use Get started. Ask a Jira admin, or a site admin, to open it.'

const people = (count: number) =>
  count === 1 ? '1 other active person' : `${count} other active people`

const reasonWords: { [C in Check]: (line: Readiness[C]) => string } = {
  confluence: (line) =>
    line.reason === 'CONNECTED'
      ? 'Handover can read Confluence spaces.'
      : 'Install Handover in Confluence on this site to find pages and write handover pages.',
  teamworkGraph: (line) =>
    line.reason === 'ANSWERS'
      ? `It knows ${line.count === 1 ? '1 team' : `${line.count} teams`} you are in.`
      : 'It answered, but knows no team you are in. Suggestions will use Jira and Confluence history only.',
  otherUsers: (line) => {
    if (line.reason === 'NONE') {
      return 'Nobody else is active on this site. Invite a second person to hand work to.'
    }
    return line.reason === 'AT_LEAST' ? `At least ${people(line.count)}.` : `${people(line.count)}.`
  },
  serviceProjects: (line) =>
    line.reason === 'FOUND'
      ? line.names.join(', ')
      : 'Optional. Needed only for starting a handover from an offboarding request.',
  database: (line) =>
    line.reason === 'READY'
      ? 'All tables are in place.'
      : `Setting up: ${line.count} steps to go. Reload in a minute.`,
}

export const wordsForLine = <C extends Check>(check: C, line: Readiness[C]): string =>
  line.state === 'attention' && line.reason === 'FAILED'
    ? wordsForError(line.code ?? 'UNKNOWN')
    : reasonWords[check](line)
