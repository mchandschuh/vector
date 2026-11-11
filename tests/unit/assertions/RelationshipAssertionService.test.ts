import { describe, expect, it } from 'vitest';
import { RelationshipAssertionService, AssertionContractError, AssertionNotFoundError, type AssertionRepository, type TransactionalAssertionRepository } from '../../../src/core/assertions/index.js';

const rows: any[] = [];
const repository = (): AssertionRepository => ({ create: async (value) => { rows.push(value); }, get: async (id) => rows.find((row) => row.assertionId === id) ?? null, list: async () => rows });
const service = () => new RelationshipAssertionService(repository(), { generate: () => 'assert_01' }, { now: () => '2026-08-03T00:00:00.000Z', nowDate: () => new Date('2026-08-03T00:00:00.000Z') });
const input = () => ({ namespace: 'work', predicate: 'supports', category: 'evidentiary' as const, source: { namespace: 'work', logicalId: 'run', recordId: 'rec_run', version: 1 }, target: { namespace: 'work', logicalId: 'requirement', recordId: 'rec_req', version: 2 }, definition: { kind: 'namespace-exact' as const, namespace: 'work', definitionLogicalId: 'def_supports', definitionVersion: 1, moduleId: 'demo', moduleVersion: '1.0.0' }, actor: { kind: 'service' as const, id: 'ci' } });
describe('RelationshipAssertionService', () => {
  it('creates an immutable active assertion and deterministic receipt', async () => { rows.length = 0; const result = await service().create(input()); expect(result.assertion).toMatchObject({ assertionId: 'assert_01', state: 'active', createdAt: '2026-08-03T00:00:00.000Z' }); expect(rows).toHaveLength(1); expect(await service().list()).toHaveLength(1); });
  it('rejects invalid exact provenance without persisting a candidate', async () => { rows.length = 0; await expect(service().create({ ...input(), confidence: 1.1, source: { ...input().source, recordId: '' } })).rejects.toBeInstanceOf(AssertionContractError); expect(rows).toHaveLength(0); });
  it('does not persist dry runs and distinguishes absent assertions', async () => { rows.length = 0; await service().create(input(), { dryRun: true }); expect(rows).toHaveLength(0); await expect(service().get('assert_missing')).rejects.toBeInstanceOf(AssertionNotFoundError); });
  it('uses only the supplied core transaction repository for compound writes', async () => {
    rows.length = 0; const writes: string[] = [];
    const transactional: TransactionalAssertionRepository = { ...repository(), createInTransaction: async (_tx, assertion) => { writes.push(assertion.assertionId); }, hasDuplicateInTransaction: async () => false };
    await service().createInTransaction({} as never, input(), transactional);
    expect(writes).toEqual(['assert_01']); expect(rows).toHaveLength(0);
  });
});