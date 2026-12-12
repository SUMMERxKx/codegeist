import { Heading, Link, Stack, Text } from '@forge/react'
import React from 'react'
import {
  globalPermissionsPath,
  globalPermissionsWords,
  preparersTitle,
  preparersWords,
} from '../ui/messages'

export const PreparersSection = () => (
  <Stack space="space.100">
    <Heading size="medium">{`4. ${preparersTitle}`}</Heading>
    <Text>{preparersWords}</Text>
    <Text>
      <Link href={globalPermissionsPath} openNewTab>
        {globalPermissionsWords}
      </Link>
    </Text>
  </Stack>
)
