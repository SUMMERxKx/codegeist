import {
  Button,
  HelperMessage,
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
  TextArea,
} from '@forge/react'
import React, { useState } from 'react'
import type { Plan } from '../../features/handover/get-plan'
import type { SendBackAnswer } from '../../features/review/send-back'
import type { ErrorCode } from '../../shared/errors'
import { callBackend } from '../ui/call-backend'
import { checkBusyWords, sendBackHelperWords, sendBackWords, wordsForError } from '../ui/messages'

type Props = { plan: Plan; isDisabled: boolean; onSentBack: () => void }

const noteId = 'handover-send-back-note'

export const SendBackDialog = ({ plan, isDisabled, onSentBack }: Props) => {
  const [asking, setAsking] = useState(false)
  const [note, setNote] = useState('')
  const [sending, setSending] = useState(false)
  const [problem, setProblem] = useState<ErrorCode | 'busy' | undefined>()

  const close = () => {
    setAsking(false)
  }

  const send = () => {
    setSending(true)
    setProblem(undefined)
    void callBackend<SendBackAnswer>('sendBack', { handoverId: plan.handover.id, note }).then(
      (answer) => {
        setSending(false)
        if (!answer.ok) setProblem(answer.code)
        else if (!answer.value.sentBack) setProblem('busy')
        else {
          setAsking(false)
          onSentBack()
        }
      },
    )
  }

  return (
    <>
      <Button
        isDisabled={isDisabled}
        onClick={() => {
          setProblem(undefined)
          setAsking(true)
        }}
      >
        Send back
      </Button>
      <ModalTransition>
        {asking && (
          <Modal onClose={close}>
            <ModalHeader>
              <ModalTitle>Send this plan back?</ModalTitle>
            </ModalHeader>
            <ModalBody>
              <Stack space="space.150">
                <Text>{sendBackWords(plan.handover.preparedBy, plan.review.people)}</Text>
                <Stack space="space.050">
                  <Label labelFor={noteId}>Note for the preparer</Label>
                  <TextArea
                    id={noteId}
                    name="note"
                    maxLength={500}
                    value={note}
                    onChange={(event) => {
                      setNote(String(event.target.value))
                    }}
                  />
                  <HelperMessage>{sendBackHelperWords}</HelperMessage>
                </Stack>
                {problem === 'busy' && (
                  <SectionMessage appearance="information" title="Not sent back yet">
                    <Text>{checkBusyWords}</Text>
                  </SectionMessage>
                )}
                {problem !== undefined && problem !== 'busy' && (
                  <SectionMessage appearance="error" title="The plan was not sent back">
                    <Text>{wordsForError(problem)}</Text>
                  </SectionMessage>
                )}
              </Stack>
            </ModalBody>
            <ModalFooter>
              <Button appearance="subtle" onClick={close}>
                Keep reviewing
              </Button>
              <LoadingButton appearance="primary" isLoading={sending} onClick={send}>
                Send back
              </LoadingButton>
            </ModalFooter>
          </Modal>
        )}
      </ModalTransition>
    </>
  )
}
