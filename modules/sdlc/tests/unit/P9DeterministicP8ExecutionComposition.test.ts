import { describe, expect, it, vi } from 'vitest';

import { IndependentReviewDispatchService } from '../../src/IndependentReviewDispatchService.mjs';
import { RunnerObservationService } from '../../src/RunnerObservationService.ts';
import { ClineAdapter } from '../../../../src/runner/ClineAdapter.js';
import { PullWorker } from '../../../../src/runner/PullWorker.js';
import { WorkflowAttemptManifestService } from '../../../../src/core/workflow/WorkflowAttemptManifestService.js';
import { WorkflowLeaseService } from '../../../../src/core/workflow/WorkflowLeaseService.js';

const digest = `sha256:${'a'.repeat(64)}` as const;
const capability = Object.freeze({ attemptId: 'attempt-p979', leaseId: 'lease-p979', claimToken: 'token-p979', workerInstance: 'worker-p979', expiresAt: new Date(Date.now() + 60_000).toISOString() });
const target = Object.freeze({ providerId: 'sdlc.planned-commit', providerVersion: '1.0.0', target: { namespace: 'p979-test', logicalId: 'planned', recordId: 'planned-v1', version: 1 }, versionDigest: digest, repositoryScope: { repository: { namespace: 'p979-test', logicalId: 'repository', recordId: 'repository-v1', version: 1 }, branch: 'main' } });
const tool = Object.freeze({ operationId: 'sdlc.read@1', moduleId: 'sdlc', moduleVersion: '1.0.0', sourceIntegrity: digest, profileId: 'sdlc.implementor@1', profileDeclarationVersion: 1, requiredCapabilityIds: ['cap.read'], descriptorDigest: digest, description: 'Read bounded task context.', systemPromptFragment: 'Use only the bounded task context.', mutability: 'read-only' as const, requestSchemaVersion: '1', resultSchemaVersion: '1', requestSchemaTitle: 'Request', resultSchemaTitle: 'Result', maxInputBytes: 1024, maxOutputBytes: 2048 });
const claim = Object.freeze({ status: 'created' as const, attempt: { attemptId: capability.attemptId, workerInstance: capability.workerInstance, sourceIdempotencyKey: 'claim-p979', state: 'leased', claimedAt: new Date().toISOString(), target }, capability });

function manifest() {
  return new PullWorker({ claimOne: async () => claim } as any, new WorkflowAttemptManifestService(), async () => ({ registrationDigest: digest, profileId: 'sdlc.implementor@1', profileDeclarationVersion: 1, grantDigest: digest, context: { status: 'compiled' as const, redactions: ['SECRET_REDACTED'], omissions: [] }, tools: [tool] })).claimOne({ workerInstance: capability.workerInstance, registrationGeneration: 1, sourceIdempotencyKey: 'pull-p979' });
}

function runtime() {
  return { profileId: 'sdlc.implementor@1', declarationVersion: 1, roleId: 'sdlc.implementor', agentSettings: { systemPrompt: 'Literal bounded implementation policy.', modelChain: [{ provider: 'fake-provider', model: 'fake-model' }] }, apiKey: 'fake-key' } as any;
}

