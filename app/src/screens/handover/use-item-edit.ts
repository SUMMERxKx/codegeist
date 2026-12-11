import { useCallback, useState } from 'react'
import type { EditAnswer } from '../../features/review/edit-item'
import { callBackend } from '../ui/call-backend'
import { itemReasonWords, wordsForError } from '../ui/messages'

export type ItemField = 'successor' | 'included' | 'note'

export type SavedEdit = Extract<EditAnswer, { saved: true }> & { field: ItemField; value: string }

export const useItemEdit = (
  handoverId: string,
  itemId: string,
  onSaved: (itemId: string, saved: SavedEdit) => void,
) => {
  const [problem, setProblem] = useState<string | undefined>()
  const [saving, setSaving] = useState(false)

  const save = useCallback(
    (field: ItemField, value: string) => {
      setSaving(true)
      void callBackend<EditAnswer>('editItem', { handoverId, itemId, field, value }).then(
        (answer) => {
          setSaving(false)
          if (!answer.ok) {
            setProblem(wordsForError(answer.code))
            return
          }
          if (!answer.value.saved) {
            setProblem(itemReasonWords(answer.value.refusal))
            return
          }
          setProblem(undefined)
          onSaved(itemId, { ...answer.value, field, value })
        },
      )
    },
    [handoverId, itemId, onSaved],
  )

  return { save, saving, problem }
}
