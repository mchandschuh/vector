import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const owner = readFileSync(new URL('../../../scripts/test/phase9_requirement_author_live_test.js', import.meta.url), 'utf8');
const runtime = readFileSync(new URL('../../../scripts/test/requirement_author_live_runtime.mjs', import.meta.url), 'utf8');

describe('P9 requirement-author live prompt boundary', () => {
  it('uses a compact transient task and retains read/propose host proof', () => {
    expect(owner).toContain('const liveTask =');
    expect(owner).toContain('JSON.stringify(runtime.refs.product)');
    expect(owner).toContain('JSON.stringify([runtime.refs.requirement])');
    expect(owner).toContain('const session = await runtime.run(liveTask);');
    expect(owner).not.toContain('const session = await runtime.run();');
    expect(owner).toContain("runtime.hostCalls.includes('sdlc.requirement-author.read-bounded-context@1')");
    expect(owner).toContain("runtime.hostCalls.includes('sdlc.requirement-author.propose@1')");
    expect(runtime).toContain('async run(prompt = context.rendered)');
  });
});