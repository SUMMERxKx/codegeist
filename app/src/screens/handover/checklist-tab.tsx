import { DynamicTable, Stack, Text } from '@forge/react'
import React from 'react'
import { cannotMove } from '../../shared/cannot-move'
import { checklistIntroWords } from '../ui/messages'

const head = {
  cells: [
    { key: 'what', content: 'What' },
    { key: 'why', content: 'Why Handover cannot move it' },
    { key: 'where', content: 'Where to do it' },
  ],
}

export const ChecklistTab = () => (
  <Stack space="space.100">
    <Text>{checklistIntroWords}</Text>
    <DynamicTable
      label="What Handover cannot move"
      head={head}
      rows={cannotMove.map(({ what, why, where }) => ({
        key: what,
        cells: [
          { key: 'what', content: what },
          { key: 'why', content: why },
          { key: 'where', content: where },
        ],
      }))}
    />
  </Stack>
)
