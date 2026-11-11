import { describe, expect, it } from 'vitest';

import type { WorkflowConditionNotificationRepository, WorkflowProjectionRepository, WorkflowReadinessDecision, WorkflowReadinessFacade, WorkflowTarget, WorkflowTargetRegistration, WorkflowTargetRegistrationRepository } from '../../../src/core/workflow/contracts.js';
import { WorkflowReconciliationService } from '../../../src/core/workflow/WorkflowReconciliationService.js';

const digest = `sha256:${'a'.repeat(64)}` as const;
const target = (logicalId: string): WorkflowTarget => ({ providerId: 'example.ready', providerVersion: '1', target: { namespace: 'work', logicalId, recordId: `${logicalId}-v1`, version: 1 }, versionDigest: digest, repositoryScope: { repository: { namespace: 'work', logicalId: 'repository', recordId: 'repository-v1', version: 1 }, branch: 'main' } });
const decision = (value: WorkflowTarget): WorkflowReadinessDecision => ({ target: value, outcome: 'auto-dispatch', inputDigest: digest, policy: { id: 'policy', version: '1' }, evaluator: { id: 'evaluator', version: '1' }, reasons: [], schedulingHint: { priority: 1, tieBreaker: value.target.logicalId } });

describe('WorkflowReconciliationService', () => {
  it('evaluates registered exact targets in catalog order and delegates only the resulting decision to durable storage', async () => {
    const first = { ...target('alpha'), sourceIdempotencyKey: 'a', registeredAt: '2026-09-15T00:00:00.000Z' } satisfies WorkflowTargetRegistration;
    const second = { ...target('beta'), sourceIdempotencyKey: 'b', registeredAt: '2026-09-15T00:00:00.000Z' } satisfies WorkflowTargetRegistration;
    const evaluated: WorkflowTarget[] = []; const persisted: WorkflowReadinessDecision[] = [];
    const registrations: WorkflowTargetRegistrationRepository = { register: async () => { throw new Error('unused'); }, get: async () => null, list: async () => [first, second] };
    const readiness: WorkflowReadinessFacade = { evaluate: async (value) => { evaluated.push(value); return decision(value); }, findDirtyTargets: async () => [] };
    const projections = { reconcile: async (value: WorkflowReadinessDecision) => { persisted.push(value); return { projection: { ...value, projectionId: value.target.target.logicalId, projectedAt: '2026-09-15T00:00:00.000Z' }, queueEntry: value.target.target.logicalId === 'alpha' ? {} : undefined }; } } as unknown as WorkflowProjectionRepository;
    await expect(new WorkflowReconciliationService(registrations, readiness, projections).reconcileRegisteredTargets()).resolves.toEqual([{ target: 'example.ready:work:alpha:alpha-v1:1', queued: true }, { target: 'example.ready:work:beta:beta-v1:1', queued: false }]);
    expect(evaluated).toEqual([first, second]); expect(persisted.map((value) => value.target.target.logicalId)).toEqual(['alpha', 'beta']);
  });

  it('does not mutate durable projection state when the public readiness façade rejects', async () => {
    const registration = { ...target('blocked'), sourceIdempotencyKey: 'source', registeredAt: '2026-09-15T00:00:00.000Z' } satisfies WorkflowTargetRegistration;
    const registrations: WorkflowTargetRegistrationRepository = { register: async () => { throw new Error('unused'); }, get: async () => null, list: async () => [registration] };
    let reconciled = false;
    const projections = { reconcile: async () => { reconciled = true; throw new Error('unused'); } } as unknown as WorkflowProjectionRepository;
    await expect(new WorkflowReconciliationService(registrations, { evaluate: async () => { throw new Error('provider rejected'); }, findDirtyTargets: async () => [] }, projections).reconcileRegisteredTargets()).rejects.toThrow('provider rejected');
    expect(reconciled).toBe(false);
  });

  it('reconciles an explicit bounded batch with safe per-target receipts', async () => {
    const first = { ...target('alpha'), sourceIdempotencyKey: 'a', registeredAt: '2026-09-15T00:00:00.000Z' } satisfies WorkflowTargetRegistration;
    const second = { ...target('beta'), sourceIdempotencyKey: 'b', registeredAt: '2026-09-15T00:00:00.000Z' } satisfies WorkflowTargetRegistration;
    const registrations: WorkflowTargetRegistrationRepository = { register: async () => { throw new Error('unused'); }, get: async () => null, list: async () => [first, second] };
    const readiness: WorkflowReadinessFacade = { evaluate: async (value) => value.target.logicalId === 'alpha' ? decision(value) : { ...decision(value), outcome: 'blocked' as const, reasons: [{ code: 'NOT_READY', refs: [value.target] }] }, findDirtyTargets: async () => [] };
    const projections = { reconcile: async (value: WorkflowReadinessDecision) => ({ projection: { ...value, projectionId: value.target.target.logicalId, projectedAt: '2026-09-15T00:00:00.000Z' }, ...(value.outcome === 'auto-dispatch' ? { queueEntry: {} } : {}) }) } as unknown as WorkflowProjectionRepository;
    await expect(new WorkflowReconciliationService(registrations, readiness, projections).reconcileBatch({ maxTargets: 1, batchKey: 'batch-1' })).resolves.toMatchObject({ batchKey: 'batch-1', requestedMaxTargets: 1, processedTargets: 1, items: [{ status: 'queued', outcome: 'auto-dispatch' }] });
  });

  it('contains provider failure per target and validates batch bounds', async () => {
    const registrations: WorkflowTargetRegistrationRepository = { register: async () => { throw new Error('unused'); }, get: async () => null, list: async () => [{ ...target('alpha'), sourceIdempotencyKey: 'a', registeredAt: '2026-09-15T00:00:00.000Z' }] };
    const projections = { reconcile: vi.fn() } as unknown as WorkflowProjectionRepository;
    const service = new WorkflowReconciliationService(registrations, { evaluate: async () => { throw new Error('provider unavailable'); }, findDirtyTargets: async () => [] }, projections);
    await expect(service.reconcileBatch({ maxTargets: 1, batchKey: 'batch-fail' })).resolves.toMatchObject({ items: [{ status: 'failed' }] });
    await expect(service.reconcileBatch({ maxTargets: 0, batchKey: 'bad' })).rejects.toMatchObject({ reasonCode: 'WORKFLOW_RECONCILIATION_BATCH_INVALID' });
    expect(projections.reconcile).not.toHaveBeenCalled();
  });

  it('accepts an opaque condition notification for only provider-declared registered dependents', async () => {
    const source = { ...target('source'), sourceIdempotencyKey: 'source', registeredAt: '2026-09-15T00:00:00.000Z' } satisfies WorkflowTargetRegistration;
    const dependent = { ...target('dependent'), sourceIdempotencyKey: 'dependent', registeredAt: '2026-09-15T00:00:00.000Z' } satisfies WorkflowTargetRegistration;
    const marked: string[] = []; const recorded: any[] = [];
    const registrations: WorkflowTargetRegistrationRepository = { register: async () => { throw new Error('unused'); }, get: async (_provider, ref) => ref.logicalId === 'source' ? source : ref.logicalId === 'dependent' ? dependent : null, list: async () => [source, dependent] };
    const readiness: WorkflowReadinessFacade = { evaluate: async (value) => decision(value), findDirtyTargets: async () => [dependent.target, { ...dependent.target, logicalId: 'unregistered', recordId: 'unregistered-v1' }] };
    const projections = { markDirty: async (value: WorkflowTarget) => { marked.push(value.target.logicalId); return { target: value, reasonCode: 'CONDITION_SATISFIED', changedRefs: [value.target], markedAt: 'now' }; }, reconcile: vi.fn() } as unknown as WorkflowProjectionRepository;
    const notifications: WorkflowConditionNotificationRepository = { record: async (request) => { recorded.push(request); return { status: 'created', providerId: request.providerId, target: request.target, condition: request.condition, affectedTargets: request.affectedTargets, requestDigest: request.requestDigest, recordedAt: 'now' }; } };
    const service = new WorkflowReconciliationService(registrations, readiness, projections, notifications);
    const result = await service.acceptConditionSatisfied({ providerId: 'example.ready', target: source.target, condition: { conditionId: 'condition', conditionVersion: '1', conditionDigest: digest }, reasonCode: 'CONDITION_SATISFIED', changedRefs: [source.target], sourceAuthority: 'test', sourceIdempotencyKey: 'notification-1' });
    expect(result.affectedTargets).toEqual([dependent.target]); expect(marked).toEqual(['dependent']); expect(recorded).toHaveLength(1); expect(projections.reconcile).not.toHaveBeenCalled();
  });

  it('rejects condition notifications for unknown exact targets before provider or projection access', async () => {
    const readiness = { evaluate: vi.fn(), findDirtyTargets: vi.fn() } as unknown as WorkflowReadinessFacade;
    const projections = { markDirty: vi.fn(), reconcile: vi.fn() } as unknown as WorkflowProjectionRepository;
    const registrations: WorkflowTargetRegistrationRepository = { register: async () => { throw new Error('unused'); }, get: async () => null, list: async () => [] };
    const notifications: WorkflowConditionNotificationRepository = { record: vi.fn() } as unknown as WorkflowConditionNotificationRepository;
    await expect(new WorkflowReconciliationService(registrations, readiness, projections, notifications).acceptConditionSatisfied({ providerId: 'example.ready', target: target('missing').target, condition: { conditionId: 'condition', conditionVersion: '1', conditionDigest: digest }, reasonCode: 'CONDITION_SATISFIED', changedRefs: [target('missing').target], sourceAuthority: 'test', sourceIdempotencyKey: 'notification-1' })).rejects.toMatchObject({ reasonCode: 'WORKFLOW_CONDITION_TARGET_UNKNOWN' });
    expect(readiness.findDirtyTargets).not.toHaveBeenCalled(); expect(projections.markDirty).not.toHaveBeenCalled(); expect(notifications.record).not.toHaveBeenCalled();
  });
});
