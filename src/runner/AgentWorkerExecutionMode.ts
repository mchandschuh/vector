export const AGENT_WORKER_EXECUTION_MODES = ['cline-compatibility', 'structured-completion'] as const;

export type AgentWorkerExecutionMode = (typeof AGENT_WORKER_EXECUTION_MODES)[number];

export interface AgentWorkerExecutionModeFactories<T> {
  readonly clineCompatibility: () => T;
  readonly structuredCompletion: () => T;
}

/**
 * Selects exactly one worker execution path. Compatibility mode is deliberately
 * explicit so tool-oriented Cline roles cannot be silently routed through the
 * structured provider adapter.
 */
export function selectAgentWorkerExecutionMode<T>(mode: AgentWorkerExecutionMode, factories: AgentWorkerExecutionModeFactories<T>): T {
  if (mode === 'cline-compatibility') return factories.clineCompatibility();
  if (mode === 'structured-completion') return factories.structuredCompletion();
  throw new Error('AGENT_WORKER_EXECUTION_MODE_INVALID');
}