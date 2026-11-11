import { describe, expect, it, vi } from 'vitest';
import { BoundedIntakeService } from '../../src/BoundedIntakeService.mjs';

const namespace = 'team';
const ref = (logicalId: string, logicalType: string, version = 1) => ({ namespace, logicalId, recordId: `${logicalId}-v${version}`, version, logicalType });
const input = () => ({ sourceIdempotencyKey: 'intake-1', correlationId: 'corr-1', command: { text: 'build a hello world app', source: { kind: 'human', id: 'human-1' } }, repository: ref('repo', 'repository'), product: ref('product', 'product'), scope: ref('scope', 'feature'), policy: ref('policy', 'execution-policy-profile'), requirement: ref('requirement', 'requirement'), testStrategy: ref('test', 'test-case'), acceptanceCriteria: [{ requirement: ref('requirement', 'requirement'), criterionId: 'AC-1', statement: 'The selected-language app prints Hello World.' }], branch: 'main' });

function records() {
  const values = new Map<string, any>([
    ['repo', ref('repo', 'repository')], ['product', ref('product', 'product')], ['scope', ref('scope', 'feature')], ['policy', ref('policy', 'execution-policy-profile')],
    ['requirement', { ...ref('requirement', 'requirement'), payload: { acceptanceCriteria: [{ id: 'AC-1', statement: 'The selected-language app prints Hello World.' }] } }], ['test', ref('test', 'test-case')],
  ]);
  return { get: vi.fn(async (logicalId: string) => values.get(logicalId) ?? (() => { throw new Error('missing'); })()), getHistory: vi.fn(async (logicalId: string) => { const value = values.get(logicalId); if (!value) throw new Error('missing'); return [value]; }) };
}

describe('P8-02 bounded intake', () => {
  it('persists exact human provenance through one generic plan and creates no workflow operation', async () => {
    const writes: any[] = []; const service = new BoundedIntakeService(records(), { execute: vi.fn(async (plan: any) => { writes.push(plan); return { operationReceipts: plan.operations.map((operation: any) => ({ ref: operation.ref, op: operation.op, resultId: `${operation.ref}-v1` })) }; }) });
    const result = await service.intake(input(), { namespace });
    expect(result).toMatchObject({ status: 'created', persisted: true });
    expect(writes[0].operations.map((operation: any) => operation.op)).toEqual(['create-record', 'create-record', 'create-record', 'create-relationship', 'create-relationship']);
    expect(writes[0].operations[0].input.payload.extensions['sdlc.phase8.intake'].rawCommand).toBe('build a hello world app');
    expect(writes[0].operations.some((operation: any) => /workflow|queue|attempt|target/i.test(operation.ref))).toBe(false);
  });

  it('replays canonically equivalent criterion ordering as unchanged', async () => {
    const store = records(); const execute = vi.fn(async () => ({ operationReceipts: [{ ref: 'command', resultId: 'command-v1' }] })); const service = new BoundedIntakeService(store, { execute });
    const first = await service.intake(input(), { namespace });
    store.get.mockResolvedValue({ logicalId: 'existing-command', namespace, currentRecordId: 'command-v1', currentVersion: 1, payload: { extensions: { 'sdlc.phase8.intake': { intakeDigest: first.intakeDigest, requirementRef: {}, workItemRef: {} } } } });
    const reordered = input(); reordered.acceptanceCriteria = [...reordered.acceptanceCriteria].reverse();
    await expect(service.intake(reordered, { namespace })).resolves.toMatchObject({ status: 'unchanged' });
  });

  it('replays presentation-only command whitespace and correlation changes without a second plan', async () => {
    const store = records();
    const execute = vi.fn(async (plan: any) => ({ operationReceipts: plan.operations.map((operation: any) => ({ ref: operation.ref, resultId: `${operation.ref}-v1` })) }));
    const service = new BoundedIntakeService(store, { execute });
    const first = await service.intake(input(), { namespace });
    const existing = { logicalId: 'existing-command', namespace, currentRecordId: 'command-v1', currentVersion: 1, payload: { extensions: { 'sdlc.phase8.intake': { intakeDigest: first.intakeDigest, requirementRef: {}, workItemRef: {} } } } };
    store.get.mockResolvedValue(existing);
    const presentationVariant = input();
    presentationVariant.command.text = '  build a hello world app  ';
    presentationVariant.correlationId = 'corr-2';
    await expect(service.intake(presentationVariant, { namespace })).resolves.toMatchObject({ status: 'unchanged', intakeDigest: first.intakeDigest });
    expect(execute).toHaveBeenCalledTimes(2);
  });

  it('rejects changed command meaning under the same source key without a second plan', async () => {
    const store = records();
    let fingerprint: string | undefined;
    const execute = vi.fn(async (plan: any) => {
      const nextFingerprint = plan.idempotency.canonicalPlanFingerprint;
      if (fingerprint && fingerprint !== nextFingerprint) throw Object.assign(new Error('conflict'), { code: 'MUTATION_PLAN_CONFLICT' });
      fingerprint = nextFingerprint;
      return { operationReceipts: plan.operations.map((operation: any) => ({ ref: operation.ref, resultId: `${operation.ref}-v1` })) };
    });
    const service = new BoundedIntakeService(store, { execute });
    const first = await service.intake(input(), { namespace });
    store.get.mockResolvedValue({ logicalId: 'existing-command', namespace, currentRecordId: 'command-v1', currentVersion: 1, payload: { extensions: { 'sdlc.phase8.intake': { intakeDigest: first.intakeDigest, requirementRef: {}, workItemRef: {} } } } });
    const changed = input();
    changed.command.text = 'build a different app';
    await expect(service.intake(changed, { namespace })).rejects.toMatchObject({ code: 'SDLC_INTAKE_IDEMPOTENCY_CONFLICT' });
    expect(execute).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['agent actor', () => ({ ...input(), command: { ...input().command, source: { kind: 'agent', id: 'agent-1' } } })],
    ['cross namespace', () => ({ ...input(), repository: { ...input().repository, namespace: 'other' } })],
    ['missing branch', () => ({ ...input(), branch: '' })],
    ['wrong criterion', () => ({ ...input(), acceptanceCriteria: [{ ...input().acceptanceCriteria[0], statement: 'different' }] })],
  ])('rejects %s without invoking the mutation plan', async (_label, makeInput) => {
    const execute = vi.fn(); const service = new BoundedIntakeService(records(), { execute });
    await expect(service.intake(makeInput(), { namespace })).rejects.toBeInstanceOf(Error);
    expect(execute).not.toHaveBeenCalled();
  });

  it('returns a dry-run plan without writing', async () => {
    const execute = vi.fn(); const service = new BoundedIntakeService(records(), { execute });
    await expect(service.intake(input(), { namespace, dryRun: true })).resolves.toMatchObject({ status: 'planned', persisted: false });
    expect(execute).not.toHaveBeenCalled();
  });
});
