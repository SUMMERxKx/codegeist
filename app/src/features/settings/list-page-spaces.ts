import type { ConfluencePort } from '../../platform/atlassian/confluence/confluence-port'
import type { SettingsPort } from '../../platform/db/settings-port'
import { readPageSpace, type PageSpace } from './page-space'

export type PageSpaceChoice = { spaces: PageSpace[]; chosen: PageSpace | null }

export type PageSpacePorts = { confluence: ConfluencePort; settings: SettingsPort }

export const spaceLimit = 250

export const listPageSpaces = async (ports: PageSpacePorts): Promise<PageSpaceChoice> => {
  const [spaces, chosen] = await Promise.all([
    ports.confluence.listSpaces(spaceLimit),
    readPageSpace(ports.settings),
  ])
  return { spaces, chosen }
}
