import { Checkbox, ErrorMessage, Lozenge, Stack, Text, Textfield } from '@forge/react'
import React from 'react'
import type { ItemsAnswer } from '../../features/handover/list-items'
import {
  itemStateWords,
  modeWords,
  noSuccessorChosenWords,
  noSuccessorWords,
  notePlaceholderWords,
  personWords,
  stateLozenges,
} from '../ui/messages'
import { PersonPicker } from './person-picker'
import { useItemEdit, type SavedEdit } from './use-item-edit'

export type Item = ItemsAnswer['items'][number]

export type Editing = 'all' | 'successor' | 'none'

type CellProps = {
  handoverId: string
  item: Item
  people: ItemsAnswer['people']
  editing: Editing
  onSaved: (itemId: string, saved: SavedEdit) => void
}

export const SuccessorCell = ({ handoverId, item, people, editing, onSaved }: CellProps) => {
  const { save, saving, problem } = useItemEdit(handoverId, item.id, onSaved)
  if (!item.takesSuccessor) return <Text>{noSuccessorWords}</Text>
  const chosen =
    item.successor === null
      ? null
      : { label: personWords(item.successor, people[item.successor]), value: item.successor }
  if (editing === 'none') return <Text>{chosen?.label ?? noSuccessorChosenWords}</Text>
  return (
    <Stack space="space.050">
      <PersonPicker
        inputId={`successor-${item.id}`}
        chosen={chosen}
        isDisabled={saving}
        onPick={(accountId) => {
          save('successor', accountId)
        }}
      />
      {problem && <ErrorMessage>{problem}</ErrorMessage>}
    </Stack>
  )
}

export const NoteCell = ({ handoverId, item, editing, onSaved }: CellProps) => {
  const { save, problem } = useItemEdit(handoverId, item.id, onSaved)
  if (editing !== 'all') return <Text>{item.note ?? ''}</Text>
  return (
    <Stack space="space.050">
      <Textfield
        name={`note-${item.id}`}
        placeholder={notePlaceholderWords}
        defaultValue={item.note ?? ''}
        maxLength={1000}
        onBlur={(event) => {
          const value = String(event.target.value ?? '').trim()
          if (value !== (item.note ?? '')) save('note', value)
        }}
      />
      {problem && <ErrorMessage>{problem}</ErrorMessage>}
    </Stack>
  )
}

export const StatusCell = ({ handoverId, item, editing, onSaved }: CellProps) => {
  const { save, saving, problem } = useItemEdit(handoverId, item.id, onSaved)
  const lozenge = stateLozenges[item.state]
  const said = itemStateWords(item.state, item.reason)
  return (
    <Stack space="space.050">
      <Lozenge appearance={lozenge.appearance}>{lozenge.words}</Lozenge>
      <Text>{said ?? modeWords[item.mode]}</Text>
      {editing === 'all' && (
        <Checkbox
          name={`include-${item.id}`}
          label="Include"
          isChecked={item.included}
          isDisabled={saving}
          onChange={(event) => {
            save('included', String(event.target.checked === true))
          }}
        />
      )}
      {problem && <ErrorMessage>{problem}</ErrorMessage>}
    </Stack>
  )
}
