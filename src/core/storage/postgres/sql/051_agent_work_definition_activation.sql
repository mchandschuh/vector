CREATE TABLE IF NOT EXISTS agent_work_definition_activations (
  namespace TEXT NOT NULL REFERENCES namespaces(name) ON DELETE CASCADE,
  definition_id TEXT NOT NULL CHECK (btrim(definition_id) <> ''),
  definition_version TEXT NOT NULL CHECK (btrim(definition_version) <> ''),
  descriptor_digest TEXT NOT NULL CHECK (descriptor_digest ~ '^sha256:[0-9a-f]{64}$'),
  module_id TEXT NOT NULL CHECK (btrim(module_id) <> ''),
  module_version TEXT NOT NULL CHECK (btrim(module_version) <> ''),
  source_integrity TEXT NOT NULL CHECK (source_integrity ~ '^sha256:[0-9a-f]{64}$'),
  release_availability TEXT NOT NULL CHECK (release_availability = 'resident-until-drained'),
  activation_generation INTEGER NOT NULL CHECK (activation_generation > 0),
  bootstrap_mode TEXT NOT NULL CHECK (bootstrap_mode IN ('from-current-head', 'from-sequence')),
  bootstrap_sequence BIGINT CHECK (bootstrap_sequence IS NULL OR bootstrap_sequence >= 0),
  state TEXT NOT NULL CHECK (state IN ('active', 'paused', 'failed', 'disabled')),
  disable_mode TEXT CHECK (disable_mode IS NULL OR disable_mode IN ('stop-new-work-drain-active', 'cancel-unclaimed-fail-active', 'pause-preserve-queue')),
  activated_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  disabled_at TIMESTAMPTZ,
  PRIMARY KEY (namespace, definition_id, activation_generation),
  CHECK ((bootstrap_mode = 'from-current-head' AND bootstrap_sequence IS NULL) OR (bootstrap_mode = 'from-sequence' AND bootstrap_sequence IS NOT NULL)),
  CHECK ((state IN ('active', 'failed') AND disabled_at IS NULL) OR state IN ('paused', 'disabled')),
  CHECK ((state = 'active' AND disable_mode IS NULL) OR state <> 'active')
);

CREATE INDEX IF NOT EXISTS idx_agent_work_definition_activations_latest
  ON agent_work_definition_activations(namespace, definition_id, activation_generation DESC);

CREATE TABLE IF NOT EXISTS agent_work_definition_cursors (
  namespace TEXT NOT NULL,
  definition_id TEXT NOT NULL,
  activation_generation INTEGER NOT NULL,
  definition_version TEXT NOT NULL CHECK (btrim(definition_version) <> ''),
  descriptor_digest TEXT NOT NULL CHECK (descriptor_digest ~ '^sha256:[0-9a-f]{64}$'),
  module_id TEXT NOT NULL CHECK (btrim(module_id) <> ''),
  module_version TEXT NOT NULL CHECK (btrim(module_version) <> ''),
  source_integrity TEXT NOT NULL CHECK (source_integrity ~ '^sha256:[0-9a-f]{64}$'),
  release_availability TEXT NOT NULL CHECK (release_availability = 'resident-until-drained'),
  committed_high_water_mark BIGINT NOT NULL CHECK (committed_high_water_mark >= 0),
  state TEXT NOT NULL CHECK (state IN ('active', 'paused', 'failed')),
  updated_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (namespace, definition_id, activation_generation),
  FOREIGN KEY (namespace, definition_id, activation_generation)
    REFERENCES agent_work_definition_activations(namespace, definition_id, activation_generation)
    ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_agent_work_definition_cursors_replay
  ON agent_work_definition_cursors(namespace, definition_id, committed_high_water_mark);