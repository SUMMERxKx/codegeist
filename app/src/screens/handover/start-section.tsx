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
import React, { useEffect, useState } from 'react'
import type { Person } from '../../features/handover/find-people'
import type { StartAnswer } from '../../features/handover/start-handover'
import { callBackend } from '../ui/call-backend'
import { wordsForError } from '../ui/messages'
import type { ErrorCode } from '../../shared/errors'

type Option = { label: string; value: string }

export const searchDelayMs = 400
const shortestQuery = 2

const optionFor = (person: Person): Option => ({
  label: person.active ? person.displayName : `${person.displayName} (deactivated)`,
  value: person.accountId,
})

const pickerId = 'handover-leaver'

export const StartSection = ({ onStarted }: { onStarted: (handoverId: string) => void }) => {
  const [query, setQuery] = useState('')
  const [options, setOptions] = useState<Option[]>([])
  const [searching, setSearching] = useState(false)
  const [searchFailed, setSearchFailed] = useState<ErrorCode | undefined>()
  const [picked, setPicked] = useState<Option | undefined>()
  const [starting, setStarting] = useState(false)
  const [startFailed, setStartFailed] = useState<ErrorCode | undefined>()

  useEffect(() => {
    if (query.trim().length < shortestQuery) {
      setOptions([])
      return
    }
    let current = true
    const timer = setTimeout(() => {
      setSearching(true)
      void callBackend<Person[]>('findPeople', { query }).then((answer) => {
        if (!current) return
        setSearching(false)
        setSearchFailed(answer.ok ? undefined : answer.code)
        setOptions(answer.ok ? answer.value.map(optionFor) : [])
      })
    }, searchDelayMs)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [query])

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
            placeholder="Search by name or account id"
            isSearchable
            isLoading={searching}
            options={options}
            value={picked}
            onInputChange={(value: string) => {
              setQuery(value)
            }}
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
      {searchFailed && (
        <SectionMessage appearance="error" title="Handover could not search for people">
          <Text>{wordsForError(searchFailed)}</Text>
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
