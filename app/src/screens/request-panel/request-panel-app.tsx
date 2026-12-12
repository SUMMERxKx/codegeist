import { SectionMessage, Spinner, Text, useProductContext } from '@forge/react'
import React from 'react'
import { panelNotRequestTitle, panelNotRequestWords } from '../ui/messages'
import { RequestPanel } from './request-panel'

type IssueExtension = { issue?: { key?: unknown } }

export const RequestPanelApp = () => {
  const context = useProductContext()
  if (context === undefined) return <Spinner label="Loading the handover for this request" />
  const requestKey = (context.extension as IssueExtension).issue?.key
  if (typeof requestKey !== 'string') {
    return (
      <SectionMessage appearance="warning" title={panelNotRequestTitle}>
        <Text>{panelNotRequestWords}</Text>
      </SectionMessage>
    )
  }
  return <RequestPanel requestKey={requestKey} />
}
