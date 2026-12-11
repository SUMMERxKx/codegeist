import { perProject } from '../per-project'

export const findReleaseDrivers = perProject({
  list: ({ jira }, projectKey, startAt) => jira.listUnreleasedVersions(projectKey, startAt),
  found: ({ id, name }, project) => ({
    itemType: 'release_driver',
    refId: id,
    title: name,
    url: `/projects/${project.key}/versions/${id}`,
    context: { projectKey: project.key },
  }),
})
