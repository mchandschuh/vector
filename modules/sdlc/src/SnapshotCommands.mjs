import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { realpath } from 'node:fs/promises';
import { relative, sep } from 'node:path';

const execFileAsync = promisify(execFile);
const digest = (value) => createHash('sha256').update(value, 'utf8').digest('hex');
const contained = (root, candidate) => { const path = relative(root, candidate); if (path === '..' || path.startsWith(`..${sep}`)) throw new Error('Capture path escapes a trusted module root.'); };
const runGit = async (cwd, args) => (await execFileAsync('git', args, { cwd, encoding: 'utf8', timeout: 10_000, maxBuffer: 1024 * 1024, env: { ...process.env, PATH: process.env.PATH || '/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin' } })).stdout.trim();

async function capture(worktree, trustedRoots) {
  const requested = await realpath(worktree);
  const roots = await Promise.all(trustedRoots.map((root) => realpath(root)));
  if (!roots.some((root) => { try { contained(root, requested); return true; } catch { return false; } })) throw new Error('Snapshot capture requires a configured trusted module root containing the worktree.');
  const repositoryRoot = await runGit(requested, ['rev-parse', '--show-toplevel']);
  if (!roots.some((root) => { try { contained(root, repositoryRoot); return true; } catch { return false; } })) throw new Error('Resolved Git repository escapes configured trusted module roots.');
  const [baseCommitOid, committedTreeOid, indexTreeOid, trackedPatch, objectFormat, remote, shallow, partialFilter] = await Promise.all([
    runGit(repositoryRoot, ['rev-parse', 'HEAD']), runGit(repositoryRoot, ['rev-parse', 'HEAD^{tree}']), runGit(repositoryRoot, ['write-tree']), runGit(repositoryRoot, ['diff', '--binary', 'HEAD', '--']), runGit(repositoryRoot, ['rev-parse', '--show-object-format']), runGit(repositoryRoot, ['remote', 'get-url', 'origin']).catch(() => ''), runGit(repositoryRoot, ['rev-parse', '--is-shallow-repository']), runGit(repositoryRoot, ['config', '--get', 'remote.origin.partialclonefilter']).catch(() => ''),
  ]);
  const limitations = { shallow: shallow === 'true', partialCloneFilter: partialFilter || undefined };
  const completeness = limitations.shallow || limitations.partialCloneFilter ? 'partial' : 'complete';
  const components = [['base-commit', baseCommitOid], ['committed-tree', committedTreeOid], ['index-tree', indexTreeOid], ['tracked-patch', trackedPatch], ['limitations', JSON.stringify(limitations)]].map(([kind, value]) => ({ kind, digest: digest(value), availability: 'available' }));
  const canonical = JSON.stringify({ algorithm: 'sha256', components: [...components].sort((a, b) => a.kind.localeCompare(b.kind)), completeness, exclusions: [], formatVersion: 1, repository: { authority: remote || repositoryRoot, objectFormat, baseCommitOid } });
  return { repositoryRoot, baseCommitOid, objectFormat, components, completeness, limitations, canonicalDigest: digest(canonical), dirty: Boolean(trackedPatch), authority: remote || repositoryRoot };
}

const inputSchema = (properties, required = []) => ({ title: 'SDLC snapshot normalized input', type: 'object', additionalProperties: false, required, properties });
const repository = (authority) => ({ system: 'git', externalId: authority, ...(authority.startsWith('http') ? { canonicalUrl: authority } : {}) });
const findSnapshot = async (records, logicalId, namespace) => {
  try { return await records.get(logicalId, namespace); }
  catch (error) { if (error && typeof error === 'object' && error.code === 'NOT_FOUND') return undefined; throw error; }
};

