import { describe, expect, test } from 'vitest'
import {
  teamsOfUserOperation,
  teamsOfUserQuery,
} from '../../../../src/platform/atlassian/graph/graph-adapter'

const gatewayOperationName = /^[A-Za-z0-9]{3,}_[A-Za-z0-9]{4,}$/

describe('graph adapter', () => {
  test('names its operation the way the Teamwork Graph gateway requires: company_operation', () => {
    expect(teamsOfUserOperation).toMatch(gatewayOperationName)
    expect(teamsOfUserOperation.length).toBeLessThanOrEqual(100)
  })

  test('the query declares the operation name it is sent with', () => {
    expect(teamsOfUserQuery).toContain(`query ${teamsOfUserOperation}(`)
  })
})
