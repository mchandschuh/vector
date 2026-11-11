import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../../../scripts/test/phase9_test_planner_live_test.js', import.meta.url), 'utf8');

describe('P9-76 live task contract forwarding', () => {
  it('accepts a caller-supplied transient task contract and forwards it to ClineAdapter', () => {
    expect(source).toContain('async run(transientPrompt = context.rendered)');
    expect(source).toContain('adapter.run(manifest, agentRuntime, transientPrompt, host, 60_000)');
    expect(source).toContain('const contextDigest = runtime.context.bundle?.inputDigest;');
    expect(source).toContain('contextDigest exactly ${contextDigest}');
    expect(source).not.toContain('runtime.context.inputDigest');
    expect(source).toContain('sourceMaterial');
  });

  it('proves the claimed provider session and validated proposal without coupling to a redundant read call', () => {
    expect(source).toContain("session.finishReason === 'completed' && session.cleanedUp && runtime.hostCalls.includes('sdlc.test-planner.propose@1')");
    expect(source).not.toContain("runtime.hostCalls.includes('sdlc.test-planner.read-bounded-context@1') && runtime.hostCalls.includes('sdlc.test-planner.propose@1')");
    expect(source).toContain("runtime.proposal?.status === 'valid'");
    expect(source).toContain("step('T1', 'verify generated PostgreSQL fixture absence after live success'");
  });
});