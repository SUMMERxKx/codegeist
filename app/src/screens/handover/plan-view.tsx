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
import type { Plan } from '../../features/handover/get-plan'
import type { Envelope } from '../../shared/pipeline'
import { callBackend } from '../ui/call-backend'
import {
  handoverLabel,
  planSummaryWords,
  productWords,
  statusLozenges,
  wordsForError,
} from '../ui/messages'
import { useSteps } from '../ui/use-steps'
import { ProductItems } from './product-items'
import { ScanBanner } from './scan-banner'

const countOf = (plan: Plan, mode: 'auto' | 'manual') =>
  plan.products
    .flatMap(({ kinds }) => kinds)
    .filter((kind) => kind.mode === mode)
    .reduce((sum, { count }) => sum + count, 0)

const PlanBody = ({ plan, loaded }: { plan: Plan; loaded: number }) => (
  <Stack space="space.200">
    {plan.scan.finished && (
      <Text>{planSummaryWords(countOf(plan, 'auto'), countOf(plan, 'manual'))}</Text>
    )}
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

  const { view, start } = useSteps('scanHandover', load, payload)
  const answer = loaded?.answer
  const plan = answer?.ok === true ? answer.value : undefined
  const unfinished = plan !== undefined && !plan.scan.finished
  const resumed = useRef(false)

  useEffect(() => {
    if (unfinished && !resumed.current) {
      resumed.current = true
      start()
    }
  }, [unfinished, start])

  const status = plan && statusLozenges[plan.handover.status]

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
          <Inline space="space.100" alignBlock="center">
            <Heading size="large">{handoverLabel(plan.handover)}</Heading>
            <Lozenge appearance={status.appearance}>{status.words}</Lozenge>
          </Inline>
          <ScanBanner scan={plan.scan} view={view} onRetry={start} />
          <PlanBody plan={plan} loaded={loaded?.times ?? 0} />
        </Stack>
      )}
    </Stack>
  )
}
