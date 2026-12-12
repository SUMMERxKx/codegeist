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
import type { Role } from '../../shared/role'
import { callBackend } from '../ui/call-backend'
import {
  applyingByAdminWords,
  cancelledWords,
  handoverLabel,
  hiddenItemsWords,
  planNotVisibleWords,
  planSummaryWords,
  preparedByWords,
  productWords,
  scanAgainBusyWords,
  sentBackTitle,
  sentBackWords,
  statusLozenges,
  suggestionRuleWords,
  teamSignalWords,
  waitingTitle,
  waitingWords,
  wordsForError,
} from '../ui/messages'
import { useSteps } from '../ui/use-steps'
import { ApplySection } from './apply-section'
import { ApproveSection } from './approve-section'
import { CancelHandover } from './cancel-handover'
import { ChangePreparerDialog } from './change-preparer-dialog'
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

const beingPrepared = (status: HandoverStatus) => status === 'preparing' || status === 'sent_back'

const editingIn =
  (status: HandoverStatus, role: Role, settled: boolean) =>
  (item: Item): Editing => {
    if (beingPrepared(status) && settled) return 'all'
    const needsSuccessor = item.state === 'choose' || item.state === 'refused'
    return status === 'waiting' && role === 'admin' && needsSuccessor ? 'successor' : 'none'
  }

const SentBack = ({ plan }: { plan: Plan }) =>
  plan.sentBack && (
    <SectionMessage appearance="warning" title={sentBackTitle}>
      <Text>{sentBackWords(plan.sentBack.by, plan.review.people)}</Text>
      {plan.sentBack.note !== null && <Text>{`“${plan.sentBack.note}”`}</Text>}
    </SectionMessage>
  )

const Failure = ({ code, onRetry }: { code: ErrorCode; onRetry: () => void }) =>
  code === 'NOT_VISIBLE' ? (
    <SectionMessage appearance="warning" title="Handover could not open this handover">
      <Text>{planNotVisibleWords}</Text>
    </SectionMessage>
  ) : (
    <SectionMessage appearance="error" title="Handover could not open this handover">
      <Text>{wordsForError(code)}</Text>
      <Button onClick={onRetry}>Try again</Button>
    </SectionMessage>
  )

type BodyProps = { plan: Plan; loaded: number; settled: boolean; onEdited: () => void }

const PlanBody = ({ plan, loaded, settled, onEdited }: BodyProps) => (
  <Stack space="space.200">
    {plan.scan.finished && (
      <Text>{planSummaryWords(countOf(plan, 'auto'), countOf(plan, 'manual'))}</Text>
    )}
    {plan.suggest.finished && <SuggestionNotes suggest={plan.suggest} />}
    {plan.hidden > 0 && (
      <SectionMessage appearance="information">
        <Text>{hiddenItemsWords(plan.hidden)}</Text>
      </SectionMessage>
    )}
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
            editing={editingIn(plan.handover.status, plan.role, settled)}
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
  const editable = status !== undefined && beingPrepared(status)
  const preparing = status === 'scanning' || editable
  const admin = plan?.role === 'admin'
  const cancellable = admin && (preparing || status === 'waiting')
  const pageWritable = plan?.role === 'admin' && canWritePage(plan.page)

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
      {answer?.ok === false && <Failure code={answer.code} onRetry={load} />}
      {plan && lozenge && (
        <Stack space="space.200">
          <Inline spread="space-between" alignBlock="center">
            <Inline space="space.100" alignBlock="center">
              <Heading size="large">{handoverLabel(plan.handover)}</Heading>
              <Lozenge appearance={lozenge.appearance}>{lozenge.words}</Lozenge>
            </Inline>
            <Inline space="space.100">
              {settled && editable && <Button onClick={scanAgain}>Scan again</Button>}
              {cancellable && <ChangePreparerDialog plan={plan} onChanged={load} />}
              {cancellable && <CancelHandover plan={plan} onCancelled={load} />}
            </Inline>
          </Inline>
          <Text>{preparedByWords(plan.handover.preparedBy, plan.review.people)}</Text>
          <SentBack plan={plan} />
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
          {editable && settled && <ReviewSection plan={plan} onChosen={load} onSubmitted={load} />}
          {status === 'waiting' && !admin && (
            <SectionMessage appearance="information" title={waitingTitle}>
              <Text>{waitingWords}</Text>
            </SectionMessage>
          )}
          {status === 'waiting' && admin && (
            <ApproveSection
              plan={plan}
              onChecked={load}
              onApproved={startApplying}
              onSentBack={load}
            />
          )}
          {status === 'applying' && !admin && (
            <SectionMessage appearance="information" title="Applying">
              <Text>{applyingByAdminWords(plan.apply.done, plan.apply.total)}</Text>
            </SectionMessage>
          )}
          {status === 'applying' && admin && (
            <ApplySection
              plan={plan}
              autoStart={autoApply}
              holding={applyAfterPage}
              onSettled={applySettled}
            />
          )}
          {status === 'done' && (
            <DoneSection plan={plan} mayRetry={admin} onRetried={startApplying} />
          )}
          {status === 'cancelled' && (
            <SectionMessage appearance="information" title="Cancelled">
              <Text>{cancelledWords(plan.handover.leaverName)}</Text>
            </SectionMessage>
          )}
          {status !== 'scanning' && status !== 'cancelled' && (
            <PageSection
              page={plan.page}
              mayWrite={admin}
              view={writing.view}
              onWrite={writePage}
            />
          )}
          <PlanBody plan={plan} loaded={itemsLoaded} settled={settled} onEdited={loadPlan} />
        </Stack>
      )}
    </Stack>
  )
}
