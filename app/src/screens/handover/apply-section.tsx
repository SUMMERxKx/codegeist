import { Button, ProgressBar, SectionMessage, Stack, Text } from '@forge/react'
import React, { useEffect, useMemo, useRef } from 'react'
import type { Plan } from '../../features/handover/get-plan'
import {
  applyBusyWords,
  applyOrderWords,
  keepOpenWords,
  movedProgressWords,
  pageFirstWords,
  resumeWords,
} from '../ui/messages'
import { useSteps } from '../ui/use-steps'
import { StepBanner } from './step-banner'

type Props = { plan: Plan; autoStart: boolean; holding: boolean; onSettled: () => void }

export const ApplySection = ({ plan, autoStart, holding, onSettled }: Props) => {
  const handoverId = plan.handover.id
  const payload = useMemo(() => ({ handoverId }), [handoverId])
  const applying = useSteps('applyHandover', onSettled, payload)
  const started = useRef(false)
  const startApply = applying.start

  useEffect(() => {
    if (autoStart && !holding && !started.current) {
      started.current = true
      startApply()
    }
  }, [autoStart, holding, startApply])

  const { done, total } = plan.apply
  return (
    <Stack space="space.200">
      <Text>{applyOrderWords}</Text>
      {holding && (
        <SectionMessage appearance="information" title="Writing the handover page">
          <Text>{pageFirstWords}</Text>
        </SectionMessage>
      )}
      {!holding && applying.view.state === 'idle' && (
        <SectionMessage appearance="information" title="Continue applying">
          <Text>{resumeWords(done, total)}</Text>
          <ProgressBar
            value={total === 0 ? 0 : done / total}
            ariaLabel={movedProgressWords(done, total)}
          />
          <Button appearance="primary" onClick={startApply}>
            Continue
          </Button>
        </SectionMessage>
      )}
      {applying.view.state !== 'idle' && (
        <SectionMessage appearance="warning" title="Keep this tab open and in front">
          <Text>{keepOpenWords}</Text>
        </SectionMessage>
      )}
      <StepBanner
        view={applying.view}
        progress={movedProgressWords}
        busy={applyBusyWords}
        stopped="Applying stopped"
        onRetry={startApply}
      />
    </Stack>
  )
}
