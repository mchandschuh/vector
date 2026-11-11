import { describe, expect, it } from 'vitest';
import {
  CrossNamespaceAssertionCoordinator,
  CrossNamespaceAssertionRejectedError,
  CrossNamespaceEndpointError,
  type AssertionInput,
  type CrossNamespaceAuthorizationPolicy,
  type QualifiedLogicalRef,
  type RelationshipDefinitionResolver,
  type TransactionalAssertionRepository,
} from '../../../src/core/contracts/index.js';

const record = (namespace: string, logicalId: string) => ({
  recordId: `rec_${logicalId}`, logicalId, namespace, logicalType: 'thing', recordKind: 'user' as const,
  version: 1, isCurrent: true, status: 'active' as const, metadata: {}, tags: [], schemaResolution: 'none' as const,
  embeddingState: 'pending' as const, createdAt: '2026-09-10T00:00:00.000Z', createdBy: 'test',
});

function storage(records: Record<string, ReturnType<typeof record>>, calls: string[]) {
  const tx = {
    query: async (sql: string, params?: unknown[]) => {
      calls.push(sql.includes('pg_advisory_xact_lock') ? `lock:${(params as unknown[])[0]}` : sql);
      if (sql.includes('FROM record_versions') || sql.includes('logical_records')) {
        const [namespace, logicalId] = params as [string, string];
        const found = records[`${namespace}/${logicalId}`];
        return found ? [rowFor(found)] : [];
      }
      return [];
    },
    execute: async () => 1,
  };
  return { withTransaction: async (work: (tx: unknown) => Promise<unknown>) => work(tx) };
}
function rowFor(value: ReturnType<typeof record>) {
  return { record_id: value.recordId, logical_id: value.logicalId, namespace: value.namespace, logical_type: value.logicalType, record_kind: value.recordKind, version: value.version, is_current: value.isCurrent, status: value.status, title: null, summary: null, content: null, payload: null, metadata: value.metadata, tags: value.tags, schema_logical_id: null, schema_record_id: null, schema_version: null, schema_namespace: null, schema_resolution: value.schemaResolution, change_reason: null, embedding_state: value.embeddingState, embedded_at: null, created_at: value.createdAt, created_by: value.createdBy, previous_version_id: null };
}

const allowPolicy: CrossNamespaceAuthorizationPolicy = { canCreate: async () => ({ allowed: true }), canTraverse: async () => ({ allowed: true }) };
const denyPolicy: CrossNamespaceAuthorizationPolicy = { canCreate: async () => ({ allowed: false, reasonCode: 'DENY', message: 'no' }), canTraverse: async () => ({ allowed: false }) };
function definitions(crossNamespace: 'allow' | 'deny' | 'inherit'): RelationshipDefinitionResolver {
  return {
    resolve: async () => ({ definition: { logicalId: 'def_x', predicate: 'consumes', category: 'logical', ownerModuleId: 'audit-alpha', ownerModuleVersion: '1.0.0', storageMode: 'asserted', crossNamespace }, source: { kind: 'namespace-exact', namespace: 'alpha', definitionLogicalId: 'def_x', definitionVersion: 1, moduleId: 'audit-alpha', moduleVersion: '1.0.0' }, resolutionTrace: [] }),
    invalidate: () => undefined,
  };
}
function repository(writes: AssertionInput[]): TransactionalAssertionRepository {
  return {
    create: async () => undefined, get: async () => null, list: async () => [],
    createInTransaction: async (_tx, assertion) => { writes.push(assertion); },
    hasDuplicateInTransaction: async () => false,
  };
}
const actor = { kind: 'service' as const, id: 'test' };
const clock = { now: () => '2026-09-10T00:00:00.000Z', nowDate: () => new Date('2026-09-10T00:00:00.000Z') };

