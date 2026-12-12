import {
  Button,
  Label,
  LoadingButton,
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalTitle,
  ModalTransition,
  SectionMessage,
  Stack,
  Text,
} from '@forge/react'
import React, { useState } from 'react'
import type { Plan } from '../../features/handover/get-plan'
import type { PreparerAnswer } from '../../features/review/change-preparer'
import type { ErrorCode } from '../../shared/errors'
import { callBackend } from '../ui/call-backend'
import { cancelBusyWords, changePreparerWords, wordsForError } from '../ui/messages'
import type { PersonOption } from '../ui/use-people-search'
import { PersonPicker } from './person-picker'

type Props = { plan: Plan; onChanged: () => void }

const pickerId = 'handover-new-preparer'

export const ChangePreparerDialog = ({ plan, onChanged }: Props) => {
  const [asking, setAsking] = useState(false)
  const [picked, setPicked] = useState<PersonOption | null>(null)
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState<ErrorCode | 'busy' | undefined>()

  const close = () => {
    setAsking(false)
  }

  const change = () => {
    if (!picked) return
    setSaving(true)
    setProblem(undefined)
    const payload = { handoverId: plan.handover.id, accountId: picked.value }
    void callBackend<PreparerAnswer>('changePreparer', payload).then((answer) => {
      setSaving(false)
      if (!answer.ok) setProblem(answer.code)
      else if (!answer.value.changed) setProblem('busy')
      else {
        setAsking(false)
        onChanged()
      }
    })
  }

  return (
    <>
      <Button
        onClick={() => {
          setPicked(null)
          setProblem(undefined)
          setAsking(true)
        }}
      >
        Change preparer
      </Button>
      <ModalTransition>
        {asking && (
          <Modal onClose={close}>
            <ModalHeader>
              <ModalTitle>Change who prepares this handover?</ModalTitle>
            </ModalHeader>
            <ModalBody>
              <Stack space="space.150">
                <Text>{changePreparerWords}</Text>
                <Stack space="space.050">
                  <Label labelFor={pickerId}>New preparer</Label>
                  <PersonPicker
                    inputId={pickerId}
                    chosen={picked}
                    onPick={(value, label) => {
                      setPicked({ value, label })
                    }}
                  />
                </Stack>
                {problem === 'busy' && (
                  <SectionMessage appearance="information" title="Not changed yet">
                    <Text>{cancelBusyWords}</Text>
                  </SectionMessage>
                )}
                {problem !== undefined && problem !== 'busy' && (
                  <SectionMessage appearance="error" title="The preparer was not changed">
                    <Text>{wordsForError(problem)}</Text>
                  </SectionMessage>
                )}
              </Stack>
            </ModalBody>
            <ModalFooter>
              <Button appearance="subtle" onClick={close}>
                Keep the preparer
              </Button>
              <LoadingButton
                appearance="primary"
                isLoading={saving}
                isDisabled={!picked}
                onClick={change}
              >
                Change preparer
              </LoadingButton>
            </ModalFooter>
          </Modal>
        )}
      </ModalTransition>
    </>
  )
}
