import { Button, Inline, LoadingButton, SectionMessage, Stack, Text } from '@forge/react'
import React, { useEffect, useMemo, useRef, useState } from 'react'
import type { Plan } from '../../features/handover/get-plan'
import type { ApproveAnswer } from '../../features/apply/approve-plan'
import type { CheckAgainAnswer } from '../../features/apply/check-again'
import type { ErrorCode } from '../../shared/errors'
import type { Envelope } from '../../shared/pipeline'
import { callBackend } from '../ui/call-backend'
import {
  aiChangeWords,
  aiReasonWords,
  applyBusyWords,
  approveWords,
  blockersWords,
  changedSinceScanWords,
  checkBusyWords,
  checkProgressWords,
  notSearchedWords,
  pageVersionNoteWords,
  planChangedWords,
  preparedByWords,
  searchWords,
  throughAiMoreWords,
  throughAiTitle,
  whoGetsWhatWords,
  wordsForError,
} from '../ui/messages'
import { useSteps } from '../ui/use-steps'
import { SendBackDialog } from './send-back-dialog'
import { StepBanner } from './step-banner'

type Props = { plan: Plan; onChecked: () => void; onApproved: () => void; onSentBack: () => void }

type Problem = ErrorCode | 'busy'

const answered = <Value,>(
  answer: Envelope<Value>,
  read: (value: Value) => boolean,
): Envelope<boolean> => (answer.ok ? { ok: true, value: read(answer.value) } : answer)

const ChangesSinceScan = ({ plan }: { plan: Plan }) => {
  const lines = changedSinceScanWords(plan.review.states, plan.preview.appeared)
  if (lines.length === 0 && plan.preview.notSearched.length === 0) {
    return <Text>Nothing changed since the scan.</Text>
  }
  return (
    <SectionMessage appearance="warning" title="Changed since the scan">
      {lines.map((line) => (
        <Text key={line}>{line}</Text>
      ))}
      {plan.preview.notSearched.map(({ collector, reason }) => (
        <Text key={collector}>
          Not searched again: {searchWords[collector]}. {notSearchedWords[reason]}
        </Text>
      ))}
    </SectionMessage>
  )
}

const ThroughAi = ({ plan }: { plan: Plan }) => {
  const { count, latest } = plan.review.throughAi
  if (count === 0) return null
  return (
    <SectionMessage appearance="discovery" title={throughAiTitle(count)}>
      {latest.map((change, index) => (
        <Stack key={`${String(index)} ${change.action}`} space="space.0">
          <Text>{aiChangeWords(change, plan.review.people)}</Text>
          <Text>{aiReasonWords(change.reason)}</Text>
        </Stack>
      ))}
      {count > latest.length && <Text>{throughAiMoreWords(count, latest.length)}</Text>}
    </SectionMessage>
  )
}

export const ApproveSection = ({ plan, onChecked, onApproved, onSentBack }: Props) => {
  const handoverId = plan.handover.id
  const payload = useMemo(() => ({ handoverId }), [handoverId])
  const checking = useSteps('checkPlan', onChecked, payload)
  const started = useRef(false)
  const [acting, setActing] = useState<'approve' | 'again' | undefined>()
  const [problem, setProblem] = useState<Problem | undefined>()
  const startCheck = checking.start

  useEffect(() => {
    if (!started.current) {
      started.current = true
      startCheck()
    }
  }, [startCheck])

  const act = (
    action: 'approve' | 'again',
    ask: () => Promise<Envelope<boolean>>,
    after: () => void,
  ) => {
    setActing(action)
    setProblem(undefined)
    void ask().then((answer) => {
      setActing(undefined)
      if (!answer.ok) setProblem(answer.code)
      else if (!answer.value) setProblem('busy')
      else after()
      if (!answer.ok && answer.code === 'CONFLICT') onChecked()
    })
  }

  const checked = checking.view.state === 'done'
  const blocking = plan.review.states.choose + plan.review.states.refused

  return (
    <Stack space="space.200">
      <StepBanner
        view={checking.view}
        progress={checkProgressWords}
        busy={checkBusyWords}
        stopped="The check stopped"
        onRetry={startCheck}
      />
      {checked && (
        <Stack space="space.200">
          <Text>{preparedByWords(plan.handover.preparedBy, plan.review.people)}</Text>
          <Text>Checked again just now, as you.</Text>
          <ChangesSinceScan plan={plan} />
          <ThroughAi plan={plan} />
          {blocking > 0 && (
            <SectionMessage appearance="error" title="Successors needed">
              <Text>{blockersWords(plan.review.states)}</Text>
            </SectionMessage>
          )}
          <Text>Who gets what: {whoGetsWhatWords(plan.review.successors, plan.review.people)}</Text>
          <Text>{approveWords}</Text>
          <Text>{pageVersionNoteWords}</Text>
          <Inline space="space.100">
            <LoadingButton
              appearance="primary"
              isLoading={acting === 'approve'}
              isDisabled={blocking > 0 || acting !== undefined}
              onClick={() => {
                act(
                  'approve',
                  () =>
                    callBackend<ApproveAnswer>('approvePlan', {
                      ...payload,
                      mark: plan.review.mark,
                    }).then((answer) => answered(answer, ({ approved }) => approved)),
                  onApproved,
                )
              }}
            >
              Approve and start applying
            </LoadingButton>
            <Button
              isDisabled={acting !== undefined}
              onClick={() => {
                act(
                  'again',
                  () =>
                    callBackend<CheckAgainAnswer>('checkAgain', payload).then((answer) =>
                      answered(answer, ({ restarted }) => restarted),
                    ),
                  startCheck,
                )
              }}
            >
              Check again
            </Button>
            <SendBackDialog plan={plan} isDisabled={acting !== undefined} onSentBack={onSentBack} />
          </Inline>
        </Stack>
      )}
      {problem === 'busy' && (
        <SectionMessage appearance="information" title="Someone else is on it">
          <Text>{applyBusyWords}</Text>
        </SectionMessage>
      )}
      {problem === 'CONFLICT' && (
        <SectionMessage appearance="warning" title="The plan changed">
          <Text>{planChangedWords}</Text>
        </SectionMessage>
      )}
      {problem !== undefined && problem !== 'busy' && problem !== 'CONFLICT' && (
        <SectionMessage appearance="error" title="That did not go through">
          <Text>{wordsForError(problem)}</Text>
        </SectionMessage>
      )}
    </Stack>
  )
}
