import { Stack, Tag, TagGroup, User } from '@forge/react'
import React from 'react'
import type { Suggestion } from '../../features/suggest/reasons'
import { reasonChipWords } from '../ui/messages'

export const SuggestedPerson = ({ suggestion }: { suggestion: Suggestion }) => (
  <Stack space="space.050">
    <User accountId={suggestion.accountId} />
    <TagGroup>
      {suggestion.reasons.map((reason) => (
        <Tag key={`${reason.kind} ${String(reason.place)}`} text={reasonChipWords(reason)} />
      ))}
    </TagGroup>
  </Stack>
)
