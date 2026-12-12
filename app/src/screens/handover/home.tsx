import { Button, Heading, SectionMessage, Spinner, Stack, Text } from '@forge/react'
import { useNavigate } from '@forge/react/router'
import React, { useCallback, useEffect, useState } from 'react'
import type { Viewer } from '../../features/access/get-viewer'
import type { StartAnswer } from '../../features/handover/start-handover'
import type { Envelope } from '../../shared/pipeline'
import { callBackend } from '../ui/call-backend'
import {
  cannotPrepareTitle,
  cannotPrepareWords,
  preparerIntroWords,
  wordsForError,
} from '../ui/messages'
import { HandoverList } from './handover-list'
import { StartSection } from './start-section'

export const Home = () => {
  const navigate = useNavigate()
  const [viewer, setViewer] = useState<Envelope<Viewer> | undefined>()

  const load = useCallback(() => {
    setViewer(undefined)
    void callBackend<Viewer>('getViewer').then(setViewer)
  }, [])

  useEffect(load, [load])

  const open = useCallback(
    (handoverId: string) => {
      navigate(`/handover/${handoverId}`)
    },
    [navigate],
  )
  const started = useCallback(
    ({ handoverId }: StartAnswer) => {
      open(handoverId)
    },
    [open],
  )

  return (
    <Stack space="space.300">
      <Stack space="space.100">
        <Heading size="large">Handover</Heading>
        <Text>Find what a leaver owns, choose who takes it, and keep a record.</Text>
      </Stack>
      {viewer === undefined && <Spinner label="Checking what you can do in Handover" />}
      {viewer?.ok === false && viewer.code === 'NOT_ALLOWED' && (
        <SectionMessage appearance="information" title={cannotPrepareTitle}>
          <Text>{cannotPrepareWords}</Text>
        </SectionMessage>
      )}
      {viewer?.ok === false && viewer.code !== 'NOT_ALLOWED' && (
        <SectionMessage appearance="error" title="Handover could not open">
          <Text>{wordsForError(viewer.code)}</Text>
          <Button onClick={load}>Try again</Button>
        </SectionMessage>
      )}
      {viewer?.ok === true && (
        <Stack space="space.300">
          {viewer.value.role === 'preparer' && <Text>{preparerIntroWords}</Text>}
          <StartSection onStarted={started} />
          <HandoverList role={viewer.value.role} onOpen={open} />
        </Stack>
      )}
    </Stack>
  )
}
