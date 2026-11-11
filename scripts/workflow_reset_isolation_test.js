#!/usr/bin/env node

/** Strict disposable-database proof for the complete generic Workflow reset inventory. */
import { spawnSync } from 'node:child_process';
import pg from 'pg';
import { randomUUID } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const TSX = join(ROOT, 'node_modules', '.bin', 'tsx');
const CLI = join(ROOT, 'src', 'cli', 'main.ts');
const strict = process.argv.includes('--strict');
const suffix = randomUUID().replaceAll('-', '').slice(0, 12);
const namespace = `workflow_reset_seed_${suffix}`;
const digest = `sha256:${'a'.repeat(64)}`;
const tables = [
  'workflow_target_registrations', 'workflow_dirty_targets', 'workflow_readiness_projections',
  'workflow_queue', 'workflow_attempts', 'workflow_leases', 'workflow_attempt_operations',
  'workflow_context_bundles', 'workflow_candidates', 'workflow_profile_declarations',
  'workflow_worker_registrations', 'workflow_waits', 'workflow_runner_sessions',
  'workflow_condition_notifications',
];
const audit = [];

function database() {
  return {
    host: process.env.VDB_DB_HOST || '127.0.0.1', port: Number(process.env.VDB_DB_PORT || 5432),
    database: process.env.VDB_DB_NAME || 'vdb_test', user: process.env.VDB_DB_USER || 'vdb',
    password: process.env.VDB_DB_PASSWORD || '', ssl: process.env.VDB_DB_SSL === 'true',
  };
}

function cli(args) {
  const result = spawnSync(TSX, [CLI, ...args], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, FORCE_COLOR: '0' } });
  return { exit: typeof result.status === 'number' ? result.status : 1, stdout: result.stdout || '', stderr: result.stderr || '' };
}

function record(id, title, passed, detail) {
  audit.push({ id, title, passed, detail });
  console.log(`${passed ? 'PASS' : 'FAIL'} ${id}: ${title}${detail ? ` — ${detail}` : ''}`);
}

