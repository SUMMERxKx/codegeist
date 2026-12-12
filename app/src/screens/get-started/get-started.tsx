import {
  Button,
  Heading,
  Inline,
  Lozenge,
  SectionMessage,
  Spinner,
  Stack,
  Text,
} from '@forge/react'
import React, { useCallback, useEffect, useState } from 'react'
import type { Readiness } from '../../features/setup/check-readiness'
import type { Envelope } from '../../shared/pipeline'
import { callBackend } from '../ui/call-backend'
import { checkLabels, notAdminWords, wordsForError, wordsForLine } from '../ui/messages'
import { AiSection } from './ai-section'
import { PageSpaceSection } from './page-space-section'
import { PreparersSection } from './preparers-section'
import { SampleSection } from './sample-section'

type LineView = { label: string; ready: boolean; words: string }

const checks = ['confluence', 'teamworkGraph', 'otherUsers', 'serviceProjects', 'database'] as const

const linesFor = (readiness: Readiness): LineView[] => [
  { label: checkLabels.jiraAdmin, ready: true, words: 'Checked with Jira just now.' },
  ...checks.map((check) => ({
    label: checkLabels[check],
    ready: readiness[check].state === 'ready',
    words: wordsForLine(check, readiness[check]),
  })),
]

const ReadinessRow = ({ line }: { line: LineView }) => (
  <Inline space="space.100" alignBlock="center">
    <Lozenge appearance={line.ready ? 'success' : 'moved'}>
      {line.ready ? 'Ready' : 'Check'}
    </Lozenge>
    <Text>
      {line.label}. {line.words}
    </Text>
  </Inline>
)

export const GetStarted = () => {
  const [answer, setAnswer] = useState<Envelope<Readiness> | undefined>()

  const load = useCallback(() => {
    setAnswer(undefined)
    void callBackend<Readiness>('getReadiness').then(setAnswer)
  }, [])

  useEffect(load, [load])

  return (
    <Stack space="space.200">
      <Heading size="large">Get started with Handover</Heading>
      <Text>Check the site, choose where handover pages go, then try it on yourself.</Text>
      <Heading size="medium">1. Is this site ready?</Heading>
      {answer === undefined && <Spinner label="Checking your site" />}
      {answer?.ok === true && (
        <Stack space="space.100">
          {linesFor(answer.value).map((line) => (
            <ReadinessRow key={line.label} line={line} />
          ))}
        </Stack>
      )}
      {answer?.ok === false && answer.code === 'NOT_ALLOWED' && (
        <ReadinessRow line={{ label: checkLabels.jiraAdmin, ready: false, words: notAdminWords }} />
      )}
      {answer?.ok === false && answer.code !== 'NOT_ALLOWED' && (
        <SectionMessage appearance="error" title="Handover could not check your site">
          <Text>{wordsForError(answer.code)}</Text>
          <Button onClick={load}>Try again</Button>
        </SectionMessage>
      )}
      {answer?.ok === true && <PageSpaceSection />}
      {answer?.ok === true && <SampleSection />}
      {answer?.ok === true && <PreparersSection />}
      {answer?.ok === true && <AiSection />}
    </Stack>
  )
}
