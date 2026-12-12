import { Button, SectionMessage, Spinner, Stack, Text } from '@forge/react'
import React, { useCallback, useEffect, useMemo, useState } from 'react'
import type { StartAnswer } from '../../features/handover/start-handover'
import type { RequestPanel as Panel } from '../../features/request/get-request-panel'
import type { ErrorCode } from '../../shared/errors'
import type { Envelope } from '../../shared/pipeline'
import { StartSection } from '../handover/start-section'
import { callBackend } from '../ui/call-backend'
import {
  linkedElsewhereTitle,
  linkedElsewhereWords,
  openPlanWords,
  panelFailedTitle,
  panelNotAllowedTitle,
  panelNotAllowedWords,
  panelNotRequestTitle,
  panelNotRequestWords,
  panelStartWords,
  wordsForError,
} from '../ui/messages'
import { openPlan } from './open-plan'
import { PanelHandoverView } from './panel-handover'

const PanelFailure = ({ code, onRetry }: { code: ErrorCode; onRetry: () => void }) => {
  if (code === 'NOT_ALLOWED') {
    return (
      <SectionMessage appearance="information" title={panelNotAllowedTitle}>
        <Text>{panelNotAllowedWords}</Text>
      </SectionMessage>
    )
  }
  if (code === 'NOT_VISIBLE') {
    return (
      <SectionMessage appearance="warning" title={panelNotRequestTitle}>
        <Text>{panelNotRequestWords}</Text>
      </SectionMessage>
    )
  }
  return (
    <SectionMessage appearance="error" title={panelFailedTitle}>
      <Text>{wordsForError(code)}</Text>
      <Button onClick={onRetry}>Try again</Button>
    </SectionMessage>
  )
}

const LinkedElsewhere = ({ start }: { start: StartAnswer }) => (
  <SectionMessage appearance="information" title={linkedElsewhereTitle}>
    <Text>{linkedElsewhereWords(start.number, start.requestKey)}</Text>
    <Button
      onClick={() => {
        openPlan(start.handoverId)
      }}
    >
      {openPlanWords}
    </Button>
  </SectionMessage>
)

export const RequestPanel = ({ requestKey }: { requestKey: string }) => {
  const payload = useMemo(() => ({ requestKey }), [requestKey])
  const [answer, setAnswer] = useState<Envelope<Panel> | undefined>()
  const [elsewhere, setElsewhere] = useState<StartAnswer | undefined>()

  const load = useCallback(() => {
    void callBackend<Panel>('getRequestPanel', payload).then(setAnswer)
  }, [payload])

  useEffect(load, [load])

  const started = useCallback(
    (start: StartAnswer) => {
      setElsewhere(start.requestKey === requestKey ? undefined : start)
      load()
    },
    [requestKey, load],
  )

  if (answer === undefined) return <Spinner label="Loading the handover for this request" />
  if (!answer.ok) return <PanelFailure code={answer.code} onRetry={load} />
  const { handover } = answer.value
  return (
    <Stack space="space.200">
      {handover && <PanelHandoverView handover={handover} onRefresh={load} />}
      {elsewhere && <LinkedElsewhere start={elsewhere} />}
      {(handover === null || handover.status === 'cancelled') && (
        <Stack space="space.100">
          {handover === null && <Text>{panelStartWords}</Text>}
          <StartSection requestKey={requestKey} onStarted={started} />
        </Stack>
      )}
    </Stack>
  )
}
