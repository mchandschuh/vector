import type { WorkflowLeaseCapability } from '../../../src/core/workflow/contracts.js';
import type { WorkflowRunnerDisposition, WorkflowRunnerOutcome, WorkflowRunnerSession, WorkflowRunnerSessionRepository } from '../../../src/core/workflow/PostgresWorkflowRunnerSessionRepository.js';

export interface RunnerLifecycleControl {
  complete(request: { capability: WorkflowLeaseCapability; sourceIdempotencyKey: string }): Promise<unknown>;
  release(request: { capability: WorkflowLeaseCapability; sourceIdempotencyKey: string }): Promise<unknown>;
  fail(request: { capability: WorkflowLeaseCapability; sourceIdempotencyKey: string }): Promise<unknown>;
  markExecutedNotRecorded(request: { capability: WorkflowLeaseCapability; sourceIdempotencyKey: string }): Promise<unknown>;
}
export interface RunnerDispositionRequest {
  readonly sessionId: string;
  readonly capability: WorkflowLeaseCapability;
  readonly workerInstance: string;
  readonly manifestDigest: `sha256:${string}`;
  readonly sourceIdempotencyKey: string;
  readonly outcome: WorkflowRunnerOutcome;
  readonly errorClassification?: string;
}
export interface RunnerDispositionReceipt { readonly session: WorkflowRunnerSession; readonly operationResult?: unknown; }

/** Host-only closed disposition state machine. It never retries an external effect. */
export class RunnerDispositionService {
  constructor(private readonly control: RunnerLifecycleControl, private readonly sessions: WorkflowRunnerSessionRepository) {}

  async dispose(request: RunnerDispositionRequest): Promise<RunnerDispositionReceipt> {
    validate(request);
    const disposition = dispositionFor(request.outcome);
    const started = await this.sessions.start({ sessionId: request.sessionId, attemptId: request.capability.attemptId, workerInstance: request.workerInstance, manifestDigest: request.manifestDigest, sourceIdempotencyKey: request.sourceIdempotencyKey, outcome: request.outcome, disposition });
    // Any existing source-key row owns the lifecycle operation. A retry must never
    // race or repeat an operation, including when the first process is still started.
    if (!started.created) return { session: started.session };
    let operationResult: unknown;
    try { operationResult = await invoke(this.control, disposition, request.capability, request.sourceIdempotencyKey); }
    catch (error) { const session = await this.sessions.finish(request.sessionId, 'unknown-effect', classify(error)); return { session }; }
    const session = await this.sessions.finish(request.sessionId, request.outcome === 'unknown-effect' ? 'unknown-effect' : 'disposed', request.errorClassification);
    return { session, operationResult };
  }
}
function dispositionFor(outcome: WorkflowRunnerOutcome): WorkflowRunnerDisposition { switch (outcome) { case 'candidate-complete': return 'complete'; case 'recoverable-no-effect': return 'release'; case 'terminal-failure': return 'fail'; case 'unknown-effect': return 'executed-not-recorded'; default: return assertNever(outcome); } }
function invoke(control: RunnerLifecycleControl, disposition: WorkflowRunnerDisposition, capability: WorkflowLeaseCapability, sourceIdempotencyKey: string): Promise<unknown> {
  const request = { capability, sourceIdempotencyKey };
  switch (disposition) {
    case 'complete': return control.complete(request);
    case 'release': return control.release(request);
    case 'fail': return control.fail(request);
    case 'executed-not-recorded': return control.markExecutedNotRecorded(request);
    default: return assertNever(disposition);
  }
}
function validate(request: RunnerDispositionRequest): void { if (!request.sessionId.trim() || !request.workerInstance.trim() || !request.sourceIdempotencyKey.trim()) throw new Error('RUNNER_DISPOSITION_IDENTITY_INVALID'); if (!/^sha256:[0-9a-f]{64}$/.test(request.manifestDigest)) throw new Error('RUNNER_DISPOSITION_MANIFEST_INVALID'); }
function classify(error: unknown): string { const message = error instanceof Error ? error.message : 'LIFECYCLE_OPERATION_FAILED'; return message.replace(/(?:password|secret|token|api[_-]?key)\s*[=:]\s*\S+/gi, '[REDACTED]').slice(0, 240); }
function assertNever(value: never): never { throw new Error(`RUNNER_DISPOSITION_OUTCOME_INVALID:${String(value)}`); }