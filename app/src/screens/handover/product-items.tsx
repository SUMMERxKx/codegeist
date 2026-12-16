import { Box, Button, DynamicTable, Link, SectionMessage, Spinner, Stack, Text } from '@forge/react'
import React, { useCallback, useEffect, useState } from 'react'
import type { ItemsAnswer } from '../../features/handover/list-items'
import type { Product } from '../../features/item-types/item-kinds'
import type { ErrorCode } from '../../shared/errors'
import { callBackend } from '../ui/call-backend'
import {
  itemKindWords,
  noStrongMatchWords,
  noSuccessorWords,
  notSuggestedYetWords,
  productWords,
  rowsNotShownWords,
  wordsForError,
} from '../ui/messages'
import { NoteCell, StatusCell, SuccessorCell, type Editing, type Item } from './item-cells'
import { SuggestedPerson } from './suggested-person'
import type { SavedEdit } from './use-item-edit'

type Props = {
  handoverId: string
  product: Product
  total: number
  loaded: number
  suggesting: boolean
  editing: (item: Item) => Editing
  onEdited: () => void
}

const head = {
  cells: [
    { key: 'item', content: 'Item' },
    { key: 'kind', content: 'Kind' },
    { key: 'suggested', content: 'Suggested, and why' },
    { key: 'alternatives', content: 'Alternatives' },
    { key: 'successor', content: 'Successor' },
    { key: 'note', content: 'Note' },
    { key: 'status', content: 'Status' },
  ],
}

const withoutSuggestion = (item: Item, suggesting: boolean) => {
  if (!item.takesSuccessor) return noSuccessorWords
  return suggesting ? notSuggestedYetWords : noStrongMatchWords
}

const edited = (item: Item, saved: SavedEdit): Item => {
  const changed = { ...item, state: saved.state }
  switch (saved.field) {
    case 'successor':
      return { ...changed, successor: saved.value === '' ? null : saved.value }
    case 'included':
      return { ...changed, included: saved.value === 'true' }
    case 'note':
      return { ...changed, note: saved.value === '' ? null : saved.value }
  }
}

export const ProductItems = ({
  handoverId,
  product,
  total,
  loaded,
  suggesting,
  editing,
  onEdited,
}: Props) => {
  const [items, setItems] = useState<Item[]>([])
  const [hidden, setHidden] = useState(0)
  const [people, setPeople] = useState<ItemsAnswer['people']>({})
  const [next, setNext] = useState<ItemsAnswer['next']>(null)
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState<ErrorCode | undefined>()

  const fetchPage = useCallback(
    (after: ItemsAnswer['next'], kept: Item[]) => {
      setLoading(true)
      const place: Record<string, string> = after
        ? { afterType: after.itemType, afterId: after.id }
        : {}
      void callBackend<ItemsAnswer>('listItems', { handoverId, product, ...place }).then(
        (answer) => {
          setLoading(false)
          setFailed(answer.ok ? undefined : answer.code)
          if (!answer.ok) {
            if (after === null) {
              setItems([])
              setHidden(0)
              setNext(null)
            }
            return
          }
          setHidden((count) => (after === null ? 0 : count) + answer.value.hidden)
          setItems([...kept, ...answer.value.items])
          setPeople((known) => ({ ...(after ? known : {}), ...answer.value.people }))
          setNext(answer.value.next)
        },
      )
    },
    [handoverId, product],
  )

  useEffect(() => {
    if (total > 0) fetchPage(null, [])
  }, [fetchPage, total, loaded])

  const onSaved = useCallback(
    (itemId: string, saved: SavedEdit) => {
      setItems((known) => known.map((item) => (item.id === itemId ? edited(item, saved) : item)))
      setPeople((known) => ({ ...known, ...saved.people }))
      onEdited()
    },
    [onEdited],
  )

  if (total === 0) return <Text>Nothing found in {productWords[product]}.</Text>

  const rowFor = (item: Item) => {
    const [top, ...alternatives] = item.suggestions
    const cell = { handoverId, item, people, editing: editing(item), onSaved }
    return {
      key: item.id,
      cells: [
        {
          key: 'item',
          content: item.url === null ? item.title : <Link href={item.url}>{item.title}</Link>,
        },
        { key: 'kind', content: itemKindWords(item) },
        {
          key: 'suggested',
          content: top ? (
            <SuggestedPerson suggestion={top} />
          ) : (
            <Text>{withoutSuggestion(item, suggesting)}</Text>
          ),
        },
        {
          key: 'alternatives',
          content: (
            <Stack space="space.100">
              {alternatives.map((alternative) => (
                <SuggestedPerson key={alternative.accountId} suggestion={alternative} />
              ))}
            </Stack>
          ),
        },
        // DynamicTable calls a component given as cell content as a plain function, so its
        // hooks would become the table's; a Box keeps each editable cell its own component.
        {
          key: 'successor',
          content: (
            <Box>
              <SuccessorCell {...cell} />
            </Box>
          ),
        },
        {
          key: 'note',
          content: (
            <Box>
              <NoteCell {...cell} />
            </Box>
          ),
        },
        {
          key: 'status',
          content: (
            <Box>
              <StatusCell {...cell} />
            </Box>
          ),
        },
      ],
    }
  }

  return (
    <Stack space="space.100">
      {hidden > 0 && <Text>{rowsNotShownWords(hidden)}</Text>}
      {failed && (
        <SectionMessage appearance="error" title="Handover could not list these items">
          <Text>{wordsForError(failed)}</Text>
          <Button
            onClick={() => {
              fetchPage(next, items)
            }}
          >
            Try again
          </Button>
        </SectionMessage>
      )}
      {loading && items.length === 0 ? (
        <Spinner label={`Loading ${productWords[product]} items`} />
      ) : (
        <DynamicTable
          label={`Items found in ${productWords[product]}`}
          head={head}
          rows={items.map(rowFor)}
          rowsPerPage={50}
        />
      )}
      {next && (
        <Button
          isDisabled={loading}
          onClick={() => {
            fetchPage(next, items)
          }}
        >
          Load more items
        </Button>
      )}
    </Stack>
  )
}
