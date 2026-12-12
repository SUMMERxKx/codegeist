import {
  Button,
  LoadingButton,
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalTitle,
  ModalTransition,
  SectionMessage,
  Text,
} from '@forge/react'
import React, { useState } from 'react'
import type { Plan } from '../../features/handover/get-plan'
import type { CancelAnswer } from '../../features/review/cancel-handover'
import type { ErrorCode } from '../../shared/errors'
import { callBackend } from '../ui/call-backend'
import { cancelBusyWords, cancelConfirmWords, wordsForError } from '../ui/messages'

type Props = { plan: Plan; onCancelled: () => void }

export const CancelHandover = ({ plan, onCancelled }: Props) => {
  const [asking, setAsking] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const [problem, setProblem] = useState<ErrorCode | 'busy' | undefined>()

  const close = () => {
    setAsking(false)
  }

  const cancel = () => {
    setCancelling(true)
    setProblem(undefined)
    void callBackend<CancelAnswer>('cancelHandover', { handoverId: plan.handover.id }).then(
      (answer) => {
        setCancelling(false)
        if (!answer.ok) setProblem(answer.code)
        else if (!answer.value.cancelled) setProblem('busy')
        else {
          setAsking(false)
          onCancelled()
        }
      },
    )
  }

  return (
    <>
      <Button
        appearance="subtle"
        onClick={() => {
          setProblem(undefined)
          setAsking(true)
        }}
      >
        Cancel handover
      </Button>
      <ModalTransition>
        {asking && (
          <Modal onClose={close}>
            <ModalHeader>
              <ModalTitle>Cancel this handover?</ModalTitle>
            </ModalHeader>
            <ModalBody>
              <Text>{cancelConfirmWords(plan.handover.leaverName)}</Text>
              {problem === 'busy' && (
                <SectionMessage appearance="information" title="Not cancelled yet">
                  <Text>{cancelBusyWords}</Text>
                </SectionMessage>
              )}
              {problem !== undefined && problem !== 'busy' && (
                <SectionMessage appearance="error" title="The handover was not cancelled">
                  <Text>{wordsForError(problem)}</Text>
                </SectionMessage>
              )}
            </ModalBody>
            <ModalFooter>
              <Button appearance="subtle" onClick={close}>
                Keep it
              </Button>
              <LoadingButton appearance="danger" isLoading={cancelling} onClick={cancel}>
                Cancel handover
              </LoadingButton>
            </ModalFooter>
          </Modal>
        )}
      </ModalTransition>
    </>
  )
}
