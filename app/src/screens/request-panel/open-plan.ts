import { router } from '@forge/bridge'

export const handoverPageKey = 'handover'

export const openPlan = (handoverId: string): void => {
  void router.navigate({
    target: 'module',
    moduleKey: handoverPageKey,
    path: `/handover/${handoverId}`,
  })
}
