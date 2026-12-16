import { LoadingButton, SectionMessage, Stack, Text } from '@forge/react'
import React, { useState } from 'react'
import type { SampleOnlyAnswer } from '../../features/review/include-sample-only'
import type { ErrorCode } from '../../shared/errors'
import { callBackend } from '../ui/call-backend'
import { wordsForError } from '../ui/messages'

export const SampleOnly = ({
  handoverId,
  onChosen,
}: {
  handoverId: string
  onChosen: () => void
}) => {
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<SampleOnlyAnswer>()
  const [failed, setFailed] = useState<ErrorCode>()
  const select = () => {
    setBusy(true)
    setFailed(undefined)
    setResult(undefined)
    void callBackend<SampleOnlyAnswer>('includeSampleOnly', { handoverId }).then((answer) => {
      setBusy(false)
      if (!answer.ok) setFailed(answer.code)
      else {
        setResult(answer.value)
        onChosen()
      }
    })
  }
  return (
    <Stack space="space.100">
      <Text>
        Trying the sample? Include only its recorded rows and leave other work out of this plan.
      </Text>
      <LoadingButton isLoading={busy} onClick={select}>
        Include sample rows only
      </LoadingButton>
      {result && (
        <Text>
          {result.included} sample rows included, {result.excluded} other rows excluded.{' '}
          {result.changed} rows changed.
        </Text>
      )}
      {failed && (
        <SectionMessage appearance="error" title="The sample selection was not completed">
          <Text>{wordsForError(failed)} Reload the plan before trying again.</Text>
        </SectionMessage>
      )}
    </Stack>
  )
}