async function seed(pool) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('INSERT INTO namespaces (name, description) VALUES ($1, $2)', [namespace, 'Workflow reset isolation fixture']);
    await client.query(`INSERT INTO workflow_target_registrations
      (provider_id, provider_version, target_namespace, target_logical_id, target_record_id, target_version,
       version_digest, repository_namespace, repository_logical_id, repository_record_id, repository_version,
       repository_branch, source_idempotency_key, execution_requirement)
      VALUES ('reset-provider', '1.0.0', $1, 'target', 'target-v1', 1, $2, $1, 'repo', 'repo-v1', 1,
       'main', $3, $4::jsonb)`, [namespace, digest, `registration-${suffix}`, JSON.stringify({ profileId: `profile-${suffix}`, profileDeclarationVersion: 1 })]);
    await client.query(`INSERT INTO workflow_dirty_targets
      (provider_id, target_namespace, target_logical_id, target_record_id, target_version, reason_code, changed_refs)
      VALUES ('reset-provider', $1, 'target', 'target-v1', 1, 'RESET_SEED', '[]'::jsonb)`, [namespace]);
    const projection = await client.query(`INSERT INTO workflow_readiness_projections
      (provider_id, provider_version, target_namespace, target_logical_id, target_record_id, target_version,
       target_version_digest, input_digest, outcome, policy_id, policy_version, evaluator_id, evaluator_version,
       reasons, inference, scheduling_priority, scheduling_tie_breaker)
      VALUES ('reset-provider', '1.0.0', $1, 'target', 'target-v1', 1, $2, $2, 'auto-dispatch',
       'reset-policy', '1', 'reset-evaluator', '1', '[]'::jsonb, '{}'::jsonb, 1, 'target') RETURNING projection_id`, [namespace, digest]);
    const projectionId = projection.rows[0].projection_id;
    await client.query(`INSERT INTO workflow_queue
      (projection_id, provider_id, target_namespace, target_logical_id, target_record_id, target_version,
       repository_namespace, repository_logical_id, repository_record_id, repository_version, repository_branch, priority, tie_breaker)
      VALUES ($1, 'reset-provider', $2, 'target', 'target-v1', 1, $2, 'repo', 'repo-v1', 1, 'main', 1, 'target')`, [projectionId, namespace]);
    await client.query(`INSERT INTO workflow_attempts
      (attempt_id, projection_id, provider_id, target_namespace, target_logical_id, target_record_id, target_version,
       repository_namespace, repository_logical_id, repository_record_id, repository_version, repository_branch,
       worker_instance, source_idempotency_key, state, registration_generation, profile_id, profile_declaration_version,
       grant_digest, registration_digest)
      VALUES ($1, $2, 'reset-provider', $3, 'target', 'target-v1', 1, $3, 'repo', 'repo-v1', 1, 'main',
       'reset-worker', $4, 'waiting-for-condition', 1, $5, 1, $6, $6)`, [`attempt-${suffix}`, projectionId, namespace, `attempt-${suffix}`, `profile-${suffix}`, digest]);
    await client.query(`INSERT INTO workflow_leases
      (lease_id, attempt_id, worker_instance, claim_token, expires_at)
      VALUES ($1, $2, 'reset-worker', 'reset-token', NOW() + INTERVAL '1 hour')`, [`lease-${suffix}`, `attempt-${suffix}`]);
    await client.query(`INSERT INTO workflow_attempt_operations (attempt_id, source_idempotency_key, operation)
      VALUES ($1, $2, 'wait')`, [`attempt-${suffix}`, `operation-${suffix}`]);
    await client.query(`INSERT INTO workflow_context_bundles
      (bundle_id, attempt_id, lease_id, provider_id, provider_version, target_namespace, target_logical_id,
       target_record_id, target_version, target_version_digest, repository_namespace, repository_logical_id,
       repository_record_id, repository_version, repository_branch, package_ref, policy_ref, input_refs,
       input_digest, selection_watermark, compiler_id, compiler_version, omissions, redactions, inference, rendered_prompt_digest)
      VALUES ($1, $2, $3, 'reset-provider', '1.0.0', $4, 'target', 'target-v1', 1, $5, $4, 'repo',
       'repo-v1', 1, 'main', '{}'::jsonb, '{}'::jsonb, '[]'::jsonb, $5, 'watermark', 'reset-compiler',
       '1', '[]'::jsonb, '[]'::jsonb, '{}'::jsonb, $5)`, [`bundle-${suffix}`, `attempt-${suffix}`, `lease-${suffix}`, namespace, digest]);
    await client.query(`INSERT INTO workflow_candidates
      (attempt_id, candidate_sequence, source_idempotency_key, state, receipts, repair_count, repair_budget)
      VALUES ($1, 1, $2, 'candidate-complete', '[]'::jsonb, 0, 1)`, [`attempt-${suffix}`, `candidate-${suffix}`]);
    await client.query(`INSERT INTO workflow_profile_declarations
      (profile_id, declaration_version, descriptor_digest, role_id, capability_ids, allowed_tool_operation_ids,
       instruction_artifact, agent_settings, runner_constraints, filesystem_posture, network_posture,
       output_contract_id, module_id, module_version, source_authority, source_idempotency_key, lifecycle)
      VALUES ($1, 1, $2, 'reset-role', '[]'::jsonb, '[]'::jsonb, NULL,
       '{"systemPrompt":"reset fixture","modelChain":[{"provider":"test","model":"reset"}]}'::jsonb,
       '{}'::jsonb, 'isolated', 'none', 'reset-output', 'reset-module', '1.0.0', $3, $4, 'enabled')`, [`profile-${suffix}`, digest, `profile-authority-${suffix}`, `profile-source-${suffix}`]);
    await client.query(`INSERT INTO workflow_worker_registrations
      (worker_instance, registration_generation, registration_digest, profile_references, granted_capability_ids,
       grant_digest, safe_metadata, source_authority, source_idempotency_key, lifecycle, expires_at)
      VALUES ('reset-worker', 1, $1, '[{"profileId":"reset"}]'::jsonb, '[]'::jsonb, $1, '{}'::jsonb,
       $2, $3, 'active', NOW() + INTERVAL '1 hour')`, [digest, `worker-authority-${suffix}`, `worker-source-${suffix}`]);
    await client.query(`INSERT INTO workflow_waits
      (wait_id, attempt_id, condition_id, condition_version, condition_digest, reason_code, correlation_id,
       source_authority, source_idempotency_key, request_digest, state)
      VALUES ($1, $2, 'reset-condition', '1', $3, 'RESET_WAIT', $4, $5, $6, $3, 'waiting')`, [`wait-${suffix}`, `attempt-${suffix}`, digest, `correlation-${suffix}`, `wait-authority-${suffix}`, `wait-source-${suffix}`]);
    await client.query(`INSERT INTO workflow_runner_sessions
      (session_id, attempt_id, worker_instance, manifest_digest, source_idempotency_key, state, outcome, disposition)
      VALUES ($1, $2, 'reset-worker', $3, $4, 'started', 'candidate-complete', 'complete')`, [`session-${suffix}`, `attempt-${suffix}`, digest, `session-source-${suffix}`]);
    await client.query(`INSERT INTO workflow_condition_notifications
      (provider_id, source_authority, source_idempotency_key, request_digest, target_namespace, target_logical_id,
       target_record_id, target_version, condition_id, condition_version, condition_digest, reason_code,
       changed_refs, affected_targets)
      VALUES ('reset-provider', $1, $2, $3, $4, 'target', 'target-v1', 1, 'reset-condition', '1', $3,
       'RESET_NOTIFICATION', '[]'::jsonb, '[]'::jsonb)`, [`notification-authority-${suffix}`, `notification-${suffix}`, digest, namespace]);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function counts(pool) {
  const entries = await Promise.all(tables.map(async (table) => [table, Number((await pool.query(`SELECT count(*)::int AS count FROM ${table}`)).rows[0].count)]));
  return Object.fromEntries(entries);
}

