import type { ProductPorts } from '../../platform/atlassian/product-ports'
import type { SchemaPort } from '../../platform/db/schema-port'
import { AppError, type ErrorCode } from '../../shared/errors'
import type { Caller } from '../../shared/pipeline'

export type ReadinessLine<Reason extends string> =
  | { state: 'ready'; reason: Reason; count: number; names: string[] }
  | {
      state: 'attention'
      reason: Reason | 'FAILED'
      code?: ErrorCode
      count: number
      names: string[]
    }

export type Readiness = {
  confluence: ReadinessLine<'CONNECTED' | 'NOT_CONNECTED'>
  teamworkGraph: ReadinessLine<'ANSWERS' | 'NO_TEAMS'>
  otherUsers: ReadinessLine<'FOUND' | 'NONE' | 'AT_LEAST'>
  serviceProjects: ReadinessLine<'FOUND' | 'NONE'>
  database: ReadinessLine<'READY' | 'SETTING_UP'>
}

export type ReadinessPorts = ProductPorts & { schema: SchemaPort }

const userLimit = 1000
const serviceDeskLimit = 100

const ready = <Reason extends string>(
  reason: Reason,
  count = 0,
  names: string[] = [],
): ReadinessLine<Reason> => ({ state: 'ready', reason, count, names })

const attention = <Reason extends string>(
  reason: Reason,
  count = 0,
  names: string[] = [],
): ReadinessLine<Reason> => ({ state: 'attention', reason, count, names })

const failedWith = <Reason extends string>(error: unknown): ReadinessLine<Reason> => {
  if (!(error instanceof AppError)) throw error
  return { state: 'attention', reason: 'FAILED', code: error.code, count: 0, names: [] }
}

const settle = <Reason extends string>(
  check: () => Promise<ReadinessLine<Reason>>,
): Promise<ReadinessLine<Reason>> => check().catch(failedWith<Reason>)

const checkConfluence = (ports: ReadinessPorts) =>
  settle<'CONNECTED' | 'NOT_CONNECTED'>(async () => {
    try {
      await ports.confluence.listSpaces(1)
      return ready('CONNECTED')
    } catch (error) {
      if (error instanceof AppError && error.code === 'PRODUCT_NOT_CONNECTED') {
        return attention('NOT_CONNECTED')
      }
      throw error
    }
  })

const checkTeamworkGraph = (ports: ReadinessPorts, caller: Caller) =>
  settle<'ANSWERS' | 'NO_TEAMS'>(async () => {
    const teams = (await ports.graph.listTeamsOf(caller.accountId)).length
    return teams > 0 ? ready('ANSWERS', teams) : attention('NO_TEAMS')
  })

const checkOtherUsers = (ports: ReadinessPorts, caller: Caller) =>
  settle<'FOUND' | 'NONE' | 'AT_LEAST'>(async () => {
    const users = await ports.jira.listUsers(userLimit)
    const others = users.filter(
      (user) =>
        user.active && user.accountType === 'atlassian' && user.accountId !== caller.accountId,
    ).length
    if (others === 0) return attention('NONE')
    return ready(users.length >= userLimit ? 'AT_LEAST' : 'FOUND', others)
  })

const checkServiceProjects = (ports: ReadinessPorts) =>
  settle<'FOUND' | 'NONE'>(async () => {
    const desks = await ports.jsm.listServiceDesks(serviceDeskLimit)
    const names = desks.map((desk) => `${desk.projectName} (${desk.projectKey})`)
    return desks.length > 0 ? ready('FOUND', desks.length, names) : attention('NONE')
  })

const checkDatabase = (ports: ReadinessPorts) =>
  settle<'READY' | 'SETTING_UP'>(async () => {
    const pending = await ports.schema.pendingMigrations()
    if (pending.length === 0) return ready('READY')
    await ports.schema.startMigrations()
    return attention('SETTING_UP', pending.length)
  })

export const checkReadiness = async (ports: ReadinessPorts, caller: Caller): Promise<Readiness> => {
  const [confluence, teamworkGraph, otherUsers, serviceProjects, database] = await Promise.all([
    checkConfluence(ports),
    checkTeamworkGraph(ports, caller),
    checkOtherUsers(ports, caller),
    checkServiceProjects(ports),
    checkDatabase(ports),
  ])
  return { confluence, teamworkGraph, otherUsers, serviceProjects, database }
}