describe('CrossNamespaceAssertionCoordinator', () => {
  it('rejects a bare local ID as an endpoint before any lock or transaction', async () => {
    const calls: string[] = [];
    const coordinator = new CrossNamespaceAssertionCoordinator(storage({}, calls) as never, { generate: () => 'assert_1' }, clock, allowPolicy, definitions('allow'), repository([]));
    await expect(coordinator.create({ predicate: 'consumes', category: 'logical', source: 'bare-id', target: { namespace: 'beta', logicalId: 'b' }, actor })).rejects.toBeInstanceOf(CrossNamespaceEndpointError);
    expect(calls).toEqual([]);
  });

  it('rejects a same-namespace pair without acquiring any lock', async () => {
    const calls: string[] = [];
    const coordinator = new CrossNamespaceAssertionCoordinator(storage({}, calls) as never, { generate: () => 'assert_1' }, clock, allowPolicy, definitions('allow'), repository([]));
    const source: QualifiedLogicalRef = { namespace: 'alpha', logicalId: 'a' };
    await expect(coordinator.create({ predicate: 'consumes', category: 'logical', source, target: { namespace: 'alpha', logicalId: 'b' }, actor })).rejects.toBeInstanceOf(CrossNamespaceAssertionRejectedError);
    expect(calls).toEqual([]);
  });

  it('acquires namespace locks in ascending order regardless of source/target call order', async () => {
    const records = { 'beta/b': record('beta', 'b'), 'alpha/a': record('alpha', 'a') };
    const forward: string[] = []; const reverse: string[] = [];
    const forwardCoordinator = new CrossNamespaceAssertionCoordinator(storage(records, forward) as never, { generate: () => 'assert_1' }, clock, denyPolicy, definitions('allow'), repository([]));
    const reverseCoordinator = new CrossNamespaceAssertionCoordinator(storage(records, reverse) as never, { generate: () => 'assert_1' }, clock, denyPolicy, definitions('allow'), repository([]));
    await expect(forwardCoordinator.create({ predicate: 'consumes', category: 'logical', source: { namespace: 'beta', logicalId: 'b' }, target: { namespace: 'alpha', logicalId: 'a' }, actor })).rejects.toBeInstanceOf(CrossNamespaceAssertionRejectedError);
    await expect(reverseCoordinator.create({ predicate: 'consumes', category: 'logical', source: { namespace: 'alpha', logicalId: 'a' }, target: { namespace: 'beta', logicalId: 'b' }, actor })).rejects.toBeInstanceOf(CrossNamespaceAssertionRejectedError);
    const lockOrder = (entries: string[]) => entries.filter((entry) => entry.startsWith('lock:'));
    expect(lockOrder(forward)).toEqual(['lock:cross-namespace-assertion:alpha', 'lock:cross-namespace-assertion:beta']);
    expect(lockOrder(reverse)).toEqual(['lock:cross-namespace-assertion:alpha', 'lock:cross-namespace-assertion:beta']);
  });

  it('rejects on policy denial before resolving the definition or writing any assertion', async () => {
    const records = { 'alpha/a': record('alpha', 'a'), 'beta/b': record('beta', 'b') };
    const calls: string[] = []; const writes: AssertionInput[] = [];
    let definitionResolved = false;
    const trackedDefinitions: RelationshipDefinitionResolver = { resolve: async (input) => { definitionResolved = true; return definitions('allow').resolve(input); }, invalidate: () => undefined };
    const coordinator = new CrossNamespaceAssertionCoordinator(storage(records, calls) as never, { generate: () => 'assert_1' }, clock, denyPolicy, trackedDefinitions, repository(writes));
    await expect(coordinator.create({ predicate: 'consumes', category: 'logical', source: { namespace: 'alpha', logicalId: 'a' }, target: { namespace: 'beta', logicalId: 'b' }, actor })).rejects.toMatchObject({ details: { reasonCode: 'CROSS_NAMESPACE_POLICY_DENIED' } });
    expect(definitionResolved).toBe(false);
    expect(writes).toEqual([]);
  });

  it('rejects when the governing definition does not declare crossNamespace: allow', async () => {
    const records = { 'alpha/a': record('alpha', 'a'), 'beta/b': record('beta', 'b') };
    const calls: string[] = []; const writes: AssertionInput[] = [];
    const coordinator = new CrossNamespaceAssertionCoordinator(storage(records, calls) as never, { generate: () => 'assert_1' }, clock, allowPolicy, definitions('deny'), repository(writes));
    await expect(coordinator.create({ predicate: 'consumes', category: 'logical', source: { namespace: 'alpha', logicalId: 'a' }, target: { namespace: 'beta', logicalId: 'b' }, actor })).rejects.toMatchObject({ details: { reasonCode: 'DEFINITION_DENIES_CROSS_NAMESPACE' } });
    expect(writes).toEqual([]);
  });

  it('writes exactly one cross-namespace assertion when both gates permit the pair', async () => {
    const records = { 'alpha/a': record('alpha', 'a'), 'beta/b': record('beta', 'b') };
    const calls: string[] = []; const writes: AssertionInput[] = [];
    const coordinator = new CrossNamespaceAssertionCoordinator(storage(records, calls) as never, { generate: () => 'assert_1' }, clock, allowPolicy, definitions('allow'), repository(writes));
    const result = await coordinator.create({ predicate: 'consumes', category: 'logical', source: { namespace: 'alpha', logicalId: 'a' }, target: { namespace: 'beta', logicalId: 'b' }, actor });
    expect(result.assertion.assertionId).toBe('assert_1');
    expect(writes).toHaveLength(1);
    expect(writes[0]).toMatchObject({ namespace: 'alpha', crossNamespace: true, source: { namespace: 'alpha' }, target: { namespace: 'beta' } });
  });
});
