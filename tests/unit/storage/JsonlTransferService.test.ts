import { describe, expect, it, vi } from 'vitest';
import { JsonlTransferService, JSONL_TRANSFER_STORAGE_MIGRATIONS, TransferValidationError } from '../../../src/core/storage/JsonlTransferService.js';

describe('JsonlTransferService', () => {
  it('declares the shared transfer migration inventory including temporal transfer slices', () => {
    expect(JSONL_TRANSFER_STORAGE_MIGRATIONS.at(-1)).toBe('056_workflow_queue_without_repository_scope.sql');
    expect(JSONL_TRANSFER_STORAGE_MIGRATIONS).toContain('021_relationship_assertions.sql');
    expect(JSONL_TRANSFER_STORAGE_MIGRATIONS).toContain('027_temporal_jsonl_transfer.sql');
  });

  it('exports a deterministic typed JSONL document', async () => {
    const storage = {
      query: vi.fn()
        .mockResolvedValueOnce([{ row: { logicalId: 'b' } }, { row: { logicalId: 'a' } }])
        .mockResolvedValueOnce([]).mockResolvedValueOnce([]).mockResolvedValueOnce([]).mockResolvedValueOnce([{ row: { assertion_id: 'assert_b', evidence_refs: [] } }, { row: { assertion_id: 'assert_a', evidence_refs: [] } }]),
    };
    const service = new JsonlTransferService(storage as never);

    const result = await service.export({ namespace: 'work' });

    expect(result.lines.map((line) => JSON.parse(line))).toEqual([
      { format: 'vector.phase2.jsonl', kind: 'header', namespace: 'work', version: 2 },
      { kind: 'record', value: { logicalId: 'a' } },
      { kind: 'record', value: { logicalId: 'b' } },
      { kind: 'assertion', value: { assertion_id: 'assert_a', evidence_refs: [] } },
      { kind: 'assertion', value: { assertion_id: 'assert_b', evidence_refs: [] } },
    ]);
  });

  it('rejects malformed JSONL before beginning a transaction', async () => {
    const storage = { query: vi.fn(), execute: vi.fn(), withTransaction: vi.fn() };
    const service = new JsonlTransferService(storage as never);

    await expect(service.import({ lines: ['{bad'] })).rejects.toThrow(TransferValidationError);
    expect(storage.withTransaction).not.toHaveBeenCalled();
    expect(storage.execute).not.toHaveBeenCalled();
  });

  it('validates every source module before persisting imported state', async () => {
    const storage = { query: vi.fn().mockResolvedValue([]), execute: vi.fn(), withTransaction: vi.fn() };
    const service = new JsonlTransferService(storage as never);
    const lines = [
      JSON.stringify({ kind: 'header', format: 'vector.phase2.jsonl', version: 2, namespace: 'work' }),
      JSON.stringify({ kind: 'module', value: { namespace: 'work', module_id: 'sample', module_version: '1.0.0' } }),
    ];

    await expect(service.import({ lines })).rejects.toThrow('source/module is unavailable');
    expect(storage.withTransaction).not.toHaveBeenCalled();
  });

  it('performs writes only through one transaction after validation', async () => {
    const tx = { query: vi.fn().mockResolvedValue([{ name: 'work' }]), execute: vi.fn().mockResolvedValue(1) };
    const storage = { query: vi.fn(), execute: vi.fn(), withTransaction: vi.fn(async (fn) => fn(tx)) };
    const service = new JsonlTransferService(storage as never);
    const lines = [
      JSON.stringify({ kind: 'header', format: 'vector.phase2.jsonl', version: 2, namespace: 'work' }),
      JSON.stringify({ kind: 'record', value: { record_id: 'rec_1', logical_id: 'record_1', namespace: 'work', logical_type: 'note', record_kind: 'imported', version: 1, is_current: true, status: 'active', metadata: {}, tags: [], evidence_mode: 'none-explicit', embedding_state: 'pending', created_at: '2024-01-01T00:00:00Z', created_by: 'test' } }),
    ];

    await expect(service.import({ lines })).resolves.toMatchObject({ records: 1 });
    expect(storage.withTransaction).toHaveBeenCalledOnce();
    expect(tx.execute).toHaveBeenCalledWith(expect.stringContaining('INSERT INTO logical_records'), expect.any(Array));
    expect(tx.execute).toHaveBeenCalledWith(expect.stringContaining('INSERT INTO record_versions'), expect.any(Array));
  });

  it('rejects an assertion with an exact reference absent from the file before writes', async () => {
    const tx = { query: vi.fn().mockResolvedValue([{ name: 'work' }]), execute: vi.fn() };
    const storage = { query: vi.fn(), execute: vi.fn(), withTransaction: vi.fn(async (fn) => fn(tx)) };
    const lines = [
      JSON.stringify({ kind: 'header', format: 'vector.phase2.jsonl', version: 2, namespace: 'work' }),
      JSON.stringify({ kind: 'assertion', value: { assertion_id: 'assert_1', namespace: 'work', predicate: 'supports', category: 'evidentiary', source_record_id: 'missing', source_logical_id: 'source', target_record_id: 'missing', target_logical_id: 'target', definition_record_id: 'missing', definition_logical_id: 'definition', owner_module_id: 'core', owner_module_version: '1.0.0', evidence_refs: [] } }),
    ];
    await expect(new JsonlTransferService(storage as never).import({ lines })).rejects.toThrow("Assertion provenance 'source_record_id' references a record absent");
    expect(tx.execute).not.toHaveBeenCalled();
  });
});