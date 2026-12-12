import { getAppContext } from '@forge/api'
import type { AppPermissionKey } from './jira/jira-port'

export const prepareHandoversModule = 'prepare-handovers'

// The key differs per app copy and per environment, so it is read from the call's own context.
export const prepareHandoversKey = (): AppPermissionKey => {
  const { appAri, environmentAri } = getAppContext()
  return `ari:cloud:ecosystem::extension/${appAri.appId}/${environmentAri.environmentId}/static/${prepareHandoversModule}`
}
