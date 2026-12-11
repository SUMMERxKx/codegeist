import { Button, ProgressBar, SectionMessage, Stack, Text } from '@forge/react'
import React from 'react'
import { pausedWords, suggestBusyWords, suggestProgressWords, wordsForError } from '../ui/messages'
import type { StepsView } from '../ui/use-steps'

type Props = { view: StepsView; onRetry: () => void }

export const SuggestBanner = ({ view, onRetry }: Props) => {
  switch (view.state) {
    case 'running':
      return (
        <Stack space="space.050">
          <ProgressBar
            value={view.total === 0 ? 0 : view.done / view.total}
            isIndeterminate={view.total === 0}
            ariaLabel={suggestProgressWords(view.done, view.total)}
          />
          <Text>
            Suggesting successors: {suggestProgressWords(view.done, view.total)}. You can leave this
            page. Suggesting carries on from here when you open this handover again.
          </Text>
        </Stack>
      )
    case 'paused':
      return (
        <SectionMessage appearance="information" title="Suggestions paused for a moment">
          <Text>{pausedWords(view.until)}</Text>
        </SectionMessage>
      )
    case 'busy':
      return (
        <SectionMessage appearance="information" title="Already suggesting">
          <Text>{suggestBusyWords}</Text>
        </SectionMessage>
      )
    case 'failed':
      return (
        <SectionMessage appearance="error" title="Suggestions stopped">
          <Text>{wordsForError(view.code)} The suggestions made so far are kept.</Text>
          <Button onClick={onRetry}>Try again</Button>
        </SectionMessage>
      )
    case 'idle':
    case 'done':
      return null
  }
}
