import type { JsmPort } from '../../platform/atlassian/jsm/jsm-port'
import { serviceDesksOnSite } from './service-desks-on-site'

export const serviceProjectLimit = 100

export const serviceProjectKeys = async (jsm: JsmPort): Promise<string[]> =>
  (await serviceDesksOnSite(jsm, serviceProjectLimit)).map(({ projectKey }) => projectKey)
