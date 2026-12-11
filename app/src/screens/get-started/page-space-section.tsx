import {
  Button,
  Heading,
  Inline,
  Label,
  SectionMessage,
  Select,
  Spinner,
  Stack,
  Text,
} from '@forge/react'
import React, { useCallback, useEffect, useState } from 'react'
import type { PageSpaceChoice } from '../../features/settings/list-page-spaces'
import type { PageSpace } from '../../features/settings/page-space'
import type { Envelope } from '../../shared/pipeline'
import { callBackend } from '../ui/call-backend'
import { wordsForError } from '../ui/messages'

type Option = { label: string; value: string }

const optionFor = (space: PageSpace): Option => ({
  label: `${space.name} (${space.key})`,
  value: space.id,
})

const selectId = 'handover-page-space'

export const PageSpaceSection = () => {
  const [choice, setChoice] = useState<Envelope<PageSpaceChoice> | undefined>()
  const [picked, setPicked] = useState<Option | undefined>()
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState<Envelope<PageSpace> | undefined>()

  const load = useCallback(() => {
    setChoice(undefined)
    void callBackend<PageSpaceChoice>('getPageSpaces').then((answer) => {
      setChoice(answer)
      if (answer.ok && answer.value.chosen) setPicked(optionFor(answer.value.chosen))
    })
  }, [])

  useEffect(load, [load])

  const save = () => {
    if (!picked) return
    setSaving(true)
    setSaved(undefined)
    void callBackend<PageSpace>('choosePageSpace', { spaceId: picked.value }).then((answer) => {
      setSaving(false)
      setSaved(answer)
    })
  }

  return (
    <Stack space="space.100">
      <Heading size="medium">2. Where handover pages go</Heading>
      <Text>
        Each handover gets a Confluence page in this space. Choose a space you can write to.
      </Text>
      {choice === undefined && <Spinner label="Loading Confluence spaces" />}
      {choice?.ok === false && (
        <SectionMessage appearance="error" title="Handover could not list Confluence spaces">
          <Text>{wordsForError(choice.code)}</Text>
          <Button onClick={load}>Try again</Button>
        </SectionMessage>
      )}
      {choice?.ok === true && choice.value.spaces.length === 0 && (
        <SectionMessage appearance="warning" title="No Confluence space to choose">
          <Text>
            Handover sees no Confluence space. Create a space in Confluence, then reload this page.
          </Text>
        </SectionMessage>
      )}
      {choice?.ok === true && choice.value.spaces.length > 0 && (
        <Stack space="space.050">
          <Label labelFor={selectId}>Space for handover pages</Label>
          <Inline space="space.100" alignBlock="center">
            <Select
              inputId={selectId}
              placeholder="Choose a space"
              options={choice.value.spaces.map(optionFor)}
              value={picked}
              onChange={(option: Option | null) => {
                setPicked(option ?? undefined)
                setSaved(undefined)
              }}
            />
            <Button appearance="primary" isDisabled={!picked || saving} onClick={save}>
              Save
            </Button>
          </Inline>
        </Stack>
      )}
      {saved?.ok === true && (
        <Text>
          Saved. Handover pages go to {saved.value.name} ({saved.value.key}).
        </Text>
      )}
      {saved?.ok === false && (
        <SectionMessage appearance="error" title="The space was not saved">
          <Text>{wordsForError(saved.code)}</Text>
        </SectionMessage>
      )}
    </Stack>
  )
}
