import { beforeEach, describe, expect, test, vi } from 'vitest'
import { consentRequired } from '../../fakes/failures'

const forge = vi.hoisted(() => {
  const response = (body: unknown, status = 200, headers: Record<string, string> = {}) => ({
    status,
    headers: { get: (name: string) => headers[name] ?? null },
    json: () => Promise.resolve(body),
  })
  const user = {
    requestJira: vi.fn(),
    requestConfluence: vi.fn(),
    requestTeamworkGraph: vi.fn(),
  }
  return { response, user, asUser: vi.fn(() => user) }
})

vi.mock('@forge/api', () => ({
  default: { asUser: forge.asUser },
  assumeTrustedRoute: (path: string) => ({ value: path }),
}))

const { productPortsAsUser } = await import('../../../src/platform/atlassian/product-ports-as-user')

beforeEach(() => {
  forge.user.requestJira.mockReset()
  forge.user.requestConfluence.mockReset()
  forge.user.requestTeamworkGraph.mockReset()
})

describe('product ports as the user', () => {
  test('Jira calls go to requestJira as the user, asking for JSON', async () => {
    forge.user.requestJira.mockResolvedValue(
      forge.response({ permissions: { ADMINISTER: { havePermission: true } } }),
    )

    await expect(productPortsAsUser().jira.hasGlobalPermission('ADMINISTER')).resolves.toBe(true)
    expect(forge.asUser).toHaveBeenCalled()
    expect(forge.user.requestJira).toHaveBeenCalledWith(
      { value: '/rest/api/3/mypermissions?permissions=ADMINISTER' },
      { method: 'GET', headers: { Accept: 'application/json' } },
    )
  })

  test('JSM calls go through Jira', async () => {
    forge.user.requestJira.mockResolvedValue(forge.response({ isLastPage: true, values: [] }))

    await productPortsAsUser().jsm.listServiceDesks(10)

    expect(forge.user.requestJira).toHaveBeenCalledWith(
      { value: '/rest/servicedeskapi/servicedesk?start=0&limit=50' },
      expect.anything(),
    )
  })

  test('Confluence calls go to requestConfluence as the user', async () => {
    forge.user.requestConfluence.mockResolvedValue(forge.response({ results: [] }))

    await productPortsAsUser().confluence.listSpaces(1)

    expect(forge.user.requestConfluence).toHaveBeenCalledWith(
      { value: '/wiki/api/v2/spaces?limit=1' },
      { method: 'GET', headers: { Accept: 'application/json' } },
    )
  })

  test('a write sends its body as JSON and says so', async () => {
    forge.user.requestJira.mockResolvedValue(forge.response({ id: '1', key: 'P-1' }, 201))

    await productPortsAsUser().jira.createWorkItem({
      projectId: '1',
      typeId: '2',
      summary: 's',
      assigneeAccountId: 'a',
      labels: [],
    })

    expect(forge.user.requestJira).toHaveBeenCalledWith(
      { value: '/rest/api/3/issue' },
      {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: expect.stringContaining('"summary":"s"') as string,
      },
    )
  })

  test('a delete answered 204 succeeds without reading a body', async () => {
    forge.user.requestJira.mockResolvedValue(forge.response(undefined, 204))

    await expect(productPortsAsUser().jira.deleteWorkItem('10101')).resolves.toBeUndefined()
    expect(forge.user.requestJira).toHaveBeenCalledWith(
      { value: '/rest/api/3/issue/10101' },
      { method: 'DELETE', headers: { Accept: 'application/json' } },
    )
  })

  test('Teamwork Graph calls go to requestTeamworkGraph as the user, with the operation name', async () => {
    forge.user.requestTeamworkGraph.mockResolvedValue(
      forge.response({ data: { atlassianUserInTeams: { edges: [{ node: { id: 'team-1' } }] } } }),
    )

    await expect(productPortsAsUser().graph.listTeamsOf('712020:a')).resolves.toEqual(['team-1'])
    expect(forge.user.requestTeamworkGraph).toHaveBeenCalledWith(
      expect.stringContaining('query handover_teamsOfUser('),
      { userId: 'ari:cloud:identity::user/712020:a' },
      'handover_teamsOfUser',
    )
  })

  test('the status and headers Forge returns reach the error mapping', async () => {
    forge.user.requestJira.mockResolvedValue(forge.response({}, 429, { 'Retry-After': '7' }))

    await expect(productPortsAsUser().jira.listUsers(1)).rejects.toMatchObject({
      code: 'RATE_LIMITED',
      retryAfterSeconds: 7,
    })
  })

  test.each([
    ['Jira', () => forge.user.requestJira, () => productPortsAsUser().jira.deleteWorkItem('10101')],
    [
      'Confluence',
      () => forge.user.requestConfluence,
      () => productPortsAsUser().confluence.findPages('1', 't'),
    ],
  ] as const)(
    'a refused %s call is logged by its shape before it is mapped',
    async (_name, request, run) => {
      request().mockResolvedValue(forge.response({ errors: { issue: 'x' } }, 403))
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)

      await expect(run()).rejects.toMatchObject({ code: 'NOT_ALLOWED' })

      expect(warn).toHaveBeenCalledTimes(1)
      expect(JSON.parse(String(warn.mock.calls[0]?.[0]))).toMatchObject({
        productCall: 'failed',
        status: 403,
        errorFields: ['issue'],
      })
      warn.mockRestore()
    },
  )

  test('the consent request Forge throws is passed on untouched', async () => {
    const consent = consentRequired()
    forge.user.requestJira.mockRejectedValue(consent)

    await expect(productPortsAsUser().jira.listUsers(1)).rejects.toBe(consent)
  })
})
