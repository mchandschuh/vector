import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NamespaceNotEmptyError, NamespaceNotFoundError, NamespaceService, ProtectedNamespaceError } from '../../../src/core/namespaces/NamespaceService.js';

describe('NamespaceService', () => {
  const execute = vi.fn();
  const query = vi.fn();
  let service: NamespaceService;

  beforeEach(() => {
    execute.mockReset().mockResolvedValue(1);
    query.mockReset();
    service = new NamespaceService({ execute, query, withTransaction: async (fn: never) => fn({ execute, query }) } as never);
  });

  it('creates idempotently then returns the persisted namespace', async () => {
    query.mockResolvedValueOnce([
      { name: 'project-alpha', description: 'Project Alpha', created_at: '2024-01-01T00:00:00.000Z' },
    ]);

    await expect(service.create(' project-alpha ', ' Project Alpha ')).resolves.toEqual({
      name: 'project-alpha',
      description: 'Project Alpha',
      createdAt: '2024-01-01T00:00:00.000Z',
    });
    expect(execute).toHaveBeenCalledWith(expect.stringContaining('ON CONFLICT (name) DO NOTHING'), [
      'project-alpha',
      'Project Alpha',
    ]);
  });

  it('gets and lists namespaces in database order', async () => {
    query
      .mockResolvedValueOnce([{ name: 'system', description: null, created_at: new Date('2024-01-01T00:00:00.000Z') }])
      .mockResolvedValueOnce([
        { name: 'alpha', description: null, created_at: '2024-01-01T00:00:00.000Z' },
        { name: 'system', description: 'Built-ins', created_at: '2024-01-02T00:00:00.000Z' },
      ]);

    await expect(service.get('system')).resolves.toEqual({
      name: 'system',
      createdAt: '2024-01-01T00:00:00.000Z',
    });
    await expect(service.list()).resolves.toEqual([
      { name: 'alpha', createdAt: '2024-01-01T00:00:00.000Z' },
      { name: 'system', description: 'Built-ins', createdAt: '2024-01-02T00:00:00.000Z' },
    ]);
    expect(query.mock.calls[1][0]).toContain('ORDER BY name');
  });

  it('checks existence using the namespace lookup', async () => {
    query.mockResolvedValueOnce([]).mockResolvedValueOnce([{ name: 'system', description: null, created_at: '2024-01-01T00:00:00.000Z' }]);

    await expect(service.exists('missing')).resolves.toBe(false);
    await expect(service.exists('system')).resolves.toBe(true);
  });

  it('rejects invalid names before issuing a write', async () => {
    await expect(service.create('not allowed')).rejects.toThrow('Namespace name must be');
    expect(execute).not.toHaveBeenCalled();
  });

  it('reports a failed insert lookup rather than returning unpersisted data', async () => {
    query.mockResolvedValueOnce([]);

    await expect(service.create('project-alpha')).rejects.toThrow("Namespace 'project-alpha' could not be created");
  });

  it('uses the canonical namespace-not-found error for required namespaces', async () => {
    query.mockResolvedValueOnce([]);

    await expect(service.require('missing')).rejects.toMatchObject({
      code: 'NAMESPACE_NOT_FOUND',
      namespace: 'missing',
      details: { namespace: 'missing' },
    } satisfies Partial<NamespaceNotFoundError>);
  });

  it('rejects deletion of the protected default namespace with or without force before issuing a write', async () => {
    for (const force of [false, true]) {
      await expect(service.delete(' default ', force)).rejects.toMatchObject({
        code: 'VALIDATION_FAILED',
        namespace: 'default',
        details: { namespace: 'default', protected: true },
      } satisfies Partial<ProtectedNamespaceError>);
    }
    expect(query).not.toHaveBeenCalled();
    expect(execute).not.toHaveBeenCalled();
  });

  it('protects populated namespaces unless deletion is explicitly forced', async () => {
    query.mockResolvedValueOnce([{ name: 'project-alpha' }]).mockResolvedValueOnce([{ logical_records: 2, relationships: 1, temporal_segments: 3, lifecycle_events: 4, unfinished_projection_work: 1, open_backfill_repairs: 1 }]);
    await expect(service.delete('project-alpha')).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
      details: {
        namespace: 'project-alpha',
        blockers: {
          logicalRecords: 2,
          relationships: 1,
          temporalSegments: 3,
          lifecycleEvents: 4,
          unfinishedProjectionWork: 1,
          openBackfillRepairs: 1,
        },
      },
    } satisfies Partial<NamespaceNotEmptyError>);
    expect(execute).not.toHaveBeenCalled();
  });

  it('deletes forced namespaces atomically after locking and checking contents', async () => {
    query.mockResolvedValueOnce([{ name: 'project-alpha' }]).mockResolvedValueOnce([{ logical_records: 1, relationships: 0, temporal_segments: 0, lifecycle_events: 0, unfinished_projection_work: 0, open_backfill_repairs: 0 }]);
    await expect(service.delete('project-alpha', true)).resolves.toBeUndefined();
    expect(execute).toHaveBeenCalledWith("SELECT set_config('vector.allow_temporal_purge', 'on', true)");
    expect(execute).toHaveBeenCalledWith('DELETE FROM record_version_temporal_revisions WHERE record_id IN (SELECT record_id FROM record_versions WHERE namespace = $1)', ['project-alpha']);
    expect(execute).toHaveBeenCalledWith('DELETE FROM temporal_relationship_segments WHERE namespace = $1', ['project-alpha']);
    expect(execute).toHaveBeenCalledWith('DELETE FROM temporal_relationship_revisions WHERE segment_id IN (SELECT segment_id FROM temporal_relationship_segments WHERE namespace = $1)', ['project-alpha']);
    expect(execute).toHaveBeenCalledWith('DELETE FROM namespaces WHERE name = $1', ['project-alpha']);
  });
});