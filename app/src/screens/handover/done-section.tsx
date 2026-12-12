import { LoadingButton, SectionMessage, Stack, Text } from '@forge/react'
import React, { useState } from 'react'
import type { Plan } from '../../features/handover/get-plan'
import type { RetryAnswer } from '../../features/apply/retry-failed'
import type { ErrorCode } from '../../shared/errors'
import { callBackend } from '../ui/call-backend'
import {
  applyBusyWords,
  closedWords,
  outcomeWords,
  retryWords,
  wordsForError,
} from '../ui/messages'

type Props = { plan: Plan; mayRetry: boolean; onRetried: () => void }

export const DoneSection = ({ plan, mayRetry, onRetried }: Props) => {
  const [retrying, setRetrying] = useState(false)
  const [problem, setProblem] = useState<ErrorCode | 'busy' | undefined>()
  const { failed } = plan.review.states

  const retry = () => {
    setRetrying(true)
    void callBackend<RetryAnswer>('retryFailed', { handoverId: plan.handover.id }).then(
      (answer) => {
        setRetrying(false)
        if (!answer.ok) setProblem(answer.code)
        else if (answer.value.retried === 0) setProblem('busy')
        else onRetried()
      },
    )
  }

  return (
    <Stack space="space.200">
      <SectionMessage appearance={failed > 0 ? 'warning' : 'success'} title="Applied">
        <Text>{outcomeWords(plan.review.states)}.</Text>
        <Text>{closedWords(plan.handover.leaverName)}</Text>
        {failed > 0 && mayRetry && <Text>{retryWords(failed)}</Text>}
        {failed > 0 && mayRetry && (
          <LoadingButton isLoading={retrying} onClick={retry}>
            Retry items not moved
          </LoadingButton>
        )}
      </SectionMessage>
      {problem === 'busy' && <Text>{applyBusyWords}</Text>}
      {problem !== undefined && problem !== 'busy' && <Text>{wordsForError(problem)}</Text>}
    </Stack>
  )
}
