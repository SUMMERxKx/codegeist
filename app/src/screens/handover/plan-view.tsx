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
import type { HandoverStatus } from '../../features/handover/list-handovers'
import type { ScanAgainAnswer } from '../../features/scan/scan-again'
import type { ErrorCode } from '../../shared/errors'
import type { Envelope } from '../../shared/pipeline'
import { callBackend } from '../ui/call-backend'
import {
  cancelledWords,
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
import { ApplySection } from './apply-section'
import { ApproveSection } from './approve-section'
import { CancelHandover } from './cancel-handover'
import { ChecklistTab } from './checklist-tab'
import { DoneSection } from './done-section'
import { canWritePage, PageSection } from './page-section'
import type { Editing, Item } from './item-cells'
import { ProductItems } from './product-items'
import { ReviewSection } from './review-section'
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

const editingIn =
  (status: HandoverStatus, settled: boolean) =>
  (item: Item): Editing => {
    if (status === 'preparing' && settled) return 'all'
    const needsSuccessor = item.state === 'choose' || item.state === 'refused'
    return status === 'waiting' && needsSuccessor ? 'successor' : 'none'
  }

type BodyProps = { plan: Plan; loaded: number; settled: boolean; onEdited: () => void }

const PlanBody = ({ plan, loaded, settled, onEdited }: BodyProps) => (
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
        <Tab>Checklist</Tab>
      </TabList>
      {plan.products.map(({ product, total }) => (
        <TabPanel key={product}>
          <ProductItems
            handoverId={plan.handover.id}
            product={product}
            total={total}
            loaded={loaded}
            suggesting={!plan.suggest.finished}
            editing={editingIn(plan.handover.status, settled)}
            onEdited={onEdited}
          />
        </TabPanel>
      ))}
      <TabPanel>
        <ChecklistTab />
      </TabPanel>
    </Tabs>
  </Stack>
)

export const PlanView = () => {
  const { handoverId = '' } = useParams()
  const navigate = useNavigate()
  const payload = useMemo(() => ({ handoverId }), [handoverId])
  const [answer, setAnswer] = useState<Envelope<Plan> | undefined>()
  const [itemsLoaded, setItemsLoaded] = useState(0)
  const [autoApply, setAutoApply] = useState(false)
  const [applyAfterPage, setApplyAfterPage] = useState(false)

  const loadPlan = useCallback(() => {
    void callBackend<Plan>('getPlan', payload).then(setAnswer)
  }, [payload])

  const load = useCallback(() => {
    loadPlan()
    setItemsLoaded((times) => times + 1)
  }, [loadPlan])

  useEffect(load, [load])

  const scanning = useSteps('scanHandover', load, payload)
  const suggesting = useSteps('suggestHandover', load, payload)
  const writing = useSteps('writeHandoverPage', load, payload)
  const writePage = writing.start
  const pageSettled = writing.view.state === 'done' || writing.view.state === 'failed'
  const [again, setAgain] = useState<ErrorCode | 'busy' | undefined>()
  const plan = answer?.ok === true ? answer.value : undefined
  const status = plan?.handover.status
  const unscanned = plan !== undefined && !plan.scan.finished
  const unsuggested =
    status === 'preparing' && plan?.scan.finished === true && !plan.suggest.finished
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

  const lozenge = status && statusLozenges[status]
  const settled = plan?.scan.finished === true && plan.suggest.finished
  const preparing = status === 'scanning' || status === 'preparing'
  const open = preparing || status === 'waiting'
  const pageWritable = plan !== undefined && canWritePage(plan.page)

  useEffect(() => {
    if (applyAfterPage && pageSettled) {
      setApplyAfterPage(false)
      setAutoApply(true)
    }
  }, [applyAfterPage, pageSettled])

  const startApplying = useCallback(() => {
    if (pageWritable) {
      setApplyAfterPage(true)
      writePage()
    } else {
      setAutoApply(true)
    }
    load()
  }, [load, pageWritable, writePage])

  const applySettled = useCallback(() => {
    load()
    if (pageWritable) writePage()
  }, [load, pageWritable, writePage])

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
      {plan && lozenge && (
        <Stack space="space.200">
          <Inline spread="space-between" alignBlock="center">
            <Inline space="space.100" alignBlock="center">
              <Heading size="large">{handoverLabel(plan.handover)}</Heading>
              <Lozenge appearance={lozenge.appearance}>{lozenge.words}</Lozenge>
            </Inline>
            <Inline space="space.100">
              {settled && status === 'preparing' && <Button onClick={scanAgain}>Scan again</Button>}
              {open && <CancelHandover plan={plan} onCancelled={load} />}
            </Inline>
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
          {preparing && <ScanBanner scan={plan.scan} view={scanning.view} onRetry={startScan} />}
          {preparing && plan.scan.finished && (
            <SuggestBanner view={suggesting.view} onRetry={startSuggest} />
          )}
          {status === 'preparing' && settled && (
            <ReviewSection plan={plan} onChosen={load} onSubmitted={load} />
          )}
          {status === 'waiting' && (
            <ApproveSection
              plan={plan}
              onChecked={load}
              onApproved={startApplying}
              onSentBack={load}
            />
          )}
          {status === 'applying' && (
            <ApplySection
              plan={plan}
              autoStart={autoApply}
              holding={applyAfterPage}
              onSettled={applySettled}
            />
          )}
          {status === 'done' && <DoneSection plan={plan} onRetried={startApplying} />}
          {status === 'cancelled' && (
            <SectionMessage appearance="information" title="Cancelled">
              <Text>{cancelledWords(plan.handover.leaverName)}</Text>
            </SectionMessage>
          )}
          {status !== 'scanning' && status !== 'cancelled' && (
            <PageSection page={plan.page} view={writing.view} onWrite={writePage} />
          )}
          <PlanBody plan={plan} loaded={itemsLoaded} settled={settled} onEdited={loadPlan} />
        </Stack>
      )}
    </Stack>
  )
}
