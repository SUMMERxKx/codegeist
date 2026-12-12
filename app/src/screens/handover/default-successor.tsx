import { Checkbox, ErrorMessage, Inline, Label, LoadingButton, Stack, Text } from '@forge/react'
import React, { useState } from 'react'
import type { Plan } from '../../features/handover/get-plan'
import type { DefaultAnswer } from '../../features/review/set-default-successor'
import { callBackend } from '../ui/call-backend'
import {
  defaultChosenWords,
  defaultSuccessorWords,
  itemReasonWords,
  onlyUnchosenWords,
  personWords,
  wordsForError,
} from '../ui/messages'
import { PersonPicker } from './person-picker'
import type { PersonOption } from '../ui/use-people-search'

type Props = { plan: Plan; onChosen: () => void }

const pickerId = 'handover-default-successor'

export const DefaultSuccessor = ({ plan, onChosen }: Props) => {
  const current = plan.handover.defaultSuccessor
  const [picked, setPicked] = useState<PersonOption | null>(
    current === null
      ? null
      : { label: personWords(current, plan.review.people[current]), value: current },
  )
  const [onlyUnchosen, setOnlyUnchosen] = useState(true)
  const [saving, setSaving] = useState(false)
  const [said, setSaid] = useState<{ problem: boolean; words: string } | undefined>()

  const use = () => {
    if (picked === null) return
    setSaving(true)
    const payload = {
      handoverId: plan.handover.id,
      accountId: picked.value,
      onlyUnchosen: String(onlyUnchosen),
    }
    void callBackend<DefaultAnswer>('setDefaultSuccessor', payload).then((answer) => {
      setSaving(false)
      if (!answer.ok) setSaid({ problem: true, words: wordsForError(answer.code) })
      else if (!answer.value.saved) {
        setSaid({ problem: true, words: itemReasonWords(answer.value.refusal) })
      } else {
        setSaid({ problem: false, words: defaultChosenWords(answer.value.chosen) })
        onChosen()
      }
    })
  }

  // Someone picked from the search is not among the plan's people until the plan reloads.
  const known = picked && plan.review.people[picked.value]
  const chosen =
    picked && known ? { label: personWords(picked.value, known), value: picked.value } : picked

  return (
    <Stack space="space.100">
      <Label labelFor={pickerId}>Default successor</Label>
      <Text>{defaultSuccessorWords}</Text>
      <Inline space="space.100" alignBlock="center">
        <PersonPicker
          inputId={pickerId}
          chosen={chosen}
          onPick={(value, label) => {
            setPicked({ value, label })
          }}
        />
        <Checkbox
          name="only-unchosen"
          label={onlyUnchosenWords}
          isChecked={onlyUnchosen}
          onChange={(event) => {
            setOnlyUnchosen(event.target.checked === true)
          }}
        />
        <LoadingButton isLoading={saving} isDisabled={picked === null} onClick={use}>
          Use for these rows
        </LoadingButton>
      </Inline>
      {said?.problem === true && <ErrorMessage>{said.words}</ErrorMessage>}
      {said?.problem === false && <Text>{said.words}</Text>}
    </Stack>
  )
}
