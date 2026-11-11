import { spawnSync } from 'node:child_process';

function assert(condition, message) {
  if (!condition) throw new Error(`StepBranchWorkspace: ${message}`);
}

function branchSegment(value, name) {
  assert(typeof value === 'string' && value, `${name} must be a non-empty string.`);
  assert(/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(value) && !value.includes('..'), `${name} is not safe for a branch name.`);
  return value;
}

function runGit(root, args, { allowFailure = false } = {}) {
  const result = spawnSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, GIT_PAGER: 'cat', PAGER: 'cat', LESS: 'FRX' },
  });
  if (result.error) throw new Error(`git ${args.join(' ')} could not start: ${result.error.message}`);
  if (result.status !== 0 && !allowFailure) {
    const detail = `${result.stderr ?? ''}${result.stdout ?? ''}`.trim();
    throw new Error(`git ${args.join(' ')} failed${detail ? `: ${detail}` : ''}`);
  }
  return { status: result.status, stdout: result.stdout ?? '', stderr: result.stderr ?? '' };
}

/**
 * Owns one direct-pipeline step branch. The branch is created before planning
 * so every mutable role runs in an isolated, auditable Git history.
 */
export class StepBranchWorkspace {
  constructor({ root, stepId, runLogger = null }) {
    this.root = root;
    this.stepId = branchSegment(stepId, 'stepId');
    this.runLogger = runLogger;
    this.baseBranch = null;
    this.baseOid = null;
    this.branchName = null;
    this.active = false;
  }

  log(message) {
    this.runLogger?.log(message);
  }

  status() {
    return runGit(this.root, ['status', '--porcelain=v1', '--untracked-files=normal']).stdout;
  }

  start() {
    assert(!this.active, 'a step branch is already active.');
    assert(!this.status().trim(), 'the repository must have a clean index and worktree before starting a step branch.');
    const baseBranch = runGit(this.root, ['symbolic-ref', '--quiet', '--short', 'HEAD'], { allowFailure: true });
    assert(baseBranch.status === 0 && baseBranch.stdout.trim(), 'the repository must be on a named branch before starting a step branch.');
    this.baseBranch = baseBranch.stdout.trim();
    this.baseOid = runGit(this.root, ['rev-parse', '--verify', 'HEAD']).stdout.trim();
    this.branchName = `automation/step/${this.stepId}/${this.baseOid.slice(0, 12)}`;
    assert(runGit(this.root, ['show-ref', '--verify', '--quiet', `refs/heads/${this.branchName}`], { allowFailure: true }).status !== 0,
      `deterministic step branch already exists: ${this.branchName}`);
    runGit(this.root, ['switch', '--create', this.branchName, this.baseOid]);
    this.active = true;
    this.log(`Step branch ready: branch=${this.branchName} base=${this.baseBranch}@${this.baseOid}`);
    return this.describe();
  }

  describe() {
    return { baseBranch: this.baseBranch, baseOid: this.baseOid, branchName: this.branchName };
  }

  commitPartial() {
    assert(this.active, 'cannot commit partial work without an active step branch.');
    if (!this.status().trim()) {
      this.log(`Step branch partial-work commit skipped: branch=${this.branchName} has no changes.`);
      return null;
    }
    runGit(this.root, ['add', '--all']);
    runGit(this.root, ['commit', '-m', `automation: partial ${this.stepId} work`]);
    const oid = runGit(this.root, ['rev-parse', '--verify', 'HEAD']).stdout.trim();
    this.log(`Step branch partial work committed: branch=${this.branchName} commit=${oid}`);
    return oid;
  }

  restoreBase() {
    assert(this.active, 'cannot restore the base branch without an active step branch.');
    runGit(this.root, ['switch', this.baseBranch]);
    this.active = false;
    this.log(`Step branch restored base checkout: branch=${this.baseBranch}`);
  }

  mergeCompleted() {
    assert(this.active, 'cannot merge without an active step branch.');
    assert(!this.status().trim(), 'the completed step branch must be clean before merging.');
    this.restoreBase();
    runGit(this.root, ['merge', '--no-ff', '--no-edit', this.branchName]);
    const oid = runGit(this.root, ['rev-parse', '--verify', 'HEAD']).stdout.trim();
    this.log(`Step branch merged: branch=${this.branchName} target=${this.baseBranch} commit=${oid}`);
    return oid;
  }

  preservePartialAndRestore() {
    assert(this.active, 'cannot preserve partial work without an active step branch.');
    const partialCommit = this.commitPartial();
    this.restoreBase();
    return partialCommit;
  }
}