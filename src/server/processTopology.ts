/**
 * The process boundary for the service-managed Vector runtime.
 *
 * This contract is deliberately transport- and storage-neutral. Later steps may
 * implement the singleton, client transport, and worker protocols without
 * changing which process is authoritative.
 */

export type VectorProcessRole =
  | 'vector-server'
  | 'vector-client'
  | 'vector-agent-worker'
  | 'vector-attempt-session';

export type VectorAuthority = 'authoritative' | 'non-authoritative' | 'ephemeral';

export interface VectorProcessTopology {
  readonly role: VectorProcessRole;
  readonly authority: VectorAuthority;
  readonly mayOwnTrustedRuntime: boolean;
  readonly mayOpenNormalDatabasePool: boolean;
  readonly mayLoadTrustedModules: boolean;
  readonly requiresLeaseFence: boolean;
  readonly parentRole?: VectorProcessRole;
}

export const VECTOR_PROCESS_TOPOLOGY: Readonly<Record<VectorProcessRole, VectorProcessTopology>> = Object.freeze({
  'vector-server': Object.freeze({
    role: 'vector-server',
    authority: 'authoritative',
    mayOwnTrustedRuntime: true,
    mayOpenNormalDatabasePool: true,
    mayLoadTrustedModules: true,
    requiresLeaseFence: false,
  }),
  'vector-client': Object.freeze({
    role: 'vector-client',
    authority: 'non-authoritative',
    mayOwnTrustedRuntime: false,
    mayOpenNormalDatabasePool: false,
    mayLoadTrustedModules: false,
    requiresLeaseFence: false,
  }),
  'vector-agent-worker': Object.freeze({
    role: 'vector-agent-worker',
    authority: 'non-authoritative',
    mayOwnTrustedRuntime: false,
    mayOpenNormalDatabasePool: false,
    mayLoadTrustedModules: false,
    requiresLeaseFence: true,
    parentRole: 'vector-server',
  }),
  'vector-attempt-session': Object.freeze({
    role: 'vector-attempt-session',
    authority: 'ephemeral',
    mayOwnTrustedRuntime: false,
    mayOpenNormalDatabasePool: false,
    mayLoadTrustedModules: false,
    requiresLeaseFence: true,
    parentRole: 'vector-agent-worker',
  }),
});

export function getVectorProcessTopology(role: VectorProcessRole): VectorProcessTopology {
  return VECTOR_PROCESS_TOPOLOGY[role];
}

/**
 * Normal operation must use the managed server. Local runtime startup is only
 * available when an operator explicitly selects maintenance or recovery mode.
 */
export type VectorRuntimeMode = 'managed-client' | 'local-maintenance' | 'local-recovery';

export function assertExplicitLocalRuntime(mode: VectorRuntimeMode, explicit: boolean): void {
  if ((mode === 'local-maintenance' || mode === 'local-recovery') && !explicit) {
    throw new Error('VECTOR_LOCAL_RUNTIME_MODE_MUST_BE_EXPLICIT');
  }
}