describe('P9-79 deterministic provider-free P8 execution composition', () => {
  it('connects exact claim provenance through manifest and restricted fake session without execution authority', async () => {
    const pinned = await manifest();
    const session = { sessionId: 'session-p979', start: vi.fn(async () => ({ finishReason: 'completed', finalContent: 'provider-free reference result' })), abort: vi.fn(async () => undefined), stop: vi.fn(async () => undefined), dispose: vi.fn(async () => undefined) };
    const adapter = new ClineAdapter({ heartbeat: vi.fn(async () => capability) } as any, { create: vi.fn(async () => session) } as any, Date.now, ((fn: () => void) => setTimeout(fn, 1)) as any, clearTimeout as any, () => undefined);
    const host = { listTools: () => [tool.operationId], callTool: vi.fn(async () => ({ observed: true })) };
    const result = await adapter.run(pinned!, runtime(), '## bounded context\nexact planned commit', host, 1_000);

    expect(pinned).toMatchObject({ attemptId: capability.attemptId, target, profileId: 'sdlc.implementor@1', context: { redactions: ['SECRET_REDACTED'] } });
    expect(JSON.stringify(pinned)).not.toContain('claimToken');
    expect(result).toMatchObject({ sessionId: 'session-p979', finishReason: 'completed', cleanedUp: true });
    expect(session.start).toHaveBeenCalledWith(expect.objectContaining({ interactive: false, config: expect.objectContaining({ providerId: 'fake-provider', modelId: 'fake-model', enableTools: false, enableSpawnAgent: false, disableMcpSettingsTools: true, enableAgentTeams: false }) }));
    expect(result).not.toHaveProperty('executionEvidence');
    expect(result).not.toHaveProperty('accepted');
  });

  it('requires host observation and preserves executed-not-recorded state on ingestion failure', async () => {
    const capture = { sequence: 1, oid: 'candidate-p979', changedPaths: ['index.js'], preOid: 'base', postOid: 'candidate-p979', commands: [{ command: { command: 'node', args: ['index.js'] }, startedAt: 'now', finishedAt: 'now', exitCode: 0, timedOut: false, outputDigest: digest }], eventsPath: '/tmp/p979-events' };
    const runner = { execute: vi.fn(async (_repository: string, _base: string, _implementor: unknown, sink: any) => { await sink({ workspace: '/tmp/p979-worktree', capture }); return capture; }) };
    const ingestion = { submit: vi.fn(async () => { throw new Error('ingestion unavailable'); }) };
    const service = new RunnerObservationService(runner as any, ingestion as any);
    await expect(service.execute({ repository: '/repo', baseOid: 'base', implementor: { run: vi.fn() }, capability, sourceIdempotencyKey: 'observe-p979', candidateSequence: 1, declaredCommand: { command: 'node', args: ['index.js'] }, repairBudget: 1 })).resolves.toMatchObject({ status: 'executed-not-recorded', errorCode: 'OBSERVATION_INGESTION_FAILED', capture });
    await expect(service.execute({ repository: '/repo', baseOid: 'base', implementor: { run: vi.fn() }, capability, sourceIdempotencyKey: 'agent-p979', candidateSequence: 2, declaredCommand: { command: 'node', args: ['index.js'] }, repairBudget: 1, agentClaim: { passed: true } })).rejects.toThrow('RUNNER_CAPTURE_REQUIRED');
    expect(ingestion.submit).toHaveBeenCalledTimes(1);
  });

  it('revalidates readiness before claim and rejects blocked current planned commits', async () => {
    const attempts = { claimNext: vi.fn(async (_request: unknown, revalidate: (entry: unknown) => Promise<boolean>) => { await revalidate({ projection: { target, inputDigest: digest } }); return null; }) };
    const readiness = { evaluate: vi.fn(async () => ({ outcome: 'blocked', target, inputDigest: digest })) };
    await expect(new WorkflowLeaseService(attempts as any, readiness as any).claimNext({ workerInstance: capability.workerInstance, registrationGeneration: 1, sourceIdempotencyKey: 'blocked-p979', leaseDurationMs: 60_000 } as any)).rejects.toThrow('WORKFLOW_CLAIM_REVALIDATION_REJECTED');
    expect(readiness.evaluate).toHaveBeenCalledOnce();
  });

  it('keeps independent review separate and rejects self-review or agent acceptance', async () => {
    const refs = ['repository', 'candidate', 'snapshot', 'run', 'result', 'context', 'implementor-profile', 'reviewer-profile'].map((logicalId) => ({ namespace: 'p979-test', logicalId, recordId: `${logicalId}-v1`, version: 1 }));
    const records = { get: vi.fn(async () => null), create: vi.fn(async ({ logicalId }: any) => ({ logicalId, recordId: `${logicalId}-v1`, version: 1 })) };
    const targets = { register: vi.fn(async () => ({ status: 'created' })) };
    const reconciliation = { reconcileBatch: vi.fn(async () => ({ items: [{ status: 'queued' }] })) };
    const service = new IndependentReviewDispatchService(records as any, targets as any, reconciliation as any);
    const input: any = { namespace: 'p979-test', branch: 'main', repository: refs[0], candidate: refs[1], snapshot: refs[2], run: refs[3], result: refs[4], context: refs[5], implementorProfile: refs[6], reviewerProfile: refs[7], implementorProfileId: 'implementor', reviewerProfileId: 'reviewer', reviewerProfileDeclarationVersion: 1, reviewerCapabilityIds: ['cap.review'], implementorWorker: 'worker-impl', implementorSession: 'session-impl', reviewerWorker: 'worker-review', reviewerSession: 'session-review' };
    await expect(service.dispatch(input)).resolves.toMatchObject({ status: 'created' });
    await expect(service.dispatch({ ...input, implementorWorker: 'worker-review' })).rejects.toThrow('SELF_REVIEW_FORBIDDEN');
    await expect(service.dispatch({ ...input, reviewerMayAccept: true })).rejects.toThrow('REVIEW_ACCEPTANCE_REQUIRES_HUMAN');
    expect(records.create).toHaveBeenCalledOnce();
    expect(targets.register).toHaveBeenCalledOnce();
  });
});