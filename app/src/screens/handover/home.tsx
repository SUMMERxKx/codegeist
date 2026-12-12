import { Heading, Stack, Text } from '@forge/react'
import { useNavigate } from '@forge/react/router'
import React, { useCallback } from 'react'
import type { StartAnswer } from '../../features/handover/start-handover'
import { HandoverList } from './handover-list'
import { StartSection } from './start-section'

export const Home = () => {
  const navigate = useNavigate()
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
      <StartSection onStarted={started} />
      <HandoverList onOpen={open} />
    </Stack>
  )
}
