import { Button, Inline, Link, Lozenge, SectionMessage, Stack, Text } from '@forge/react'
import React from 'react'
import type { NoteState, PanelHandover } from '../../features/request/get-request-panel'
import {
  noteWords,
  openPageWords,
  openPlanWords,
  outcomeWords,
  pageNotWrittenWords,
  panelCancelledWords,
  panelCountsWords,
  panelPreparedElsewhereWords,
  panelStageWords,
  personWords,
  refreshWords,
  statusLozenges,
} from '../ui/messages'
import { openPlan } from './open-plan'

const NoteLine = ({ note }: { note: NoteState }) =>
  note === 'added' ? (
    <Text>{noteWords.added}</Text>
  ) : (
    <SectionMessage appearance="warning">
      <Text>{noteWords[note]}</Text>
    </SectionMessage>
  )

const Progress = ({ handover }: { handover: PanelHandover }) => {
  if (handover.status === 'cancelled') {
    return (
      <SectionMessage appearance="information">
        <Text>{panelCancelledWords(handover.number)}</Text>
      </SectionMessage>
    )
  }
  const { preparedBy, people } = handover
  if (!handover.mayOpen) {
    return <Text>{panelPreparedElsewhereWords(personWords(preparedBy, people[preparedBy]))}</Text>
  }
  const counts =
    handover.status === 'done'
      ? outcomeWords(handover.states)
      : panelCountsWords(
          handover.items,
          handover.withSuccessor,
          personWords(preparedBy, people[preparedBy]),
        )
  return (
    <Stack space="space.050">
      <Text>{panelStageWords[handover.status]}</Text>
      {handover.status !== 'scanning' && <Text>{counts}</Text>}
    </Stack>
  )
}

type Props = { handover: PanelHandover; onRefresh: () => void }

export const PanelHandoverView = ({ handover, onRefresh }: Props) => {
  const lozenge = statusLozenges[handover.status]
  const { leaverAccountId, people } = handover
  return (
    <Stack space="space.150">
      <Inline space="space.100" alignBlock="center" shouldWrap>
        <Lozenge appearance={lozenge.appearance}>{lozenge.words}</Lozenge>
        <Text>{`HO-${handover.number} · ${personWords(leaverAccountId, people[leaverAccountId])}`}</Text>
      </Inline>
      <Progress handover={handover} />
      <Inline space="space.150" alignBlock="center" shouldWrap>
        {handover.mayOpen && (
          <Button
            appearance="primary"
            onClick={() => {
              openPlan(handover.id)
            }}
          >
            {openPlanWords}
          </Button>
        )}
        {handover.pageUrl !== null && (
          <Text>
            <Link href={handover.pageUrl} openNewTab>
              {openPageWords}
            </Link>
          </Text>
        )}
        <Button appearance="subtle" onClick={onRefresh}>
          {refreshWords}
        </Button>
      </Inline>
      {handover.pageUrl === null && handover.status !== 'cancelled' && (
        <Text>{pageNotWrittenWords}</Text>
      )}
      {handover.note !== null && <NoteLine note={handover.note} />}
    </Stack>
  )
}
