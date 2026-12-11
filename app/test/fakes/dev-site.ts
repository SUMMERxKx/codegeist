import confluenceSite from '../recordings/confluence/site.json'
import teamsOfUser from '../recordings/graph/teams-of-user.json'
import jiraSite from '../recordings/jira/site.json'
import jsmSite from '../recordings/jsm/site.json'
import { confluenceStateFrom, fakeConfluence } from './fake-confluence'
import { fakeGraph, graphStateFrom } from './fake-graph'
import { fakeJira, jiraStateFrom } from './fake-jira'
import { fakeJsm, jsmStateFrom } from './fake-jsm'
import { fakeSchema } from './fake-schema'

export const siteAdmin = { accountId: '712020:aaaaaaaa-0000-4000-8000-000000000001' }

export type DevSite = Awaited<ReturnType<typeof devSite>>

export const devSite = async () => ({
  jira: fakeJira(await jiraStateFrom(jiraSite)),
  jsm: fakeJsm(await jsmStateFrom(jsmSite)),
  confluence: fakeConfluence(await confluenceStateFrom(confluenceSite, 1)),
  graph: fakeGraph(await graphStateFrom(teamsOfUser, siteAdmin.accountId)),
  schema: fakeSchema(),
})
