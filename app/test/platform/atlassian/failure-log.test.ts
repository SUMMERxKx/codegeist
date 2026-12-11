import { describe, expect, test } from 'vitest'
import { logFailures, type FailureLine } from '../../../src/platform/atlassian/failure-log'
import { recordedHttp, type Recording } from '../../fakes/recorded-http'

const call = { method: 'POST', path: '/rest/servicedeskapi/request?expand=x', body: {} } as const

const logged = async (recording: Recording) => {
  const lines: FailureLine[] = []
  const http = logFailures(
    recordedHttp({ 'POST /rest/servicedeskapi/request?expand=x': recording }),
    (line) => lines.push(line),
  )
  const answer = await http(call)
  return { lines, answer }
}

describe('failed product calls are logged by their shape', () => {
  test('a JSM refusal logs its message key, never its words', async () => {
    const { lines } = await logged({
      status: 422,
      body: {
        errorMessage: 'Ines Garcia cannot raise this request',
        i18nErrorMessage: { i18nKey: 'sd.request.create.form.invalid', parameters: ['Ines'] },
      },
    })

    expect(lines).toEqual([
      {
        productCall: 'failed',
        method: 'POST',
        path: '/rest/servicedeskapi/request',
        status: 422,
        errorFields: [],
        errorKeys: ['sd.request.create.form.invalid'],
        messages: 1,
      },
    ])
    expect(JSON.stringify(lines)).not.toContain('Ines')
  })

  test('a Jira refusal logs the fields it names and how many messages it gave', async () => {
    const { lines } = await logged({
      status: 400,
      body: {
        errorMessages: ['one', 'two'],
        errors: { labels: 'Field cannot be set', assignee: 'Cannot be assigned' },
      },
    })

    expect(lines[0]).toMatchObject({
      status: 400,
      errorFields: ['labels', 'assignee'],
      errorKeys: [],
      messages: 2,
    })
  })

  test('a failure with no body is still logged, and the caller can still read the answer', async () => {
    const { lines, answer } = await logged({ status: 403 })

    expect(lines[0]).toMatchObject({ status: 403, errorFields: [], errorKeys: [], messages: 0 })
    expect(answer.status).toBe(403)
    await expect(answer.json()).resolves.toBeUndefined()
  })

  test('the caller reads the same body the log looked at', async () => {
    const body = { errors: { summary: 'required' } }
    const { answer } = await logged({ status: 400, body })

    await expect(answer.json()).resolves.toEqual(body)
  })

  test('a body that is not JSON is logged without a shape', async () => {
    const lines: FailureLine[] = []
    const http = logFailures(
      () =>
        Promise.resolve({
          status: 500,
          header: () => null,
          json: () => Promise.reject(new Error('not JSON')),
        }),
      (line) => lines.push(line),
    )

    await http({ method: 'GET', path: '/rest/api/3/myself' })

    expect(lines).toEqual([
      {
        productCall: 'failed',
        method: 'GET',
        path: '/rest/api/3/myself',
        status: 500,
        errorFields: [],
        errorKeys: [],
        messages: 0,
      },
    ])
  })

  test('a success is passed through untouched and not logged', async () => {
    const { lines, answer } = await logged({ status: 201, body: { issueId: '1' } })

    expect(lines).toEqual([])
    await expect(answer.json()).resolves.toEqual({ issueId: '1' })
  })
})
