import { Button, ProgressBar, SectionMessage, Stack, Text } from '@forge/react'
import React from 'react'
import type { ErrorCode } from '../../shared/errors'
import { pausedWords, wordsForError } from '../ui/messages'
import type { StepsView } from '../ui/use-steps'

type Props = {
  view: StepsView
  progress: (done: number, total: number) => string
  busy: string
  stopped: string
  onRetry: () => void
  failureWords?: (code: ErrorCode) => string
}

export const StepBanner = ({
  view,
  progress,
  busy,
  stopped,
  onRetry,
  failureWords = wordsForError,
}: Props) => {
  switch (view.state) {
    case 'running':
      return (
        <Stack space="space.050">
          <ProgressBar
            value={view.total === 0 ? 0 : view.done / view.total}
            isIndeterminate={view.total === 0}
            ariaLabel={progress(view.done, view.total)}
          />
          <Text>{progress(view.done, view.total)}</Text>
        </Stack>
      )
    case 'paused':
      return (
        <SectionMessage appearance="information" title="Paused for a moment">
          <Text>{pausedWords(view.until)}</Text>
        </SectionMessage>
      )
    case 'busy':
      return (
        <SectionMessage appearance="information" title="Someone else is on it">
          <Text>{busy}</Text>
        </SectionMessage>
      )
    case 'failed':
      return (
        <SectionMessage appearance="error" title={stopped}>
          <Text>{failureWords(view.code)}</Text>
          <Button onClick={onRetry}>Try again</Button>
        </SectionMessage>
      )
    case 'idle':
    case 'done':
      return null
  }
}
