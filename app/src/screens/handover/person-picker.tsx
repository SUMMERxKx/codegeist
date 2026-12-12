import { ErrorMessage, Select, Stack } from '@forge/react'
import React from 'react'
import type { Person } from '../../features/handover/find-people'
import { personWords, successorPickerWords, wordsForError } from '../ui/messages'
import { usePeopleSearch, type PersonOption } from '../ui/use-people-search'

type Props = {
  inputId: string
  chosen: PersonOption | null
  onPick: (accountId: string, label: string) => void
  isDisabled?: boolean
}

// Successors must be active, and two people can share a name, so every option names the
// person with their email, or their account id when Jira hides the email.
const activeOptions = (people: Person[]): PersonOption[] =>
  people
    .filter(({ active }) => active)
    .map((person) => ({
      label: personWords(person.accountId, { name: person.displayName, email: person.email }),
      value: person.accountId,
    }))

export const PersonPicker = ({ inputId, chosen, onPick, isDisabled = false }: Props) => {
  const people = usePeopleSearch(activeOptions)
  return (
    <Stack space="space.050">
      <Select
        inputId={inputId}
        placeholder={successorPickerWords}
        isSearchable
        isDisabled={isDisabled}
        isLoading={people.searching}
        options={people.options}
        value={chosen}
        onInputChange={people.search}
        onChange={(option: PersonOption | null) => {
          if (option) onPick(option.value, option.label)
        }}
      />
      {people.failed && <ErrorMessage>{wordsForError(people.failed)}</ErrorMessage>}
    </Stack>
  )
}
