import {
  Button,
  DynamicTable,
  Link,
  Lozenge,
  SectionMessage,
  Spinner,
  Stack,
  Text,
} from '@forge/react'
import React, { useCallback, useEffect, useState } from 'react'
import type { ItemsAnswer } from '../../features/handover/list-items'
import type { Product } from '../../features/item-types/item-kinds'
import type { ErrorCode } from '../../shared/errors'
import { callBackend } from '../ui/call-backend'
import {
  itemKindWords,
  modeLozenges,
  noStrongMatchWords,
  noSuccessorWords,
  notSuggestedYetWords,
  productWords,
  wordsForError,
} from '../ui/messages'
import { SuggestedPerson } from './suggested-person'

type Item = ItemsAnswer['items'][number]

type Props = {
  handoverId: string
  product: Product
  total: number
  loaded: number
  suggesting: boolean
}

const head = {
  cells: [
    { key: 'item', content: 'Item' },
    { key: 'kind', content: 'Kind' },
    { key: 'suggested', content: 'Suggested, and why' },
    { key: 'alternatives', content: 'Alternatives' },
    { key: 'mode', content: 'How it moves' },
  ],
}

const withoutSuggestion = (item: Item, suggesting: boolean) => {
  if (!item.takesSuccessor) return noSuccessorWords
  return suggesting ? notSuggestedYetWords : noStrongMatchWords
}

const rowFor = (suggesting: boolean) => (item: Item) => {
  const mode = modeLozenges[item.mode]
  const [top, ...alternatives] = item.suggestions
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
      { key: 'mode', content: <Lozenge appearance={mode.appearance}>{mode.words}</Lozenge> },
    ],
  }
}

export const ProductItems = ({ handoverId, product, total, loaded, suggesting }: Props) => {
  const [items, setItems] = useState<Item[]>([])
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
          if (!answer.ok) return
          setItems([...kept, ...answer.value.items])
          setNext(answer.value.next)
        },
      )
    },
    [handoverId, product],
  )

  useEffect(() => {
    if (total > 0) fetchPage(null, [])
  }, [fetchPage, total, loaded])

  if (total === 0) return <Text>Nothing found in {productWords[product]}.</Text>

  return (
    <Stack space="space.100">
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
          rows={items.map(rowFor(suggesting))}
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
