import { Heading, Inline, Label, SectionMessage, Spinner, Stack, Text, Toggle } from '@forge/react'
import React, { useEffect, useState } from 'react'
import type { AiWrites } from '../../features/settings/ai-writes'
import type { ErrorCode } from '../../shared/errors'
import { callBackend } from '../ui/call-backend'
import { aiSavedWords, aiTitle, aiToggleLabel, aiWords, wordsForError } from '../ui/messages'

const toggleId = 'handover-ai-writes'

type Saved = { allowed: boolean } | { problem: ErrorCode }

export const AiSection = () => {
  const [allowed, setAllowed] = useState<boolean | undefined>()
  const [problem, setProblem] = useState<ErrorCode | undefined>()
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState<Saved | undefined>()

  useEffect(() => {
    void callBackend<AiWrites>('getAiWrites').then((answer) => {
      if (answer.ok) setAllowed(answer.value.allowed)
      else setProblem(answer.code)
    })
  }, [])

  const change = (next: boolean) => {
    setSaving(true)
    setSaved(undefined)
    void callBackend<AiWrites>('chooseAiWrites', { allowed: String(next) }).then((answer) => {
      setSaving(false)
      if (answer.ok) setAllowed(answer.value.allowed)
      setSaved(answer.ok ? { allowed: answer.value.allowed } : { problem: answer.code })
    })
  }

  return (
    <Stack space="space.100">
      <Heading size="medium">{`5. ${aiTitle}`}</Heading>
      <Text>{aiWords}</Text>
      {allowed === undefined && problem === undefined && <Spinner label="Loading the AI setting" />}
      {problem !== undefined && (
        <SectionMessage appearance="error" title="Handover could not read the AI setting">
          <Text>{wordsForError(problem)}</Text>
        </SectionMessage>
      )}
      {allowed !== undefined && (
        <Inline space="space.100" alignBlock="center">
          <Toggle
            id={toggleId}
            isChecked={allowed}
            isDisabled={saving}
            onChange={() => {
              change(!allowed)
            }}
          />
          <Label labelFor={toggleId}>{aiToggleLabel}</Label>
        </Inline>
      )}
      {saved !== undefined && 'allowed' in saved && <Text>{aiSavedWords(saved.allowed)}</Text>}
      {saved !== undefined && 'problem' in saved && (
        <SectionMessage appearance="error" title="The AI setting was not saved">
          <Text>{wordsForError(saved.problem)}</Text>
        </SectionMessage>
      )}
    </Stack>
  )
}
