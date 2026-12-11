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
import type { HandoverListing } from '../../features/handover/list-handovers'
import type { Envelope } from '../../shared/pipeline'
import { callBackend } from '../ui/call-backend'
import { handoverLabel, statusLozenges, wordsForError } from '../ui/messages'

const head = {
  cells: [
    { key: 'leaver', content: 'Leaver' },
    { key: 'status', content: 'Status' },
    { key: 'items', content: 'Items' },
    { key: 'action', content: '' },
  ],
}

const rowFor = (handover: HandoverListing, onOpen: (handoverId: string) => void) => {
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
        key: 'action',
        content: (
          <Button
            onClick={() => {
              onOpen(handover.id)
            }}
          >
            {handover.status === 'scanning' ? 'Resume scan' : 'Open'}
          </Button>
        ),
      },
    ],
  }
}

export const HandoverList = ({ onOpen }: { onOpen: (handoverId: string) => void }) => {
  const [answer, setAnswer] = useState<Envelope<HandoverListing[]> | undefined>()

  const load = useCallback(() => {
    setAnswer(undefined)
    void callBackend<HandoverListing[]>('listHandovers').then(setAnswer)
  }, [])

  useEffect(load, [load])

  return (
    <Stack space="space.100">
      <Heading size="medium">All handovers</Heading>
      {answer === undefined && <Spinner label="Loading handovers" />}
      {answer?.ok === false && (
        <SectionMessage appearance="error" title="Handover could not list handovers">
          <Text>{wordsForError(answer.code)}</Text>
          <Button onClick={load}>Try again</Button>
        </SectionMessage>
      )}
      {answer?.ok === true && answer.value.length === 0 && (
        <EmptyState
          header="No handovers yet"
          description="Pick who is leaving above to start one. To try Handover on yourself first, open Get started under Jira settings, Apps."
        />
      )}
      {answer?.ok === true && answer.value.length > 0 && (
        <DynamicTable
          label="All handovers"
          head={head}
          rows={answer.value.map((handover) => rowFor(handover, onOpen))}
          rowsPerPage={50}
        />
      )}
    </Stack>
  )
}