/** Constructed exactly once by the verified domain module; dependencies stay module-private. */
export function createSnapshotCommands(runtime) {
  const trustedRoots = runtime.config.modules.trustedLocalRoots;
  const captureCommand = {
    apiVersion: 1, name: 'sdlc snapshot capture', command: 'sdlc snapshot capture [path]', describe: 'Capture an immutable single-repository SDLC snapshot', supportsCommandFile: true,
    inputSchema: inputSchema({ path: { type: 'string', minLength: 1 } }), builder: (yargs) => yargs.positional('path', { type: 'string', default: runtime.config.cwd }), parse: (argv) => ({ path: String(argv.path ?? runtime.config.cwd) }),
    run: async (input, context) => {
      const first = await capture(input.path, trustedRoots); const second = await capture(input.path, trustedRoots);
      if (first.canonicalDigest !== second.canonicalDigest) return { status: 'input-changed', code: 'SNAPSHOT_INPUT_CHANGED', persisted: false };
      const logicalId = `snapshot_${first.canonicalDigest}`;
      const payload = { formatVersion: 1, capturedAt: context.clock.now(), repository: repository(first.authority), canonicalDigest: { algorithm: 'sha256', value: first.canonicalDigest }, dirtyState: first.dirty ? 'dirty' : 'clean', completeness: first.completeness, components: first.components.map((component) => ({ ...component, digest: { algorithm: 'sha256', value: component.digest } })), exclusions: first.completeness === 'partial' ? ['history-limited-by-shallow-or-partial-clone'] : undefined };
      if (context.dryRun) return { status: 'captured', persisted: false, dryRun: true, snapshot: { logicalId, canonicalDigest: first.canonicalDigest, dirty: first.dirty } };
      const existing = await findSnapshot(context.records, logicalId, context.namespace);
      if (existing) {
        const existingDigest = existing.payload?.canonicalDigest;
        if (existing.logicalType !== 'code-snapshot' || !existingDigest || typeof existingDigest !== 'object' || existingDigest.value !== first.canonicalDigest) return { status: 'conflict', code: 'SNAPSHOT_IDENTITY_CONFLICT', persisted: false, snapshot: { logicalId, canonicalDigest: first.canonicalDigest } };
        return { status: 'reused', persisted: false, snapshot: { logicalId: existing.logicalId, recordId: existing.recordId, canonicalDigest: first.canonicalDigest, dirty: first.dirty } };
      }
      const stored = await context.records.create({ namespace: context.namespace, logicalType: 'code-snapshot', logicalId, title: `Snapshot ${first.canonicalDigest.slice(0, 12)}`, payload });
      return { status: 'captured', persisted: true, snapshot: { logicalId: stored.logicalId, recordId: stored.recordId, canonicalDigest: first.canonicalDigest, dirty: first.dirty } };
    },
  };
  const verifyCommand = {
    apiVersion: 1, name: 'sdlc snapshot verify', command: 'sdlc snapshot verify <id> [path]', describe: 'Recompute available snapshot inputs without mutation', supportsCommandFile: true,
    inputSchema: inputSchema({ id: { type: 'string', minLength: 1 }, path: { type: 'string', minLength: 1 } }, ['id']), builder: (yargs) => yargs.positional('id', { type: 'string', demandOption: true }).positional('path', { type: 'string', default: runtime.config.cwd }), parse: (argv) => ({ id: String(argv.id), path: String(argv.path ?? runtime.config.cwd) }),
    run: async (input, context) => { const stored = await context.records.get(input.id, context.namespace); const expected = stored.payload?.canonicalDigest; if (!expected || typeof expected !== 'object' || typeof expected.value !== 'string') return { status: 'unavailable', snapshotId: input.id }; const actual = await capture(input.path, trustedRoots); return { status: actual.canonicalDigest === expected.value ? 'verified' : 'mismatch', snapshotId: input.id, expectedDigest: expected.value, actualDigest: actual.canonicalDigest }; },
  };
  const observeCommand = {
    apiVersion: 1, name: 'sdlc git observe', command: 'sdlc git observe <repository> --ref <ref>', describe: 'Append an exact mutable Git ref observation', supportsCommandFile: true,
    inputSchema: inputSchema({ repository: { type: 'string', minLength: 1 }, ref: { type: 'string', minLength: 1 } }, ['repository', 'ref']), builder: (yargs) => yargs.positional('repository', { type: 'string', demandOption: true }).option('ref', { type: 'string', demandOption: true }), parse: (argv) => ({ repository: String(argv.repository), ref: String(argv.ref) }),
    run: async (input, context) => { const targetOid = await runGit(input.repository, ['rev-parse', '--verify', `${input.ref}^{commit}`]); const logicalId = `ref_observation_${digest(`${input.repository}\n${input.ref}\n${targetOid}`)}`; const payload = { repository: repository(input.repository), refKind: input.ref.startsWith('refs/tags/') ? 'tag' : 'branch', refName: input.ref, targetOid, observedAt: context.clock.now(), source: { kind: 'service', id: 'sdlc.git.observe' }, movement: 'unknown', completeness: 'complete' }; if (context.dryRun) return { status: 'observed', persisted: false, dryRun: true, observation: { logicalId, targetOid } }; const stored = await context.records.create({ namespace: context.namespace, logicalType: 'ref-observation', logicalId, title: `Git ref ${input.ref}`, payload }); return { status: 'observed', persisted: true, observation: { logicalId: stored.logicalId, recordId: stored.recordId, targetOid } }; },
  };
  const ingestCommitCommand = {
    apiVersion: 1, name: 'sdlc git ingest-commit', command: 'sdlc git ingest-commit <repository> <oid>', describe: 'Persist an immutable selective Git commit projection', supportsCommandFile: true,
    inputSchema: inputSchema({ repository: { type: 'string', minLength: 1 }, oid: { type: 'string', minLength: 1 } }, ['repository', 'oid']), builder: (yargs) => yargs.positional('repository', { type: 'string', demandOption: true }).positional('oid', { type: 'string', demandOption: true }), parse: (argv) => ({ repository: String(argv.repository), oid: String(argv.oid) }),
    run: async (input, context) => { const [oid, treeOid, parents, authorName, authorEmail, committedAt] = await Promise.all([runGit(input.repository, ['rev-parse', '--verify', `${input.oid}^{commit}`]), runGit(input.repository, ['show', '-s', '--format=%T', input.oid]), runGit(input.repository, ['show', '-s', '--format=%P', input.oid]), runGit(input.repository, ['show', '-s', '--format=%an', input.oid]), runGit(input.repository, ['show', '-s', '--format=%ae', input.oid]), runGit(input.repository, ['show', '-s', '--format=%cI', input.oid])]); const objectFormat = await runGit(input.repository, ['rev-parse', '--show-object-format']); const logicalId = `git_commit_${oid}`; const actor = { kind: 'human', id: authorEmail, displayName: authorName }; const payload = { repository: repository(input.repository), objectFormat, oid, treeOid, parents: parents ? parents.split(' ') : [], author: actor, committer: actor, committedAt, signature: { state: 'unverified' } }; if (context.dryRun) return { status: 'ingested', persisted: false, dryRun: true, projection: { logicalId, oid } }; const existing = await findSnapshot(context.records, logicalId, context.namespace); if (existing) { if (existing.logicalType !== 'git-commit-projection' || existing.payload?.oid !== oid || existing.payload?.treeOid !== treeOid) return { status: 'conflict', code: 'GIT_COMMIT_IDENTITY_CONFLICT', persisted: false, projection: { logicalId, oid } }; return { status: 'reused', persisted: false, projection: { logicalId: existing.logicalId, recordId: existing.recordId, oid } }; } const stored = await context.records.create({ namespace: context.namespace, logicalType: 'git-commit-projection', logicalId, title: `Git commit ${oid.slice(0, 12)}`, payload }); return { status: 'ingested', persisted: true, projection: { logicalId: stored.logicalId, recordId: stored.recordId, oid } }; },
  };
  return [captureCommand, verifyCommand, observeCommand, ingestCommitCommand];
}