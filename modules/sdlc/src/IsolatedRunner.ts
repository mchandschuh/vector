import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { childProcessEnvironment } from './processEnvironment.js';

const exec = promisify(execFile);
export interface RunnerProfile { readonly allowedCommands: readonly string[]; readonly timeoutMs: number; readonly maxOutputBytes: number; readonly maxCommands: number; }
export interface RunnerCommand { readonly command: string; readonly args: readonly string[]; }
export interface RunnerObservation { readonly command: RunnerCommand; readonly startedAt: string; readonly finishedAt: string; readonly exitCode: number; readonly timedOut: boolean; readonly outputDigest: `sha256:${string}`; }
export interface CandidateCapture { readonly sequence: number; readonly oid: string; readonly changedPaths: readonly string[]; readonly preOid: string; readonly postOid: string; readonly commands: readonly RunnerObservation[]; readonly eventsPath: string; }
export interface RunnerImplementor { run(gateway: { run(command: RunnerCommand): Promise<RunnerObservation>; commit(message: string): Promise<void>; readonly workspace: string; readonly environment: Readonly<Record<string, string>> }): Promise<void>; }
/** Host-owned callback invoked while the disposable candidate worktree remains available. */
export type RunnerObservationSink = (observation: Readonly<{ workspace: string; capture: CandidateCapture }>) => Promise<void>;
/** Module-private isolated runner. It has no Vector or PostgreSQL capability. */
export class IsolatedRunner {
  constructor(private readonly profile: RunnerProfile) {}
  async execute(repository: string, baseOid: string, implementor: RunnerImplementor, sink?: RunnerObservationSink): Promise<CandidateCapture> {
    if (!this.profile.allowedCommands.length || this.profile.timeoutMs <= 0 || this.profile.maxOutputBytes <= 0 || this.profile.maxCommands <= 0) throw new Error('RUNNER_PROFILE_INVALID');
    const workspace = await mkdtemp(join(tmpdir(), 'vdb-runner-')); const telemetry = await mkdtemp(join(tmpdir(), 'vdb-runner-events-')); const events: object[] = []; const commands: RunnerObservation[] = []; const env = Object.freeze(childProcessEnvironment({ HOME: workspace, VDB_DB_HOST: undefined, VDB_DB_PORT: undefined, VDB_DB_NAME: undefined, VDB_DB_USER: undefined, VDB_DB_PASSWORD: undefined, VDB_DB_SSL: undefined }));
    try { await git(repository, ['worktree', 'add', '--detach', workspace, baseOid]); const preOid = await git(workspace, ['rev-parse', 'HEAD']);
      const gateway = { workspace, environment: env, run: async (command: RunnerCommand) => { if (!this.profile.allowedCommands.includes(command.command) || commands.length >= this.profile.maxCommands) throw new Error('RUNNER_COMMAND_DENIED'); const startedAt = new Date().toISOString(); let exitCode = 0; let timedOut = false; let output = ''; try { const result = await exec(command.command, [...command.args], { cwd: workspace, env, timeout: this.profile.timeoutMs, maxBuffer: this.profile.maxOutputBytes, encoding: 'utf8' }); output = `${result.stdout}${result.stderr}`; } catch (error: any) { exitCode = typeof error.code === 'number' ? error.code : 1; timedOut = error.killed === true; output = `${error.stdout ?? ''}${error.stderr ?? ''}`; } const observation = Object.freeze({ command: safeCommand(command), startedAt, finishedAt: new Date().toISOString(), exitCode, timedOut, outputDigest: hash(redact(output)) }); commands.push(observation); events.push({ type: 'command', ...observation }); return observation; }, commit: async (message: string) => { await git(workspace, ['add', '--all']); await git(workspace, ['-c', 'user.name=Vector Runner', '-c', 'user.email=runner@invalid', 'commit', '--no-gpg-sign', '-m', message]); } };
      await implementor.run(gateway); const postOid = await git(workspace, ['rev-parse', 'HEAD']); if (postOid === preOid) throw new Error('RUNNER_CANDIDATE_MISSING'); const changedPaths = (await git(workspace, ['diff-tree', '--no-commit-id', '--name-only', '-r', postOid])).split('\n').filter(Boolean).sort(); events.push({ type: 'candidate', sequence: 1, oid: postOid, changedPaths }); const eventsPath = join(telemetry, 'runner-events.jsonl'); await writeFile(eventsPath, events.map((event) => JSON.stringify(event)).join('\n') + '\n'); const capture = Object.freeze({ sequence: 1, oid: postOid, changedPaths: Object.freeze(changedPaths), preOid, postOid, commands: Object.freeze(commands), eventsPath }); await sink?.(Object.freeze({ workspace, capture })); return capture;
    } finally { try { await git(repository, ['worktree', 'remove', '--force', workspace]); } catch { await rm(workspace, { recursive: true, force: true }); } }
  }
}
async function git(cwd: string, args: string[]): Promise<string> { const { stdout } = await exec('git', args, { cwd, env: childProcessEnvironment(), timeout: 10_000, maxBuffer: 1024 * 1024, encoding: 'utf8' }); return stdout.trim(); }
function redact(value: string): string { return value.replace(/(?:password|secret|token|api[_-]?key)\s*[=:]\s*\S+/gi, '[REDACTED]'); }
function safeCommand(command: RunnerCommand): RunnerCommand { return Object.freeze({ command: command.command, args: Object.freeze(command.args.map(redact)) }); }
function hash(value: string): `sha256:${string}` { return `sha256:${createHash('sha256').update(value).digest('hex')}`; }