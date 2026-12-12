import type { Connection } from 'mysql2/promise'
import { afterEach, describe } from 'vitest'
import { actionLogIn } from '../../../src/platform/db/action-log'
import type { LogSource } from '../../../src/platform/db/action-log-port'
import { handoversIn } from '../../../src/platform/db/handovers'
import { itemsIn } from '../../../src/platform/db/items'
import { migrations } from '../../../src/platform/db/migrations'
import { sampleRecordsIn } from '../../../src/platform/db/sample-records'
import { settingsIn } from '../../../src/platform/db/settings'
import { stepStatesIn } from '../../../src/platform/db/step-states'
import { suggestionsIn } from '../../../src/platform/db/suggestions'
import { repositoryContract } from './repositories.contract'
import { emptyDatabase, tidbSql } from './tidb'

const open: { connection: Connection; drop: () => Promise<void> }[] = []

const migratedDatabase = async () => {
  const database = await emptyDatabase()
  open.push(database)
  for (const { statement } of migrations) await database.connection.query(statement)
  const sql = tidbSql(database.connection)
  return {
    settings: settingsIn(sql),
    sampleRecords: sampleRecordsIn(sql),
    steps: stepStatesIn(sql),
    handovers: handoversIn(sql),
    items: itemsIn(sql),
    suggestions: suggestionsIn(sql),
    actionLog: actionLogIn(sql, { via: 'screen' }),
    actionLogFrom: (source: LogSource) => actionLogIn(sql, source),
  }
}

afterEach(async () => {
  for (const database of open.splice(0)) await database.drop()
})

describe('repository contract, real repositories on TiDB', () => {
  repositoryContract(migratedDatabase)
})
