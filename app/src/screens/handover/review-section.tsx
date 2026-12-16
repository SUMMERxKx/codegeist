import { LoadingButton, SectionMessage, Stack, Text } from '@forge/react'
import React, { useState } from 'react'
import type { Plan } from '../../features/handover/get-plan'
import type { SubmitAnswer } from '../../features/review/submit-plan'
import type { ErrorCode } from '../../shared/errors'
import { callBackend } from '../ui/call-backend'
import {
  reviewCountsWords,
  submitWords,
  suggestBusyWords,
  whoGetsWhatWords,
  wordsForError,
} from '../ui/messages'
import { SampleOnly } from './sample-only'
import { DefaultSuccessor } from './default-successor'

type Props = { plan: Plan; onChosen: () => void; onSubmitted: () => void }

export const ReviewSection = ({ plan, onChosen, onSubmitted }: Props) => {
  const [submitting, setSubmitting] = useState(false)
  const [failed, setFailed] = useState<ErrorCode | 'busy' | undefined>()

  const submit = () => {
    setSubmitting(true)
    void callBackend<SubmitAnswer>('submitPlan', { handoverId: plan.handover.id }).then(
      (answer) => {
        setSubmitting(false)
        if (!answer.ok) setFailed(answer.code)
        else if (!answer.value.submitted) setFailed('busy')
        else onSubmitted()
      },
    )
  }

  return (
    <Stack space="space.200">
      {plan.hasSampleRows && <SampleOnly handoverId={plan.handover.id} onChosen={onChosen} />}
      <DefaultSuccessor plan={plan} onChosen={onChosen} />
      <Text>{reviewCountsWords(plan.review.states)}.</Text>
      <Text>Who gets what: {whoGetsWhatWords(plan.review.successors, plan.review.people)}</Text>
      <Text>{submitWords}</Text>
      <LoadingButton appearance="primary" isLoading={submitting} onClick={submit}>
        Submit for approval
      </LoadingButton>
      {failed === 'busy' && (
        <SectionMessage appearance="information" title="Still working on this plan">
          <Text>{suggestBusyWords}</Text>
        </SectionMessage>
      )}
      {failed !== undefined && failed !== 'busy' && (
        <SectionMessage appearance="error" title="The plan was not submitted">
          <Text>{wordsForError(failed)}</Text>
        </SectionMessage>
      )}
    </Stack>
  )
}
