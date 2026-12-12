import ForgeReconciler from '@forge/react'
import { act, type ReactElement } from 'react'
import { bridge } from './ui-kit-bridge'

export type ForgeDoc = {
  type: string
  props: Record<string, unknown>
  children: ForgeDoc[]
}

const walk = (doc: ForgeDoc): ForgeDoc[] => [doc, ...doc.children.flatMap(walk)]

export const textOf = (doc: ForgeDoc): string =>
  walk(doc)
    .filter((node) => node.type === 'String')
    .map((node) => String(node.props['text']))
    .join('')

export const ofType = (doc: ForgeDoc, type: string): ForgeDoc[] =>
  walk(doc).filter((node) => node.type === type)

const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)))

export const renderScreen = async (element: ReactElement): Promise<() => ForgeDoc> => {
  bridge.rendered = undefined
  await act(() => {
    ForgeReconciler.render(element)
    return Promise.resolve()
  })
  await settle()
  return () => {
    if (!bridge.rendered) throw new Error('The screen never rendered')
    return bridge.rendered
  }
}

export const press = async (button: ForgeDoc | undefined): Promise<void> => {
  const onClick = button?.props['onClick']
  if (typeof onClick !== 'function') throw new Error('Not a button with onClick')
  await act(() => {
    ;(onClick as () => void)()
    return Promise.resolve()
  })
  await settle()
}

export const choose = async (select: ForgeDoc | undefined, option: unknown): Promise<void> => {
  const onChange = select?.props['onChange']
  if (typeof onChange !== 'function') throw new Error('Not a select with onChange')
  await act(() => {
    ;(onChange as (value: unknown) => void)(option)
    return Promise.resolve()
  })
  await settle()
}

export const fire = async (
  node: ForgeDoc | undefined,
  handler: string,
  event: unknown,
): Promise<void> => {
  const run = node?.props[handler]
  if (typeof run !== 'function') throw new Error(`No ${handler}`)
  await act(() => {
    ;(run as (event: unknown) => void)(event)
    return Promise.resolve()
  })
  await settle()
}

export const withText = (doc: ForgeDoc, type: string, text: string): ForgeDoc | undefined =>
  ofType(doc, type).find((node) => textOf(node).includes(text))

export const titlesOf = (doc: ForgeDoc, type: string): unknown[] =>
  ofType(doc, type).map((node) => node.props['title'])
