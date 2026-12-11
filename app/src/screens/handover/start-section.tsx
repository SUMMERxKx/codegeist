import {
  HelperMessage,
  Inline,
  Label,
  LoadingButton,
  SectionMessage,
  Select,
  Stack,
  Text,
} from '@forge/react'
import React, { useState } from 'react'
import type { Person } from '../../features/handover/find-people'
import type { StartAnswer } from '../../features/handover/start-handover'
import { callBackend } from '../ui/call-backend'
import { personWords, wordsForError } from '../ui/messages'
import { usePeopleSearch, type PersonOption as Option } from '../ui/use-people-search'
import type { ErrorCode } from '../../shared/errors'

const optionFor = (person: Person): Option => {
  const label = personWords(person.accountId, { name: person.displayName, email: person.email })
  return { label: person.active ? label : `${label} (deactivated)`, value: person.accountId }
}

const optionsFor = (people: Person[]) => people.map(optionFor)

const pickerId = 'handover-leaver'

export const StartSection = ({ onStarted }: { onStarted: (handoverId: string) => void }) => {
  const people = usePeopleSearch(optionsFor)
  const [picked, setPicked] = useState<Option | undefined>()
  const [starting, setStarting] = useState(false)
  const [startFailed, setStartFailed] = useState<ErrorCode | undefined>()

  const start = () => {
    if (!picked) return
    setStarting(true)
    setStartFailed(undefined)
    void callBackend<StartAnswer>('startHandover', { leaverAccountId: picked.value }).then(
      (answer) => {
        setStarting(false)
        if (answer.ok) onStarted(answer.value.handoverId)
        else setStartFailed(answer.code)
      },
    )
  }

  return (
    <Stack space="space.100">
      <Label labelFor={pickerId}>Who is leaving?</Label>
      <Inline space="space.100" alignBlock="start">
        <Stack space="space.050">
          <Select
            inputId={pickerId}
            placeholder="Search by name, email or account id"
            isSearchable
            isLoading={people.searching}
            options={people.options}
            value={picked}
            onInputChange={people.search}
            onChange={(option: Option | null) => {
              setPicked(option ?? undefined)
              setStartFailed(undefined)
            }}
          />
          <HelperMessage>
            Finds deactivated people too. If they already have an open handover, it opens instead.
          </HelperMessage>
        </Stack>
        <LoadingButton
          appearance="primary"
          isLoading={starting}
          isDisabled={!picked}
          onClick={start}
        >
          Start a handover
        </LoadingButton>
      </Inline>
      <Text>
        Deactivate the leaver’s account rather than deleting it until the handover is applied. A
        deleted account cannot be scanned or moved.
      </Text>
      {people.failed && (
        <SectionMessage appearance="error" title="Handover could not search for people">
          <Text>{wordsForError(people.failed)}</Text>
        </SectionMessage>
      )}
      {startFailed && (
        <SectionMessage appearance="error" title="The handover was not started">
          <Text>{wordsForError(startFailed)}</Text>
        </SectionMessage>
      )}
    </Stack>
  )
}
