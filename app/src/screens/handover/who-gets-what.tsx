import { Button, Inline, SectionMessage, Stack, Text } from '@forge/react'
import React, { useEffect, useState } from 'react'
import type { Plan, Review } from '../../features/handover/get-plan'
import type { SuccessorsAnswer } from '../../features/handover/list-successors'
import type { ErrorCode } from '../../shared/errors'
import { callBackend } from '../ui/call-backend'
import {
  shownOfAllWords,
  showMorePeopleWords,
  whoGetsWhatWords,
  wordsForError,
} from '../ui/messages'

type Shown = Pick<Review, 'successors' | 'people'>

export const WhoGetsWhat = ({ plan }: { plan: Plan }) => {
  const { handover, review } = plan
  const [shown, setShown] = useState<Shown>(review)
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState<ErrorCode | undefined>()

  useEffect(() => {
    setShown(review)
    setFailed(undefined)
  }, [review])

  const last = shown.successors.at(-1)
  const more = review.successorTotal - shown.successors.length

  const showMore = ({ accountId, count }: { accountId: string; count: number }) => {
    setLoading(true)
    void callBackend<SuccessorsAnswer>('listSuccessors', {
      handoverId: handover.id,
      afterCount: String(count),
      afterAccountId: accountId,
    }).then((answer) => {
      setLoading(false)
      setFailed(answer.ok ? undefined : answer.code)
      if (!answer.ok) return
      const { successors, people } = answer.value
      const longer = {
        successors: [...shown.successors, ...successors],
        people: { ...shown.people, ...people },
      }
      setShown((known) => (known === shown ? longer : known))
    })
  }

  return (
    <Stack space="space.100">
      <Text>Who gets what: {whoGetsWhatWords(shown.successors, shown.people)}</Text>
      {last && more > 0 && (
        <Inline space="space.100" alignBlock="center">
          <Text>{shownOfAllWords(shown.successors.length, review.successorTotal)}</Text>
          <Button
            isDisabled={loading}
            onClick={() => {
              showMore(last)
            }}
          >
            {showMorePeopleWords}
          </Button>
        </Inline>
      )}
      {failed && (
        <SectionMessage appearance="error" title="Handover could not list more people">
          <Text>{wordsForError(failed)}</Text>
        </SectionMessage>
      )}
    </Stack>
  )
}
