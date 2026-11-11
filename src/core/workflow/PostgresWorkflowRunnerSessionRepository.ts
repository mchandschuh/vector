import type { StorageProvider } from '../contracts/StorageProvider.js';
import { WorkflowRunnerSessionConflictError } from './errors.js';

export type WorkflowRunnerSessionState = 'started' | 'disposed' | 'unknown-effect';
export type WorkflowRunnerOutcome = 'candidate-complete' | 'recoverable-no-effect' | 'terminal-failure' | 'unknown-effect';
export type WorkflowRunnerDisposition = 'complete' | 'release' | 'fail' | 'executed-not-recorded';
export interface WorkflowRunnerSession {
  readonly sessionId: string;
  readonly attemptId: string;
  readonly workerInstance: string;
  readonly manifestDigest: `sha256:${string}`;
  readonly sourceIdempotencyKey: string;
  readonly state: WorkflowRunnerSessionState;
  readonly outcome: WorkflowRunnerOutcome;
  readonly disposition: WorkflowRunnerDisposition;
  readonly errorClassification?: string;
  readonly startedAt: string;
  readonly finishedAt?: string;
}
export interface WorkflowRunnerSessionRepository {
  start(input: Omit<WorkflowRunnerSession, 'state' | 'finishedAt'>): Promise<{ created: boolean; session: WorkflowRunnerSession }>;
  finish(sessionId: string, state: WorkflowRunnerSessionState, errorClassification?: string): Promise<WorkflowRunnerSession>;
}

type Row = { session_id: string; attempt_id: string; worker_instance: string; manifest_digest: `sha256:${string}`; source_idempotency_key: string; state: WorkflowRunnerSessionState; outcome: WorkflowRunnerOutcome; disposition: WorkflowRunnerDisposition; error_classification: string | null; started_at: string; finished_at: string | null };

/** Core-owned durable journal for host session/disposition facts. */
export class PostgresWorkflowRunnerSessionRepository implements WorkflowRunnerSessionRepository {
  constructor(private readonly storage: Pick<StorageProvider, 'query' | 'withTransaction'>) {}

  async start(input: Omit<WorkflowRunnerSession, 'state' | 'finishedAt'>): Promise<{ created: boolean; session: WorkflowRunnerSession }> {
    return this.storage.withTransaction(async (tx) => {
      await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`workflow-runner-session:${input.attemptId}:${input.sourceIdempotencyKey}`]);
      const rows = await tx.query<Row>('SELECT * FROM workflow_runner_sessions WHERE attempt_id = $1 AND source_idempotency_key = $2', [input.attemptId, input.sourceIdempotencyKey]);
      if (rows[0]) {
        if (!sameIdentity(rows[0], input)) throw new WorkflowRunnerSessionConflictError('WORKFLOW_RUNNER_SESSION_IDENTITY_MISMATCH');
        return { created: false, session: toSession(rows[0]) };
      }
      const created = await tx.query<Row>('INSERT INTO workflow_runner_sessions (session_id, attempt_id, worker_instance, manifest_digest, source_idempotency_key, state, outcome, disposition) VALUES ($1,$2,$3,$4,$5,\'started\',$6,$7) RETURNING *', [input.sessionId, input.attemptId, input.workerInstance, input.manifestDigest, input.sourceIdempotencyKey, input.outcome, input.disposition]);
      return { created: true, session: toSession(created[0]) };
    });
  }

  async finish(sessionId: string, state: WorkflowRunnerSessionState, errorClassification?: string): Promise<WorkflowRunnerSession> {
    const rows = await this.storage.query<Row>('UPDATE workflow_runner_sessions SET state = $2, error_classification = $3, finished_at = NOW() WHERE session_id = $1 AND state = \'started\' RETURNING *', [sessionId, state, safe(errorClassification)]);
    if (!rows[0]) { const existing = await this.storage.query<Row>('SELECT * FROM workflow_runner_sessions WHERE session_id = $1', [sessionId]); if (!existing[0]) throw new Error('WORKFLOW_RUNNER_SESSION_NOT_FOUND'); return toSession(existing[0]); }
    return toSession(rows[0]);
  }
}
function safe(value: string | undefined): string | null { return value?.replace(/(?:password|secret|token|api[_-]?key)\s*[=:]\s*\S+/gi, '[REDACTED]').slice(0, 240) ?? null; }
function sameIdentity(row: Row, input: Omit<WorkflowRunnerSession, 'state' | 'finishedAt'>): boolean {
  return row.session_id === input.sessionId
    && row.attempt_id === input.attemptId
    && row.worker_instance === input.workerInstance
    && row.manifest_digest === input.manifestDigest
    && row.source_idempotency_key === input.sourceIdempotencyKey
    && row.outcome === input.outcome
    && row.disposition === input.disposition;
}
function toSession(row: Row): WorkflowRunnerSession { return Object.freeze({ sessionId: row.session_id, attemptId: row.attempt_id, workerInstance: row.worker_instance, manifestDigest: row.manifest_digest, sourceIdempotencyKey: row.source_idempotency_key, state: row.state, outcome: row.outcome, disposition: row.disposition, ...(row.error_classification ? { errorClassification: row.error_classification } : {}), startedAt: new Date(row.started_at).toISOString(), ...(row.finished_at ? { finishedAt: new Date(row.finished_at).toISOString() } : {}) }); }