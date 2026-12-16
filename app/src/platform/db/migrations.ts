export type Migration = {
  name: string
  statement: string
}

export const migrations: readonly Migration[] = [
  {
    name: 'v001_create_handover',
    statement: `CREATE TABLE IF NOT EXISTS handover (
  id BIGINT PRIMARY KEY AUTO_RANDOM(5, 54),
  number INT NOT NULL,
  leaver_account_id VARCHAR(128) NOT NULL,
  leaver_name VARCHAR(255) NULL,
  started_by VARCHAR(128) NOT NULL,
  prepared_by VARCHAR(128) NOT NULL,
  source VARCHAR(16) NOT NULL,
  request_key VARCHAR(64) NULL,
  status VARCHAR(24) NOT NULL,
  default_successor VARCHAR(128) NULL,
  page_id VARCHAR(32) NULL,
  page_url VARCHAR(1024) NULL,
  page_version INT NULL,
  page_space_id VARCHAR(32) NULL,
  last_activity_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  closed_at DATETIME(3) NULL,
  open_leaver_account_id VARCHAR(128) NULL,
  UNIQUE KEY uq_handover_number (number),
  UNIQUE KEY uq_handover_open_leaver (open_leaver_account_id),
  KEY idx_handover_leaver (leaver_account_id, status),
  KEY idx_handover_preparer (prepared_by, status),
  KEY idx_handover_request (request_key),
  KEY idx_handover_updated (updated_at, id),
  KEY idx_handover_activity (last_activity_at)
)`,
  },
  {
    name: 'v002_create_item',
    statement: `CREATE TABLE IF NOT EXISTS item (
  id BIGINT PRIMARY KEY AUTO_RANDOM(5, 54),
  handover_id BIGINT NOT NULL,
  item_type VARCHAR(32) NOT NULL,
  product VARCHAR(16) NOT NULL,
  ref_id VARCHAR(255) NOT NULL,
  title VARCHAR(512) NOT NULL,
  url VARCHAR(1024) NULL,
  context_json TEXT NULL,
  mode VARCHAR(8) NOT NULL,
  included BOOLEAN NOT NULL DEFAULT 1,
  found_as VARCHAR(16) NOT NULL,
  chosen_account_id VARCHAR(128) NULL,
  chosen_by VARCHAR(16) NULL,
  note TEXT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'planned',
  previous_owner VARCHAR(128) NULL,
  error_code VARCHAR(32) NULL,
  error_message VARCHAR(512) NULL,
  attempts INT NOT NULL DEFAULT 0,
  applied_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_item_ref (handover_id, item_type, ref_id),
  KEY idx_item_status (handover_id, status, id),
  KEY idx_item_product (handover_id, product, item_type, id),
  KEY idx_item_successor (chosen_account_id, status)
)`,
  },
  {
    name: 'v003_create_suggestion',
    statement: `CREATE TABLE IF NOT EXISTS suggestion (
  id BIGINT PRIMARY KEY AUTO_RANDOM(5, 54),
  item_id BIGINT NOT NULL,
  handover_id BIGINT NOT NULL,
  candidate_account_id VARCHAR(128) NOT NULL,
  suggestion_rank TINYINT NOT NULL,
  score SMALLINT NOT NULL,
  reasons_json TEXT NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_suggestion_rank (item_id, suggestion_rank),
  KEY idx_suggestion_handover (handover_id, candidate_account_id)
)`,
  },
  {
    name: 'v004_create_action_log',
    statement: `CREATE TABLE IF NOT EXISTS action_log (
  id BIGINT PRIMARY KEY AUTO_RANDOM(5, 54),
  handover_id BIGINT NOT NULL,
  item_id BIGINT NULL,
  actor_account_id VARCHAR(128) NOT NULL,
  action VARCHAR(24) NOT NULL,
  result VARCHAR(16) NOT NULL,
  via VARCHAR(8) NOT NULL,
  from_account_id VARCHAR(128) NULL,
  to_account_id VARCHAR(128) NULL,
  detail VARCHAR(512) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_log_handover (handover_id, created_at)
)`,
  },
  {
    name: 'v005_create_step_state',
    statement: `CREATE TABLE IF NOT EXISTS step_state (
  handover_id BIGINT NOT NULL,
  phase VARCHAR(16) NOT NULL,
  step VARCHAR(32) NOT NULL,
  cursor_json TEXT NULL,
  done BOOLEAN NOT NULL DEFAULT 0,
  processed INT NOT NULL DEFAULT 0,
  lease_owner VARCHAR(64) NULL,
  lease_until DATETIME(3) NULL,
  last_error VARCHAR(32) NULL,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (handover_id, phase, step)
)`,
  },
  {
    name: 'v006_create_sample_record',
    statement: `CREATE TABLE IF NOT EXISTS sample_record (
  id BIGINT PRIMARY KEY AUTO_RANDOM(5, 54),
  created_by VARCHAR(128) NOT NULL,
  seq SMALLINT NOT NULL,
  object_type VARCHAR(32) NOT NULL,
  ref_id VARCHAR(255) NULL,
  parent_ref VARCHAR(255) NULL,
  status VARCHAR(12) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  removed_at DATETIME(3) NULL,
  KEY idx_sample_status (status, seq)
)`,
  },
  {
    name: 'v007_create_key_value',
    statement: `CREATE TABLE IF NOT EXISTS key_value (
  entry_key VARCHAR(255) PRIMARY KEY,
  handover_id BIGINT NULL,
  value_json MEDIUMTEXT NOT NULL,
  expires_at DATETIME(3) NULL,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_key_value_handover (handover_id),
  KEY idx_key_value_expires (expires_at)
)`,
  },
  {
    name: 'v008_sample_create_marker',
    statement: 'ALTER TABLE sample_record ADD COLUMN IF NOT EXISTS marker VARCHAR(36) NULL',
  },
  {
    name: 'v009_item_pending_log',
    statement: 'ALTER TABLE item ADD COLUMN IF NOT EXISTS pending_log_json TEXT NULL',
  },
  {
    name: 'v010_action_event_key',
    statement: 'ALTER TABLE action_log ADD COLUMN IF NOT EXISTS event_key VARCHAR(36) NULL',
  },
]

type MigrationQueue<Runner> = { enqueue: (name: string, statement: string) => Runner }

export const enqueueAll = <Runner extends MigrationQueue<Runner>>(runner: Runner): Runner =>
  migrations.reduce((queued, { name, statement }) => queued.enqueue(name, statement), runner)
