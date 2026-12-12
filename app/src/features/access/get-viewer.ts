import type { Caller } from '../../shared/pipeline'
import type { Role } from '../../shared/role'

export type Viewer = { role: Role }

export const getViewer = ({ role }: Caller): Promise<Viewer> => Promise.resolve({ role })
