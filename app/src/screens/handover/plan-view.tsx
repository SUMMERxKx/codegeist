import {
  Button,
  Heading,
  Inline,
  Lozenge,
  SectionMessage,
  Spinner,
  Stack,
  Tab,
  TabList,
  TabPanel,
  Tabs,
  Text,
} from '@forge/react'
import { useNavigate, useParams } from '@forge/react/router'
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Plan, SuggestProgress } from '../../features/handover/get-plan'
import type { ScanAgainAnswer } from '../../features/scan/scan-again'
import type { ErrorCode } from '../../shared/errors'
import type { Envelope } from '../../shared/pipeline'
import { callBackend } from '../ui/call-backend'
import {
  handoverLabel,
  planSummaryWords,
  productWords,
  scanAgainBusyWords,
  statusLozenges,
  suggestionRuleWords,
  teamSignalWords,
  wordsForError,
} from '../ui/messages'
import { useSteps } from '../ui/use-steps'
import { ProductItems } from './product-items'
import { ScanBanner } from './scan-banner'
import { SuggestBanner } from './suggest-banner'

const countOf = (plan: Plan, mode: 'auto' | 'manual') =>
  plan.products
    .flatMap(({ kinds }) => kinds)
    .filter((kind) => kind.mode === mode)
    .reduce((sum, { count }) => sum + count, 0)

const SuggestionNotes = ({ suggest }: { suggest: SuggestProgress }) => (
  <Stack space="space.050">
    <Text>{suggestionRuleWords}</Text>
    {(suggest.team === 'none' || suggest.team === 'unavailable') && (
      <Text>{teamSignalWords[suggest.team]}</Text>
    )}
  </Stack>
)

const PlanBody = ({ plan, loaded }: { plan: Plan; loaded: number }) => (
  <Stack space="space.200">
    {plan.scan.finished && (
      <Text>{planSummaryWords(countOf(plan, 'auto'), countOf(plan, 'manual'))}</Text>
    )}
    {plan.suggest.finished && <SuggestionNotes suggest={plan.suggest} />}
    <Tabs id="handover-products">
      <TabList>
        {plan.products.map(({ product, total }) => (
          <Tab key={product}>{`${productWords[product]} ${total}`}</Tab>
        ))}
      </TabList>
      {plan.products.map(({ product, total }) => (
        <TabPanel key={product}>
          <ProductItems
            handoverId={plan.handover.id}
            product={product}
            total={total}
            loaded={loaded}
            suggesting={!plan.suggest.finished}
          />
        </TabPanel>
      ))}
    </Tabs>
  </Stack>
)

export const PlanView = () => {
  const { handoverId = '' } = useParams()
  const navigate = useNavigate()
  const payload = useMemo(() => ({ handoverId }), [handoverId])
  const [loaded, setLoaded] = useState<{ answer: Envelope<Plan>; times: number } | undefined>()

  const load = useCallback(() => {
    void callBackend<Plan>('getPlan', payload).then((answer) => {
      setLoaded((last) => ({ answer, times: (last?.times ?? 0) + 1 }))
    })
  }, [payload])

  useEffect(load, [load])

  const scanning = useSteps('scanHandover', load, payload)
  const suggesting = useSteps('suggestHandover', load, payload)
  const [again, setAgain] = useState<ErrorCode | 'busy' | undefined>()
  const answer = loaded?.answer
  const plan = answer?.ok === true ? answer.value : undefined
  const unscanned = plan !== undefined && !plan.scan.finished
  const unsuggested = plan?.scan.finished === true && !plan.suggest.finished
  const scanStarted = useRef(false)
  const suggestStarted = useRef(false)
  const startScan = scanning.start
  const startSuggest = suggesting.start

  useEffect(() => {
    if (unscanned && !scanStarted.current) {
      scanStarted.current = true
      startScan()
    }
  }, [unscanned, startScan])

  useEffect(() => {
    if (unsuggested && !suggestStarted.current) {
      suggestStarted.current = true
      startSuggest()
    }
  }, [unsuggested, startSuggest])

  const scanAgain = useCallback(() => {
    void callBackend<ScanAgainAnswer>('scanAgain', payload).then((again) => {
      if (!again.ok) {
        setAgain(again.code)
        return
      }
      setAgain(again.value.restarted ? undefined : 'busy')
      scanStarted.current = false
      suggestStarted.current = false
      load()
    })
  }, [payload, load])

  const status = plan && statusLozenges[plan.handover.status]
  const settled = plan?.scan.finished === true && plan.suggest.finished

  return (
    <Stack space="space.200">
      <Inline>
        <Button
          appearance="subtle"
          onClick={() => {
            navigate('/')
          }}
        >
          All handovers
        </Button>
      </Inline>
      {answer === undefined && <Spinner label="Loading the handover" />}
      {answer?.ok === false && (
        <SectionMessage appearance="error" title="Handover could not open this handover">
          <Text>{wordsForError(answer.code)}</Text>
          <Button onClick={load}>Try again</Button>
        </SectionMessage>
      )}
      {plan && status && (
        <Stack space="space.200">
          <Inline spread="space-between" alignBlock="center">
            <Inline space="space.100" alignBlock="center">
              <Heading size="large">{handoverLabel(plan.handover)}</Heading>
              <Lozenge appearance={status.appearance}>{status.words}</Lozenge>
            </Inline>
            {settled && <Button onClick={scanAgain}>Scan again</Button>}
          </Inline>
          {again === 'busy' && (
            <SectionMessage appearance="information" title="Already working on this handover">
              <Text>{scanAgainBusyWords}</Text>
            </SectionMessage>
          )}
          {again !== undefined && again !== 'busy' && (
            <SectionMessage appearance="error" title="Handover could not scan again">
              <Text>{wordsForError(again)}</Text>
            </SectionMessage>
          )}
          <ScanBanner scan={plan.scan} view={scanning.view} onRetry={startScan} />
          {plan.scan.finished && <SuggestBanner view={suggesting.view} onRetry={startSuggest} />}
          <PlanBody plan={plan} loaded={loaded?.times ?? 0} />
        </Stack>
      )}
    </Stack>
  )
}
