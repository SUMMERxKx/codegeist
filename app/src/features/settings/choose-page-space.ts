import { AppError } from '../../shared/errors'
import { spaceLimit, type PageSpacePorts } from './list-page-spaces'
import type { PageSpace } from './page-space'

export type SpaceChoice = { spaceId: string }

export const readSpaceChoice = (payload: unknown): SpaceChoice => {
  const spaceId = (payload as { spaceId?: unknown } | null | undefined)?.spaceId
  if (typeof spaceId !== 'string' || spaceId === '') throw new AppError('INVALID_INPUT')
  return { spaceId }
}

export const choosePageSpace = async (
  ports: PageSpacePorts,
  { spaceId }: SpaceChoice,
): Promise<PageSpace> => {
  const space = (await ports.confluence.listSpaces(spaceLimit)).find(({ id }) => id === spaceId)
  if (!space) throw new AppError('NOT_VISIBLE')
  await ports.settings.write('setting:page-space', space)
  return space
}
