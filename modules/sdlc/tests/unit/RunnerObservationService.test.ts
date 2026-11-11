import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { promisify } from 'node:util';
import { describe, expect, it, vi } from 'vitest';
import { IsolatedRunner } from '../../src/IsolatedRunner.js';
import { RunnerObservationService } from '../../src/RunnerObservationService.js';

const exec = promisify(execFile);
const capability = { attemptId: 'attempt', workerInstance: 'worker' };
const request = (overrides: Record<string, unknown> = {}) => ({
  repository: '/repo', baseOid: 'base', implementor: { run: vi.fn() }, capability,
  sourceIdempotencyKey: 'source', candidateSequence: 1,
  declaredCommand: { command: 'node', args: ['validate.js'] }, repairBudget: 1, ...overrides,
});

describe('runner observation service', () => {
  it('submits one host-observed command and returns the candidate receipt', async () => {
    const capture = { sequence: 1, oid: 'candidate', changedPaths: ['index.js'], preOid: 'base', postOid: 'candidate', eventsPath: '/tmp/events', commands: [{ command: { command: 'node', args: ['validate.js'] }, startedAt: 'a', finishedAt: 'b', exitCode: 0, timedOut: false, outputDigest: 'sha256:output' as const }] };
    const runner = { execute: vi.fn(async (_repository, _base, _implementor, sink) => { await sink?.({ workspace: '/worktree', capture }); return capture; }) };
    const ingestion = { submit: vi.fn(async (input) => ({ state: 'candidate-complete', input })) };
    const result = await new RunnerObservationService(runner, ingestion).execute(request());
    expect(result.status).toBe('ingested');
    expect(ingestion.submit).toHaveBeenCalledWith(expect.objectContaining({ candidateOid: 'candidate', worktree: '/worktree', command: { name: 'node', exitCode: 0, output: 'sha256:output' } }));
  });

  it('hands ingestion failure to recovery without invoking lifecycle authority', async () => {
    const capture = { sequence: 1, oid: 'candidate', changedPaths: [], preOid: 'base', postOid: 'candidate', eventsPath: '/tmp/events', commands: [{ command: { command: 'node', args: ['validate.js'] }, startedAt: 'a', finishedAt: 'b', exitCode: 0, timedOut: false, outputDigest: 'sha256:output' as const }] };
    const runner = { execute: vi.fn(async (_repository, _base, _implementor, sink) => { await sink?.({ workspace: '/worktree', capture }); return capture; }) };
    const ingestion = { submit: vi.fn(async () => { throw new Error('database unavailable'); }) };
    await expect(new RunnerObservationService(runner, ingestion).execute(request())).resolves.toMatchObject({ status: 'executed-not-recorded', errorCode: 'OBSERVATION_INGESTION_FAILED', capture: { oid: 'candidate' } });
  });

  it('hands capture failure to recovery without creating a candidate receipt', async () => {
    const runner = { execute: vi.fn(async () => { throw new Error('runner stopped'); }) };
    const ingestion = { submit: vi.fn() };
    await expect(new RunnerObservationService(runner, ingestion).execute(request())).resolves.toMatchObject({ status: 'executed-not-recorded', errorCode: 'OBSERVATION_CAPTURE_FAILED' });
    expect(ingestion.submit).not.toHaveBeenCalled();
  });

  it('rejects agent claims before isolated execution', async () => {
    const runner = { execute: vi.fn() };
    const ingestion = { submit: vi.fn() };
    await expect(new RunnerObservationService(runner, ingestion).execute(request({ agentClaim: { passed: true } }))).rejects.toThrow('RUNNER_CAPTURE_REQUIRED');
    expect(runner.execute).not.toHaveBeenCalled();
  });

  it('composes with a real temporary Git worktree and preserves redacted telemetry', async () => {
    const root = await mkdtemp(join(tmpdir(), 'p815-git-')); let telemetry = '';
    try {
      await exec('git', ['init', '-q'], { cwd: root });
      await exec('git', ['-c', 'user.name=test', '-c', 'user.email=test@example.invalid', 'commit', '--allow-empty', '-q', '-m', 'base'], { cwd: root });
      const baseOid = (await exec('git', ['rev-parse', 'HEAD'], { cwd: root })).stdout.trim();
      const ingestion = { submit: vi.fn(async (input) => ({ state: 'candidate-complete', input })) };
      const implementor = { run: async (gateway: { workspace: string; run(command: { command: string; args: string[] }): Promise<unknown>; commit(message: string): Promise<void> }) => {
        await writeFile(join(gateway.workspace, 'validate.js'), 'console.log("ok");\n');
        await gateway.run({ command: 'node', args: ['validate.js'] });
        await gateway.commit('candidate');
      } };
      const observationRequest = request({ repository: root, baseOid, implementor });
      const result = await new RunnerObservationService(new IsolatedRunner({ allowedCommands: ['node'], timeoutMs: 2_000, maxOutputBytes: 4_000, maxCommands: 1 }), ingestion).execute(observationRequest);
      expect(result.status).toBe('ingested'); expect(result.capture.changedPaths).toEqual(['validate.js']);
      telemetry = dirname(result.capture.eventsPath); expect(await readFile(result.capture.eventsPath, 'utf8')).not.toContain('secret');
    } finally { if (telemetry) await rm(telemetry, { recursive: true, force: true }); await rm(root, { recursive: true, force: true }); }
  });
});