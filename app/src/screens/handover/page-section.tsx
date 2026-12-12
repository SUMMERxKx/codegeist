import { Inline, Link, LoadingButton, SectionMessage, Stack, Text } from '@forge/react'
import React from 'react'
import type { PageLink } from '../../features/handover/get-plan'
import {
  choosePageSpaceTitle,
  choosePageSpaceWords,
  openPageWords,
  pageByAdminWords,
  pageBusyWords,
  pageFailureWords,
  pageProgressWords,
  pageStoppedTitle,
  pageWords,
  writePageWords,
} from '../ui/messages'
import type { StepsView } from '../ui/use-steps'
import { StepBanner } from './step-banner'

type Props = { page: PageLink; mayWrite: boolean; view: StepsView; onWrite: () => void }

export const canWritePage = (page: PageLink): boolean => page.written || page.spaceChosen

const PageLinkOnly = ({ page }: { page: PageLink }) => (
  <Stack space="space.100">
    <Text>{pageWords}</Text>
    {page.url === null ? (
      <Text>{pageByAdminWords}</Text>
    ) : (
      <Text>
        <Link href={page.url} openNewTab>
          {openPageWords}
        </Link>
      </Text>
    )}
  </Stack>
)

export const PageSection = ({ page, mayWrite, view, onWrite }: Props) => {
  if (!mayWrite) return <PageLinkOnly page={page} />
  if (!canWritePage(page)) {
    return (
      <SectionMessage appearance="information" title={choosePageSpaceTitle}>
        <Text>{choosePageSpaceWords}</Text>
      </SectionMessage>
    )
  }
  return (
    <Stack space="space.100">
      <Text>{pageWords}</Text>
      <Inline space="space.200" alignBlock="center">
        <LoadingButton isLoading={view.state === 'running'} onClick={onWrite}>
          {page.written ? writePageWords.again : writePageWords.first}
        </LoadingButton>
        {page.url !== null && (
          <Text>
            <Link href={page.url} openNewTab>
              {openPageWords}
            </Link>
          </Text>
        )}
      </Inline>
      <StepBanner
        view={view}
        progress={pageProgressWords}
        busy={pageBusyWords}
        stopped={pageStoppedTitle}
        onRetry={onWrite}
        failureWords={pageFailureWords}
      />
    </Stack>
  )
}
