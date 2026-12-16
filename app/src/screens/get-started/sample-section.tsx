import {
  Button,
  ButtonGroup,
  Heading,
  LoadingButton,
  ProgressBar,
  SectionMessage,
  Spinner,
  Stack,
  Text,
} from '@forge/react'
import React, { useCallback, useEffect, useState } from 'react'
import type { SampleSummary } from '../../features/sample/sample-summary'
import type { Envelope } from '../../shared/pipeline'
import { callBackend } from '../ui/call-backend'
import {
  busyWords,
  keptPagesWords,
  madeWords,
  notVisibleWords,
  refusedTitle,
  refusedWords,
  pausedWords,
  placesWords,
  skippedWords,
  unresolvedTitle,
  unresolvedWords,
  wordsForError,
} from '../ui/messages'
import { useSteps, type StepsView } from '../ui/use-steps'

type Job = 'make' | 'remove'

const isActive = (view: StepsView) =>
  view.state === 'running' || view.state === 'paused' || view.state === 'busy'

const verb: Record<Job, string> = { make: 'made', remove: 'removed' }

const Progress = ({ view, job, onRetry }: { view: StepsView; job: Job; onRetry: () => void }) => {
  switch (view.state) {
    case 'running':
      return (
        <ProgressBar
          value={view.total === 0 ? 0 : view.done / view.total}
          isIndeterminate={view.total === 0}
          ariaLabel={`${view.done} of ${view.total} ${verb[job]}`}
        />
      )
    case 'paused':
      return (
        <SectionMessage appearance="information" title="Paused for a moment">
          <Text>{pausedWords(view.until)}</Text>
        </SectionMessage>
      )
    case 'busy':
      return (
        <SectionMessage appearance="information" title="Already running">
          <Text>{busyWords}</Text>
        </SectionMessage>
      )
    case 'failed':
      return (
        <SectionMessage
          appearance="error"
          title={
            job === 'make' ? 'The sample was not finished' : 'The sample was not fully removed'
          }
        >
          <Text>{wordsForError(view.code)}</Text>
          <Button onClick={onRetry}>Try again</Button>
        </SectionMessage>
      )
    case 'idle':
    case 'done':
      return null
  }
}

const nothingLeft = ({ refused, unresolved }: SampleSummary) =>
  refused.length === 0 && unresolved.length === 0

const SummaryLines = ({ summary }: { summary: SampleSummary }) => (
  <Stack space="space.050">
    {summary.made.length > 0 && (
      <Text>
        Your sample: {madeWords(summary.made)}, in {placesWords(summary.places)}. The work items are
        labelled handover-sample.
      </Text>
    )}
    {summary.job === 'make' && !summary.finished && (
      <Text>Making the sample stopped part way. Create sample carries on from there.</Text>
    )}
    {summary.job === 'remove' && !summary.finished && (
      <Text>Removing the sample stopped part way. Remove sample carries on from there.</Text>
    )}
    {summary.job === 'remove' && summary.finished && nothingLeft(summary) && (
      <Text>The sample is removed.</Text>
    )}
    {summary.kept > 0 && <Text>{keptPagesWords(summary.kept)}</Text>}
    {summary.notVisible > 0 && <Text>{notVisibleWords(summary.notVisible)}</Text>}
    {summary.refused.length > 0 && (
      <SectionMessage appearance="warning" title={refusedTitle}>
        {summary.refused.map((count) => (
          <Text key={count.type}>{refusedWords(count, summary.places)}</Text>
        ))}
      </SectionMessage>
    )}
    {summary.unresolved.length > 0 && (
      <SectionMessage appearance="warning" title={unresolvedTitle}>
        {summary.unresolved.map((count) => (
          <Text key={count.type}>{unresolvedWords(count)}</Text>
        ))}
      </SectionMessage>
    )}
    {summary.skipped.length > 0 && (
      <SectionMessage appearance="warning" title="Some of the sample was skipped">
        {summary.skipped.map((reason) => (
          <Text key={reason}>{skippedWords[reason]}</Text>
        ))}
      </SectionMessage>
    )}
  </Stack>
)

export const SampleSection = () => {
  const [summary, setSummary] = useState<Envelope<SampleSummary> | undefined>()
  const [job, setJob] = useState<Job>('make')

  const load = useCallback(() => {
    void callBackend<SampleSummary>('getSample').then(setSummary)
  }, [])

  useEffect(load, [load])

  const making = useSteps('makeSample', load)
  const removing = useSteps('removeSample', load)
  const current = job === 'make' ? making : removing
  const running = isActive(making.view) || isActive(removing.view)

  const start = (next: Job) => {
    setJob(next)
    ;(next === 'make' ? making : removing).start()
  }

  const known = summary?.ok === true ? summary.value : undefined
  const made = known !== undefined && known.job === 'make' && known.finished
  const somethingToRemove =
    known !== undefined &&
    (known.made.length > 0 ||
      known.unresolved.length > 0 ||
      (known.job !== 'none' && !known.finished))

  return (
    <Stack space="space.100">
      <Heading size="medium">3. Try it on yourself</Heading>
      <Text>
        Makes a small labelled sample owned by you: a component, 6 work items, a filter and a
        dashboard in one software project, 2 pages in the space above, and an offboarding request.
        Remove deletes only what the sample made.
      </Text>
      {summary === undefined && <Spinner label="Checking for a sample" />}
      {summary?.ok === false && (
        <SectionMessage appearance="error" title="Handover could not check for a sample">
          <Text>{wordsForError(summary.code)}</Text>
          <Button onClick={load}>Try again</Button>
        </SectionMessage>
      )}
      {known && !running && <SummaryLines summary={known} />}
      <Progress
        view={current.view}
        job={job}
        onRetry={() => {
          start(job)
        }}
      />
      <ButtonGroup label="Sample data">
        <LoadingButton
          appearance="primary"
          isLoading={job === 'make' && running}
          isDisabled={!known || running || made}
          onClick={() => {
            start('make')
          }}
        >
          Create sample
        </LoadingButton>
        <LoadingButton
          isLoading={job === 'remove' && running}
          isDisabled={!known || running || !somethingToRemove}
          onClick={() => {
            start('remove')
          }}
        >
          Remove sample
        </LoadingButton>
      </ButtonGroup>
    </Stack>
  )
}
