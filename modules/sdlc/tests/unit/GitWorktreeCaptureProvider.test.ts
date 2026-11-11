import { mkdtemp, mkdir, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { GitWorktreeCaptureProvider, redactRemote, type GitCommandRunner } from '../../src/GitWorktreeCaptureProvider.js';

const runner = (responses: Record<string, string>): GitCommandRunner => ({ run: async (args) => responses[args.join(' ')] ?? '' });
describe('SDLC Git worktree capture provider', () => {
  it('uses argument vectors, bounds capture to a trusted root, and redacts credentialed remotes', async () => {
    const root = await mkdtemp(join(tmpdir(), 'vector-capture-')); const repo = join(root, 'repo'); await mkdir(repo);
    const provider = new GitWorktreeCaptureProvider(root, runner({ 'rev-parse --show-toplevel': `${repo}\n`, 'rev-parse HEAD': 'a'.repeat(40), 'rev-parse HEAD^{tree}': 'b'.repeat(40), 'write-tree': 'c'.repeat(40), 'diff --binary HEAD --': 'diff --git a/a b/a\n', 'remote -v': 'origin https://alice:secret@example.test/repo.git (fetch)\n' }));
    await expect(provider.capture(repo)).resolves.toMatchObject({ repositoryRoot: repo, dirty: true, remotes: ['origin https://[REDACTED]@example.test/repo.git (fetch)'] });
    await expect(provider.capture(tmpdir())).rejects.toThrow('escapes the trusted repository root');
  });
  it('rejects escaping symlinks and normalizes redacted diagnostics', async () => {
    const root = await mkdtemp(join(tmpdir(), 'vector-capture-')); const repo = join(root, 'repo'); const outside = join(root, '..', 'outside.txt'); await mkdir(repo); await writeFile(outside, 'secret'); await symlink(outside, join(repo, 'escape'));
    const provider = new GitWorktreeCaptureProvider(root, runner({}));
    await expect(provider.assertSafeRelativePath(repo, 'escape')).rejects.toThrow('escapes the trusted repository root');
    expect(redactRemote('https://token@example.test/a')).toBe('https://[REDACTED]@example.test/a');
  });
});