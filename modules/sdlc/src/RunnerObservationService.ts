import type { CandidateCapture, IsolatedRunner, RunnerCommand, RunnerImplementor } from './IsolatedRunner.js';
import type { RunnerIngestionCoordinator } from './RunnerIngestionCoordinator.js';

export interface RunnerObservationRequest {
  readonly repository: string;
  readonly baseOid: string;
  readonly implementor: RunnerImplementor;
  readonly capability: unknown;
  readonly sourceIdempotencyKey: string;
  readonly candidateSequence: number;
  readonly declaredCommand: RunnerCommand;
  readonly repairBudget: number;
  readonly agentClaim?: unknown;
}

export interface RunnerObservedCandidate {
  readonly status: 'ingested';
  readonly capture: CandidateCapture;
  readonly candidate: unknown;
}

export interface RunnerExecutedNotRecorded {
  readonly status: 'executed-not-recorded';
  readonly capture?: CandidateCapture;
  readonly errorCode: 'OBSERVATION_INGESTION_FAILED' | 'OBSERVATION_CAPTURE_FAILED';
}

export type RunnerObservationResult = RunnerObservedCandidate | RunnerExecutedNotRecorded;

/**
 * Host-only composition boundary for one isolated implementor observation.
 *
 * This class deliberately has no Workflow lifecycle operations.  Candidate and
 * Phase 02 receipts are created only by the injected ingestion coordinator; an
 * ingestion failure is handed to the later disposition owner as an
 * executed-not-recorded result rather than being replayed here.
 */
export class RunnerObservationService {
  constructor(
    private readonly runner: Pick<IsolatedRunner, 'execute'>,
    private readonly ingestion: Pick<RunnerIngestionCoordinator, 'submit'>,
  ) {}

  async execute(request: RunnerObservationRequest): Promise<RunnerObservationResult> {
    validateRequest(request);
    if (request.agentClaim !== undefined) throw new Error('RUNNER_CAPTURE_REQUIRED');

    let capture: CandidateCapture | undefined;
    let candidate: unknown;
    let ingestionError = false;
    let captureError = false;

    try {
      const observed = await this.runner.execute(request.repository, request.baseOid, request.implementor, async (value) => {
        capture = value.capture;
        const command = selectDeclaredCommand(value.capture, request.declaredCommand);
        try {
          candidate = await this.ingestion.submit({
            capability: request.capability,
            sourceIdempotencyKey: request.sourceIdempotencyKey,
            candidateSequence: request.candidateSequence,
            repository: request.repository,
            candidateOid: value.capture.oid,
            worktree: value.workspace,
            command: {
              name: command.command.command,
              exitCode: command.exitCode,
              output: command.outputDigest,
            },
            repairBudget: request.repairBudget,
          });
        } catch {
          ingestionError = true;
        }
      });
      capture ??= observed;
    } catch {
      captureError = true;
    }

    if (ingestionError) return { status: 'executed-not-recorded', capture, errorCode: 'OBSERVATION_INGESTION_FAILED' };
    if (captureError || !capture) return { status: 'executed-not-recorded', capture, errorCode: 'OBSERVATION_CAPTURE_FAILED' };
    if (candidate === undefined) return { status: 'executed-not-recorded', capture, errorCode: 'OBSERVATION_INGESTION_FAILED' };
    return Object.freeze({ status: 'ingested', capture, candidate });
  }
}

function validateRequest(request: RunnerObservationRequest): void {
  if (!request.repository.trim() || !request.baseOid.trim() || !request.sourceIdempotencyKey.trim()) throw new Error('RUNNER_OBSERVATION_INPUT_INVALID');
  if (!Number.isInteger(request.candidateSequence) || request.candidateSequence < 1) throw new Error('RUNNER_OBSERVATION_SEQUENCE_INVALID');
  if (!Number.isInteger(request.repairBudget) || request.repairBudget < 0) throw new Error('RUNNER_OBSERVATION_REPAIR_BUDGET_INVALID');
  if (!request.declaredCommand.command.trim()) throw new Error('RUNNER_OBSERVATION_COMMAND_INVALID');
}

function selectDeclaredCommand(capture: CandidateCapture, declared: RunnerCommand): CandidateCapture['commands'][number] {
  const matches = capture.commands.filter((command) => command.command.command === declared.command && sameArgs(command.command.args, declared.args));
  if (matches.length !== 1) throw new Error('RUNNER_DECLARED_COMMAND_NOT_OBSERVED');
  return matches[0];
}

function sameArgs(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}