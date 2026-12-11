import type { JiraProject, Myself } from '../../platform/atlassian/jira/jira-port'
import type { ServiceDesk } from '../../platform/atlassian/jsm/jsm-port'
import { AppError } from '../../shared/errors'
import { readPageSpace, type PageSpace } from '../settings/page-space'
import type { SamplePorts } from './sample-ports'

export type SkipReason =
  | 'NO_SOFTWARE_PROJECT'
  | 'NO_WORK_ITEM_TYPE'
  | 'NO_PAGE_SPACE'
  | 'NO_SERVICE_PROJECT'
  | 'NO_SIMPLE_REQUEST_TYPE'

export type SampleProject = JiraProject & { workItemTypeId: string }

export type SampleDesk = ServiceDesk & { requestTypeId: string }

export type SamplePlan = {
  me: Myself
  project: SampleProject | null
  space: PageSpace | null
  desk: SampleDesk | null
  skipped: SkipReason[]
}

type Found<Value> = { value: Value; skipped?: never } | { value: null; skipped: SkipReason }

const requestTypesTried = 5
const fieldsEveryRequestHas = new Set(['summary'])

const projectFor = async ({ jira }: SamplePorts): Promise<Found<SampleProject>> => {
  const project = await jira.findSoftwareProject()
  if (!project) return { value: null, skipped: 'NO_SOFTWARE_PROJECT' }
  const types = (await jira.listWorkItemTypes(project.id)).filter((type) => !type.subtask)
  const type = types.find(({ name }) => name === 'Task') ?? types[0]
  if (!type) return { value: null, skipped: 'NO_WORK_ITEM_TYPE' }
  return { value: { ...project, workItemTypeId: type.id } }
}

const spaceFor = async ({ settings }: SamplePorts): Promise<Found<PageSpace>> => {
  const space = await readPageSpace(settings)
  return space ? { value: space } : { value: null, skipped: 'NO_PAGE_SPACE' }
}

// JSM answers 404 when Service Management is not on the site at all.
const serviceDeskOn = async ({ jsm }: SamplePorts): Promise<ServiceDesk | undefined> => {
  try {
    return (await jsm.listServiceDesks(1))[0]
  } catch (error) {
    if (error instanceof AppError && error.code === 'NOT_VISIBLE') return undefined
    throw error
  }
}

const deskFor = async (ports: SamplePorts): Promise<Found<SampleDesk>> => {
  const desk = await serviceDeskOn(ports)
  if (!desk) return { value: null, skipped: 'NO_SERVICE_PROJECT' }
  const types = await ports.jsm.listRequestTypes(desk.id)
  const offboardingFirst = [
    ...types.filter(({ name }) => /offboard/i.test(name)),
    ...types.filter(({ name }) => !/offboard/i.test(name)),
  ].slice(0, requestTypesTried)
  for (const type of offboardingFirst) {
    const required = await ports.jsm.listRequiredFields(desk.id, type.id)
    if (required.every((field) => fieldsEveryRequestHas.has(field))) {
      return { value: { ...desk, requestTypeId: type.id } }
    }
  }
  return { value: null, skipped: 'NO_SIMPLE_REQUEST_TYPE' }
}

export const planSample = async (ports: SamplePorts): Promise<SamplePlan> => {
  const me = await ports.jira.getMyself()
  const project = await projectFor(ports)
  const space = await spaceFor(ports)
  const desk = await deskFor(ports)
  return {
    me,
    project: project.value,
    space: space.value,
    desk: desk.value,
    skipped: [project, space, desk].flatMap(({ skipped }) => skipped ?? []),
  }
}
