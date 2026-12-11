import { Button, ProgressBar, SectionMessage, Stack, Text } from '@forge/react'
import React from 'react'
import type { ScanProgress } from '../../features/handover/get-plan'
import {
  notSearchedWords,
  pausedWords,
  scanBusyWords,
  scanProgressWords,
  searchWords,
  wordsForError,
} from '../ui/messages'
import type { StepsView } from '../ui/use-steps'

type Props = { scan: ScanProgress; view: StepsView; onRetry: () => void }

const Running = ({ done, total }: { done: number; total: number }) => (
  <Stack space="space.050">
    <ProgressBar
      value={total === 0 ? 0 : done / total}
      isIndeterminate={total === 0}
      ariaLabel={scanProgressWords(done, total)}
    />
    <Text>
      Scanning: {scanProgressWords(done, total)}. You can leave this page. The scan carries on from
      here when you open this handover again.
    </Text>
  </Stack>
)

export const ScanBanner = ({ scan, view, onRetry }: Props) => {
  switch (view.state) {
    case 'running':
      return <Running done={view.done} total={view.total} />
    case 'paused':
      return (
        <SectionMessage appearance="information" title="Scan paused for a moment">
          <Text>{pausedWords(view.until)}</Text>
        </SectionMessage>
      )
    case 'busy':
      return (
        <SectionMessage appearance="information" title="Already scanning">
          <Text>{scanBusyWords}</Text>
        </SectionMessage>
      )
    case 'failed':
      return (
        <SectionMessage appearance="error" title="The scan stopped">
          <Text>{wordsForError(view.code)} What was found so far is kept.</Text>
          <Button onClick={onRetry}>Try again</Button>
        </SectionMessage>
      )
    case 'idle':
    case 'done':
      if (!scan.finished) return <Running done={scan.searched} total={scan.total} />
      if (scan.notSearched.length === 0) return null
      return (
        <SectionMessage appearance="warning" title="Some searches could not run">
          {scan.notSearched.map(({ collector, reason }) => (
            <Text key={collector}>
              {searchWords[collector]}: {notSearchedWords[reason]}
            </Text>
          ))}
          <Text>Check these by hand. They are not counted below.</Text>
        </SectionMessage>
      )
  }
}
