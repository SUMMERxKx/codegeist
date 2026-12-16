import type { Caller } from '../../src/shared/pipeline'
import confluenceSite from '../recordings/confluence/site.json'
import teamMembers from '../recordings/graph/team-members.json'
import teamsOfUser from '../recordings/graph/teams-of-user.json'
import jiraSite from '../recordings/jira/site.json'
import jsmSite from '../recordings/jsm/site.json'
import { fakeActionLog } from './fake-action-log'
import { fakeClock } from './fake-clock'
import { confluenceStateFrom, fakeConfluence } from './fake-confluence'
import { fakeGraph, graphStateFrom } from './fake-graph'
import { fakeHandovers } from './fake-handovers'
import { fakeItems } from './fake-items'
import { fakeJira, jiraStateFrom } from './fake-jira'
import { fakeJsm, jsmStateFrom } from './fake-jsm'
import { fakeSampleRecords } from './fake-sample-records'
import { fakeSchema } from './fake-schema'
import { fakeSettings } from './fake-settings'
import { fakeStepStates } from './fake-step-states'
import { fakeSuggestions } from './fake-suggestions'
import type { GraphRecordings } from './recorded-graph'

export const siteAdmin: Caller = {
  accountId: '712020:aaaaaaaa-0000-4000-8000-000000000001',
  role: 'admin',
}

export const graphSite: GraphRecordings = {
  handover_teamsOfUser: teamsOfUser,
  handover_teamMembers: teamMembers,
}

export type DevSite = Awaited<ReturnType<typeof devSite>>

export const devSite = async () => {
  const jira = fakeJira(await jiraStateFrom(jiraSite))
  const items = fakeItems()
  return {
    jira,
    jsm: fakeJsm(await jsmStateFrom(jsmSite), jira),
    confluence: fakeConfluence(await confluenceStateFrom(confluenceSite, 250, siteAdmin.accountId)),
    graph: fakeGraph(await graphStateFrom(graphSite, siteAdmin.accountId)),
    schema: fakeSchema(),
    settings: fakeSettings(),
    sampleRecords: fakeSampleRecords(items),
    steps: fakeStepStates(),
    handovers: fakeHandovers(items),
    items,
    suggestions: fakeSuggestions(),
    actionLog: fakeActionLog(),
    clock: fakeClock(),
  }
}
