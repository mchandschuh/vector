import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { realpath, lstat } from 'node:fs/promises';
import { relative, resolve, sep } from 'node:path';
import { promisify } from 'node:util';
import { childProcessEnvironment } from './processEnvironment.js';

const execFileAsync = promisify(execFile);
export interface GitCommandRunner { run(args: readonly string[], cwd: string): Promise<string>; }
export interface GitCapture { repositoryRoot: string; baseCommitOid: string; committedTreeOid: string; indexTreeOid: string; trackedPatchDigest: string; dirty: boolean; remotes: readonly string[]; }

export class GitWorktreeCaptureProvider {
  constructor(private readonly trustedRoot: string, private readonly runner: GitCommandRunner = new BoundedGitRunner()) {}

  async capture(worktree: string): Promise<GitCapture> {
    const trustedRoot = await realpath(this.trustedRoot); const requested = await realpath(worktree);
    assertContained(trustedRoot, requested);
    const repositoryRoot = await this.git(['rev-parse', '--show-toplevel'], requested);
    assertContained(trustedRoot, repositoryRoot);
    const [baseCommitOid, committedTreeOid, indexTreeOid, trackedPatch, remotes] = await Promise.all([
      this.git(['rev-parse', 'HEAD'], repositoryRoot), this.git(['rev-parse', 'HEAD^{tree}'], repositoryRoot), this.git(['write-tree'], repositoryRoot),
      this.git(['diff', '--binary', 'HEAD', '--'], repositoryRoot), this.git(['remote', '-v'], repositoryRoot),
    ]);
    return { repositoryRoot, baseCommitOid, committedTreeOid, indexTreeOid, trackedPatchDigest: digest(trackedPatch), dirty: Boolean(trackedPatch), remotes: remotes.split('\n').filter(Boolean).map(redactRemote) };
  }

  async assertSafeRelativePath(repositoryRoot: string, candidate: string): Promise<string> {
    if (candidate.includes('\0')) throw new Error('Capture path contains a NUL byte.');
    const root = await realpath(repositoryRoot); const absolute = resolve(root, candidate); assertContained(root, absolute);
    const stat = await lstat(absolute);
    if (stat.isSymbolicLink()) { const target = await realpath(absolute); assertContained(root, target); }
    return absolute;
  }

  private async git(args: readonly string[], cwd: string): Promise<string> { return (await this.runner.run(args, cwd)).trim(); }
}

export class BoundedGitRunner implements GitCommandRunner {
  async run(args: readonly string[], cwd: string): Promise<string> {
    const { stdout } = await execFileAsync('git', [...args], { cwd, encoding: 'utf8', timeout: 10_000, maxBuffer: 1024 * 1024, windowsHide: true, env: childProcessEnvironment() });
    return stdout;
  }
}

export function redactRemote(value: string): string { return value.replace(/:\/\/[^\s/@]+@/gu, '://[REDACTED]@'); }
export function assertContained(root: string, candidate: string): void { const path = relative(root, candidate); if (path === '..' || path.startsWith(`..${sep}`) || (path !== '' && resolve(root, path) !== candidate)) throw new Error('Capture path escapes the trusted repository root.'); }
function digest(value: string): string { return createHash('sha256').update(value, 'utf8').digest('hex'); }