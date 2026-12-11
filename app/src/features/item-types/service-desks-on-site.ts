import type { JsmPort, ServiceDesk } from '../../platform/atlassian/jsm/jsm-port'
import { AppError } from '../../shared/errors'

// JSM answers 404 when Service Management is not on the site at all.
export const serviceDesksOnSite = async (jsm: JsmPort, max: number): Promise<ServiceDesk[]> => {
  try {
    return await jsm.listServiceDesks(max)
  } catch (error) {
    if (error instanceof AppError && error.code === 'NOT_VISIBLE') return []
    throw error
  }
}
