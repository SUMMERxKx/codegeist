import type { GraphPort } from '../../platform/atlassian/graph/graph-port'
import { AppError } from '../../shared/errors'

export type TeamEvidence =
  | { state: 'reading'; teams: [string, ...string[]] | null; members: string[] }
  | { state: 'found'; members: string[] }
  | { state: 'none' }
  | { state: 'unavailable' }

export type ReadingTeams = Extract<TeamEvidence, { state: 'reading' }>

export const teammateLimit = 100

export const startReadingTeams = (): ReadingTeams => ({
  state: 'reading',
  teams: null,
  members: [],
})

const settled = (members: string[]): TeamEvidence =>
  members.length > 0 ? { state: 'found', members } : { state: 'none' }

const readOne = async (
  graph: GraphPort,
  leaver: string,
  { teams, members }: ReadingTeams,
): Promise<TeamEvidence> => {
  if (teams === null) {
    const [first, ...others] = await graph.listTeamsOf(leaver)
    return first === undefined
      ? { state: 'none' }
      : { state: 'reading', teams: [first, ...others], members }
  }
  const [team, ...rest] = teams
  const read = await graph.listTeamMembers(team)
  const known = [...new Set([...members, ...read.filter((member) => member !== leaver)])].slice(
    0,
    teammateLimit,
  )
  const [next, ...later] = rest
  return next !== undefined && known.length < teammateLimit
    ? { state: 'reading', teams: [next, ...later], members: known }
    : settled(known)
}

// Teamwork Graph is in preview and can refuse or fail on any site, so its answer only ever
// adds evidence: when it cannot answer, suggestions go on without the team signal.
export const readTeams = async (
  graph: GraphPort,
  leaver: string,
  reading: ReadingTeams,
): Promise<TeamEvidence> => {
  try {
    return await readOne(graph, leaver, reading)
  } catch (error) {
    if (error instanceof AppError) return { state: 'unavailable' }
    throw error
  }
}

export const teammatesIn = (team: TeamEvidence): string[] =>
  team.state === 'found' ? team.members : []
