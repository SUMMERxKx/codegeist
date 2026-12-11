import { makeSample } from '../../../src/features/sample/make-sample'
import { removeSample } from '../../../src/features/sample/remove-sample'
import { runSlice } from '../../../src/platform/steps/run-slice'
import type { Step } from '../../../src/shared/step'
import { devSite, type DevSite } from '../../fakes/dev-site'

export const itOperations = { id: '98305', key: 'IT', name: 'IT Operations' }

export const readySite = async (): Promise<DevSite> => {
  const site = await devSite()
  await site.settings.write('setting:page-space', itOperations)
  return site
}

export const makeSlice = (site: DevSite): Promise<Step> => runSlice(site, makeSample(site))

export const removeSlice = (site: DevSite): Promise<Step> => runSlice(site, removeSample(site))

export const untilSettled = async (run: () => Promise<Step>): Promise<Step[]> => {
  const steps: Step[] = []
  for (let slices = 0; slices < 50; slices += 1) {
    const step = await run()
    steps.push(step)
    if (step.state !== 'running') return steps
  }
  throw new Error('The job never settled')
}

export const lastOf = (steps: Step[]): Step | undefined => steps.at(-1)

export const productObjects = (site: DevSite) => ({
  workItems: site.jira.state.workItems.map(({ id, key, summary, assignee, labels, reporter }) => ({
    id,
    key,
    summary,
    assignee,
    labels,
    reporter,
  })),
  filters: structuredClone(site.jira.state.filters),
  dashboards: structuredClone(site.jira.state.dashboards),
  components: structuredClone(site.jira.state.components),
  pages: structuredClone(site.confluence.state.pages),
})

export const recordsOf = (site: DevSite) =>
  site.sampleRecords.state.rows.map(({ seq, objectType, status, refId }) => ({
    seq,
    objectType,
    status,
    refId,
  }))
