import type { Reason, ReasonSource, Suggestion } from '../../platform/db/suggestions-port'

export type { Reason, ReasonSource, Suggestion }

const points = {
  perTouch: 3,
  mostForTouches: 9,
  sameTeam: 4,
  leadsProject: 3,
  activeInProject: 2,
} as const

const touches = (
  kind: 'commented' | 'edited',
  source: Reason['source'],
  count: number,
): Reason => ({
  kind,
  source,
  points: Math.min(points.mostForTouches, points.perTouch * count),
  count,
  place: null,
})

const commented = (count: number): Reason => touches('commented', 'jira', count)

const edited = (count: number): Reason => touches('edited', 'confluence', count)

const sameTeam: Reason = {
  kind: 'same_team',
  source: 'teamwork_graph',
  points: points.sameTeam,
  count: 0,
  place: null,
}

const leadsProject = (projectKey: string): Reason => ({
  kind: 'leads_project',
  source: 'jira',
  points: points.leadsProject,
  count: 0,
  place: projectKey,
})

const activeInProject = (projectKey: string): Reason => ({
  kind: 'active_in_project',
  source: 'jira',
  points: points.activeInProject,
  count: 0,
  place: projectKey,
})

const defaultSuccessor: Reason = {
  kind: 'default_successor',
  source: 'handover',
  points: 0,
  count: 0,
  place: null,
}

export const reasons = {
  commented,
  edited,
  sameTeam,
  leadsProject,
  activeInProject,
  defaultSuccessor,
}