async function main() {
  const pool = new pg.Pool(database());
  try {
    await seed(pool);
    const seeded = await counts(pool);
    record('S1', 'Seed every generic Workflow table', Object.values(seeded).every((count) => count > 0), JSON.stringify(seeded));

    const reset = cli(['storage', 'migrate', '--reset', '--json']);
    record('R1', 'Run real destructive storage reset', reset.exit === 0, `exit=${reset.exit}`);
    const init = cli(['init', '--json']);
    record('R2', 'Reinitialize the reset database', init.exit === 0, `exit=${init.exit}`);

    const empty = await counts(pool);
    record('R3', 'Verify every generic Workflow table is empty', Object.values(empty).every((count) => count === 0), JSON.stringify(empty));
    const recreated = await pool.query("SELECT count(*)::int AS count FROM workflow_target_registrations");
    record('R4', 'Verify reset recreated Workflow schema', recreated.rows[0].count === 0, 'workflow_target_registrations exists after reset/init');

    for (const [id, script] of [['P8-WORKERS', 'scripts/test/phase8_worker_registration_test.js'], ['P8-RECONCILIATION', 'scripts/test/phase8_reconciliation_test.js']]) {
      const result = spawnSync(TSX, [join(ROOT, script), '--strict'], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, FORCE_COLOR: '0' } });
      const exit = typeof result.status === 'number' ? result.status : 1;
      record(id, `Run ${script} after reset`, exit === 0, `exit=${exit}`);
      if (exit !== 0) console.log((result.stdout || '').split('\n').slice(-20).join('\n'));
    }
  } catch (error) {
    record('HARNESS', 'Reset isolation harness completed', false, error instanceof Error ? error.message : String(error));
  } finally {
    await pool.query('DELETE FROM namespaces WHERE name = $1', [namespace]).catch(() => undefined);
    await pool.end();
  }
  const failed = audit.filter((entry) => !entry.passed).length;
  console.log(`Reset isolation audit: ${audit.length - failed} passed, ${failed} failed.`);
  if (strict && failed > 0) process.exitCode = 1;
}

await main();