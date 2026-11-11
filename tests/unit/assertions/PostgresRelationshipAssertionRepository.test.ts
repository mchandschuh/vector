import { describe, expect, it } from 'vitest';
import { PostgresRelationshipAssertionRepository, type RelationshipAssertion } from '../../../src/core/assertions/index.js';
import type { StorageProviderTx } from '../../../src/core/contracts/StorageProvider.js';

const assertion = (): RelationshipAssertion => ({
  assertionId: 'assert_1', namespace: 'work', predicate: 'supports', category: 'evidentiary',
  source: { namespace: 'work', logicalId: 'run', recordId: 'rec_run', version: 1 }, target: { namespace: 'work', logicalId: 'req', recordId: 'rec_req', version: 1 },
  definition: { kind: 'namespace-exact', namespace: 'work', definitionLogicalId: 'def_supports', definitionVersion: 1, moduleId: 'core', moduleVersion: '1.0.0' },
  actor: { kind: 'service', id: 'ci' }, evidenceRefs: [{ namespace: 'work', logicalId: 'run', recordId: 'rec_run', version: 1 }], metadata: { source: 'test' }, state: 'active', createdAt: '2026-08-03T00:00:00.000Z',
});

describe('PostgresRelationshipAssertionRepository', () => {
  it('locks, checks duplicate state, then inserts the assertion and ordered evidence in the caller transaction', async () => {
    const queries: string[] = []; const statements: string[] = [];
    const tx: StorageProviderTx = {
      query: async <T>(sql: string): Promise<T[]> => { queries.push(sql); return (sql.includes('SELECT record_id') ? [{ record_id: 'rec_def' }] : sql.includes('SELECT payload') ? [{ payload: { carryPolicy: 'never' } }] : sql.includes('MAX(source_sequence)') ? [{ source_sequence: '1' }] : []) as T[]; },
      execute: async (sql: string): Promise<number> => { statements.push(sql); return 1; },
    };
    const repository = new PostgresRelationshipAssertionRepository({ withTransaction: async (work) => work(tx), query: tx.query });
    await repository.createInTransaction(tx, assertion());
    expect(queries[0]).toContain('pg_advisory_xact_lock');
    expect(queries[1]).toContain('FROM relationship_assertions');
    expect(statements[0]).toContain('INSERT INTO relationship_assertions');
    expect(statements[1]).toContain('INSERT INTO assertion_evidence_refs');
    expect(statements[2]).toContain('INSERT INTO temporal_relationship_segments');
    expect(statements[3]).toContain('INSERT INTO temporal_relationship_revisions');
    expect(statements[4]).toContain('INSERT INTO relationship_lifecycle_events');
  });

  it('does not write when the caller-owned transaction observes an exact duplicate', async () => {
    const tx: StorageProviderTx = {
      query: async <T>(sql: string): Promise<T[]> => (sql.includes('relationship_assertions') ? [{ assertion_id: 'existing' }] : sql.includes('assertion_evidence_refs') ? [{ evidence_namespace: 'work', evidence_logical_id: 'run', evidence_record_id: 'rec_run', ordinal: 0 }] : []) as T[],
      execute: async (): Promise<number> => 1,
    };
    const repository = new PostgresRelationshipAssertionRepository({ withTransaction: async (work) => work(tx), query: tx.query });
    await expect(repository.createInTransaction(tx, assertion())).rejects.toThrow('identical assertion');
  });

  it('notifies the generic observer only after assertion and temporal writes in the caller transaction', async () => {
    const operations: string[] = [];
    const tx: StorageProviderTx = {
      query: async <T>(sql: string): Promise<T[]> => (sql.includes('SELECT record_id') ? [{ record_id: 'rec_def' }] : sql.includes('SELECT payload') ? [{ payload: { carryPolicy: 'never' } }] : sql.includes('MAX(source_sequence)') ? [{ source_sequence: '1' }] : []) as T[],
      execute: async (sql: string): Promise<number> => { operations.push(sql); return 1; },
    };
    const observer = { afterCreateInTransaction: async (receivedTx: StorageProviderTx) => { expect(receivedTx).toBe(tx); operations.push('observer'); } };
    await new PostgresRelationshipAssertionRepository({ withTransaction: async (work) => work(tx), query: tx.query }, observer).createInTransaction(tx, assertion());
    expect(operations.at(-1)).toBe('observer');
    expect(operations.slice(0, -1)).toEqual(expect.arrayContaining([expect.stringContaining('INSERT INTO relationship_assertions'), expect.stringContaining('INSERT INTO relationship_lifecycle_events')]));
  });
});