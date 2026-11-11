import { describe, expect, it } from 'vitest';
import {
  VECTOR_PROCESS_TOPOLOGY,
  assertExplicitLocalRuntime,
  getVectorProcessTopology,
} from '../../../src/server/processTopology.js';

describe('Vector process topology', () => {
  it('gives trusted runtime and normal database authority only to vector-server', () => {
    const server = getVectorProcessTopology('vector-server');
    expect(server.authority).toBe('authoritative');
    expect(server.mayOwnTrustedRuntime).toBe(true);
    expect(server.mayOpenNormalDatabasePool).toBe(true);
    expect(server.mayLoadTrustedModules).toBe(true);

    for (const role of ['vector-client', 'vector-agent-worker', 'vector-attempt-session'] as const) {
      const process = getVectorProcessTopology(role);
      expect(process.mayOwnTrustedRuntime).toBe(false);
      expect(process.mayOpenNormalDatabasePool).toBe(false);
      expect(process.mayLoadTrustedModules).toBe(false);
    }
  });

  it('keeps clients disposable and workers lease-fenced and replaceable', () => {
    expect(VECTOR_PROCESS_TOPOLOGY['vector-client']).toMatchObject({
      authority: 'non-authoritative',
      requiresLeaseFence: false,
    });
    expect(VECTOR_PROCESS_TOPOLOGY['vector-agent-worker']).toMatchObject({
      authority: 'non-authoritative',
      requiresLeaseFence: true,
      parentRole: 'vector-server',
    });
    expect(VECTOR_PROCESS_TOPOLOGY['vector-attempt-session']).toMatchObject({
      authority: 'ephemeral',
      requiresLeaseFence: true,
      parentRole: 'vector-agent-worker',
    });
  });

  it('rejects silent local maintenance or recovery fallback', () => {
    expect(() => assertExplicitLocalRuntime('managed-client', false)).not.toThrow();
    expect(() => assertExplicitLocalRuntime('local-maintenance', true)).not.toThrow();
    expect(() => assertExplicitLocalRuntime('local-recovery', true)).not.toThrow();
    expect(() => assertExplicitLocalRuntime('local-maintenance', false)).toThrow('VECTOR_LOCAL_RUNTIME_MODE_MUST_BE_EXPLICIT');
    expect(() => assertExplicitLocalRuntime('local-recovery', false)).toThrow('VECTOR_LOCAL_RUNTIME_MODE_MUST_BE_EXPLICIT');
  });
});