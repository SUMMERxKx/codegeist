import { perProject } from '../per-project'

export const findComponentLeads = perProject({
  list: ({ jira }, projectKey, startAt) => jira.listComponentLeads(projectKey, startAt),
  found: ({ id, name }, project) => ({
    itemType: 'component_lead',
    refId: id,
    title: name,
    url: `/browse/${project.key}`,
    context: { projectKey: project.key },
  }),
})
