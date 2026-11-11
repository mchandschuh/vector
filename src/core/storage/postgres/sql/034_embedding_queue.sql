-- Phase 5A generic embedding queue (P5A-02). Additive and replay-safe:
-- existing tables/indexes/constraints are unaffected; the new table, indexes,
-- and constraints use IF NOT EXISTS so replaying the inventory is idempotent.
-- Module-database-boundary (`.cline/skills/process/SKILL.md` §9): this file is
-- the only DDL author for the queue; no module directory gains any `.sql` file.
--
-- Backoff schedule (closes decisions.md#P5-D4's open question, recorded
-- canonically in phases/05/persistence.md; the constants are mirrored in
-- phases/05/interfaces.md so the P5A-05 worker can read them without
-- querying prose):
--   base_delay_ms = 5000
--   multiplier    = 2.0
--   max_attempts  = 5
-- delay_n = base_delay_ms * multiplier^(attempt_n - 1); once
-- attempt_count reaches max_attempts the row transitions to terminal
-- status='failed' and requires an explicit requeue.
--
-- Claim query (P5-D5; canonical in phases/05/interfaces.md):
--   SELECT record_id, namespace, logical_id, attempt_count
--     FROM embedding_queue
--    WHERE status IN ('pending')
--      AND next_attempt_at <= NOW()
--      AND (claimed_at IS NULL OR claimed_at < NOW() - INTERVAL '5 minutes')
--    ORDER BY next_attempt_at, enqueued_at
--    LIMIT $1
--    FOR UPDATE SKIP LOCKED;

CREATE TABLE IF NOT EXISTS embedding_queue (
  record_id        TEXT NOT NULL PRIMARY KEY,
  namespace        TEXT        NOT NULL,
  logical_id       TEXT        NOT NULL,

  status           TEXT        NOT NULL DEFAULT 'pending',
  attempt_count    INTEGER     NOT NULL DEFAULT 0,
  next_attempt_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_error       TEXT,

  claimed_by       TEXT,
  claimed_at       TIMESTAMPTZ,

  enqueued_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at     TIMESTAMPTZ,

  CONSTRAINT fk_embedding_queue_record
    FOREIGN KEY (record_id) REFERENCES record_versions(record_id) ON DELETE CASCADE,
  CONSTRAINT chk_embedding_queue_status
    CHECK (status IN ('pending', 'in_progress', 'completed', 'failed')),
  CONSTRAINT chk_embedding_queue_attempt_count
    CHECK (attempt_count >= 0),
  CONSTRAINT chk_embedding_queue_identifiers_nonblank
    CHECK (btrim(record_id) <> '' AND btrim(namespace) <> '' AND btrim(logical_id) <> ''),
  CONSTRAINT chk_embedding_queue_in_progress_lease
    CHECK ((status = 'in_progress') = (claimed_by IS NOT NULL AND claimed_at IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS idx_embedding_queue_claim
 ON embedding_queue(next_attempt_at)
  WHERE status IN ('pending', 'in_progress');

CREATE INDEX IF NOT EXISTS idx_embedding_queue_namespace_logical
  ON embedding_queue(namespace, logical_id);

CREATE INDEX IF NOT EXISTS idx_embedding_queue_status
  ON embedding_queue(status)
  WHERE status IN ('pending', 'failed');
