import {
  Button,
  DynamicTable,
  EmptyState,
  Heading,
  Lozenge,
  SectionMessage,
  Spinner,
  Stack,
  Text,
} from '@forge/react'
import React, { useCallback, useEffect, useState } from 'react'
import type { HandoverListing, HandoversAnswer } from '../../features/handover/list-handovers'
import type { PeopleLabels } from '../../features/handover/people-labels'
import type { Envelope } from '../../shared/pipeline'
import type { Role } from '../../shared/role'
import { callBackend } from '../ui/call-backend'
import {
  handoverLabel,
  personWords,
  statusLozenges,
  waitingForYouWords,
  wordsForError,
  yourHandoversWords,
} from '../ui/messages'

const head = {
  cells: [
    { key: 'leaver', content: 'Leaver' },
    { key: 'status', content: 'Status' },
    { key: 'items', content: 'Items' },
    { key: 'preparer', content: 'Prepared by' },
    { key: 'action', content: '' },
  ],
}

const actionWords = (handover: HandoverListing, role: Role) => {
  if (handover.status === 'scanning') return 'Resume scan'
  return role === 'admin' && handover.status === 'waiting' ? 'Review' : 'Open'
}

type Rows = {
  handovers: HandoverListing[]
  people: PeopleLabels
  role: Role
  onOpen: (handoverId: string) => void
}

const rowsFor = ({ handovers, people, role, onOpen }: Rows) =>
  handovers.map((handover) => {
    const status = statusLozenges[handover.status]
    return {
      key: handover.id,
      cells: [
        { key: 'leaver', content: handoverLabel(handover) },
        {
          key: 'status',
          content: <Lozenge appearance={status.appearance}>{status.words}</Lozenge>,
        },
        { key: 'items', content: String(handover.items) },
        {
          key: 'preparer',
          content: personWords(handover.preparedBy, people[handover.preparedBy]),
        },
        {
          key: 'action',
          content: (
            <Button
              onClick={() => {
                onOpen(handover.id)
              }}
            >
              {actionWords(handover, role)}
            </Button>
          ),
        },
      ],
    }
  })

type Props = { role: Role; onOpen: (handoverId: string) => void }

export const HandoverList = ({ role, onOpen }: Props) => {
  const [answer, setAnswer] = useState<Envelope<HandoversAnswer> | undefined>()

  const load = useCallback(() => {
    setAnswer(undefined)
    void callBackend<HandoversAnswer>('listHandovers').then(setAnswer)
  }, [])

  useEffect(load, [load])

  const listed = answer?.ok === true ? answer.value : undefined
  const waiting =
    role === 'admin' ? (listed?.handovers ?? []).filter(({ status }) => status === 'waiting') : []
  return (
    <Stack space="space.300">
      {listed && waiting.length > 0 && (
        <Stack space="space.100">
          <Heading size="medium">{waitingForYouWords}</Heading>
          <DynamicTable
            label={waitingForYouWords}
            head={head}
            rows={rowsFor({ ...listed, handovers: waiting, role, onOpen })}
          />
        </Stack>
      )}
      <Stack space="space.100">
        <Heading size="medium">{role === 'admin' ? 'All handovers' : yourHandoversWords}</Heading>
        {answer === undefined && <Spinner label="Loading handovers" />}
        {answer?.ok === false && (
          <SectionMessage appearance="error" title="Handover could not list handovers">
            <Text>{wordsForError(answer.code)}</Text>
            <Button onClick={load}>Try again</Button>
          </SectionMessage>
        )}
        {listed && listed.handovers.length === 0 && (
          <EmptyState
            header="No handovers yet"
            description={
              role === 'admin'
                ? 'Pick who is leaving above to start one. To try Handover on yourself first, open Jira settings (the gear), Marketplace apps, then Handover under Apps in the left menu.'
                : 'Pick who is leaving above to start one.'
            }
          />
        )}
        {listed && listed.handovers.length > 0 && (
          <DynamicTable
            label={role === 'admin' ? 'All handovers' : yourHandoversWords}
            head={head}
            rows={rowsFor({ ...listed, role, onOpen })}
            rowsPerPage={50}
          />
        )}
      </Stack>
    </Stack>
  )
}
