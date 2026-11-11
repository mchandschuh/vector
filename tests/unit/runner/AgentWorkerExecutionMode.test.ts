import { describe, expect, it, vi } from 'vitest';
import { selectAgentWorkerExecutionMode } from '../../../src/runner/AgentWorkerExecutionMode.js';
import { createAgentWorkerRuntimeFactory, DEFAULT_AGENT_WORKER_EXECUTION_MODE, resolveAgentWorkerExecutionMode } from '../../../src/runner/AgentWorkerRuntimeFactory.js';
import type { AgentWorkerProcess } from '../../../src/runner/AgentWorkerProcess.js';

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

  it('constructs only the explicit compatibility runtime factory', async () => {
    const cline = {} as AgentWorkerProcess;
    const clineCompatibility = vi.fn(async () => cline);
    const structuredCompletion = vi.fn(async () => ({}) as AgentWorkerProcess);
    const factory = createAgentWorkerRuntimeFactory('cline-compatibility', { clineCompatibility, structuredCompletion });

    await expect(factory.create()).resolves.toBe(cline);
    expect(clineCompatibility).toHaveBeenCalledOnce();
    expect(structuredCompletion).not.toHaveBeenCalled();
  });

  it('does not silently fall back when structured completion is selected', async () => {
    const clineCompatibility = vi.fn(async () => ({}) as AgentWorkerProcess);
    const structuredCompletion = vi.fn(async () => { throw new Error('AGENT_WORKER_STRUCTURED_COMPLETION_RUNTIME_UNAVAILABLE'); });
    const factory = createAgentWorkerRuntimeFactory('structured-completion', { clineCompatibility, structuredCompletion });

    await expect(factory.create()).rejects.toThrow('AGENT_WORKER_STRUCTURED_COMPLETION_RUNTIME_UNAVAILABLE');
    expect(clineCompatibility).not.toHaveBeenCalled();
    expect(structuredCompletion).toHaveBeenCalledOnce();
  });

  it('defaults to compatibility mode and rejects unknown configuration', () => {
    expect(DEFAULT_AGENT_WORKER_EXECUTION_MODE).toBe('cline-compatibility');
    expect(resolveAgentWorkerExecutionMode()).toBe('cline-compatibility');
    expect(resolveAgentWorkerExecutionMode('structured-completion')).toBe('structured-completion');
    expect(() => resolveAgentWorkerExecutionMode('unknown')).toThrow('AGENT_WORKER_EXECUTION_MODE_INVALID');
  });
});
