import { describe, expect, it, vi } from 'vitest';
import { selectAgentWorkerExecutionMode } from '../../../src/runner/AgentWorkerExecutionMode.js';

describe('selectAgentWorkerExecutionMode', () => {
  it('selects only the explicit Cline compatibility factory', () => {
    const clineCompatibility = vi.fn(() => 'cline');
    const structuredCompletion = vi.fn(() => 'structured');

    expect(selectAgentWorkerExecutionMode('cline-compatibility', { clineCompatibility, structuredCompletion })).toBe('cline');
    expect(clineCompatibility).toHaveBeenCalledOnce();
    expect(structuredCompletion).not.toHaveBeenCalled();
  });

  it('selects structured completion and rejects an invalid mode', () => {
    const clineCompatibility = vi.fn(() => 'cline');
    const structuredCompletion = vi.fn(() => 'structured');
    const factories = { clineCompatibility, structuredCompletion };

    expect(selectAgentWorkerExecutionMode('structured-completion', factories)).toBe('structured');
    expect(structuredCompletion).toHaveBeenCalledOnce();
    expect(() => selectAgentWorkerExecutionMode('invalid' as never, factories)).toThrow('AGENT_WORKER_EXECUTION_MODE_INVALID');
  });
});