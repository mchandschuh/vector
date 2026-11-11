import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createCoreCommands } from '../../src/CoreCommands.mjs';
import { InMemoryCommandRegistry } from '../../../../src/core/cli/commandRegistry.js';
import { runCommandFiles } from '../../../../src/core/cli/commandFileRunner.js';

const temporaryDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(temporaryDirectories.splice(0).map((path) => rm(path, { recursive: true, force: true })));
});

function addCommand() {
  return createCoreCommands(() => []).find((command) => command.name === 'sdlc add')!;
}

describe('SDLC core commands', () => {
  it('returns a non-persisted preview without calling record creation during dry-run', async () => {
    const create = vi.fn();
    const record = { type: 'requirement', content: 'must be safe', logicalId: 'requirement_safe' };

    const result = await addCommand().run(record, { namespace: 'team', dryRun: true, records: { create } });

    expect(result).toEqual({
      status: 'planned',
      persisted: false,
      dryRun: true,
      record: {
        namespace: 'team',
        logicalType: 'requirement',
        content: 'must be safe',
        payload: undefined,
        title: undefined,
        summary: undefined,
        metadata: undefined,
        tags: undefined,
        logicalId: 'requirement_safe',
      },
    });
    expect(create).not.toHaveBeenCalled();
  });

  it('preserves normal record-service delegation and normalized input', async () => {
    const stored = { logicalId: 'requirement_safe', recordId: 'record_1', version: 1 };
    const create = vi.fn().mockResolvedValue(stored);
    const command = addCommand();
    const input = {
      type: 'requirement',
      content: 'must be safe',
      payload: { priority: 'high' },
      title: 'Safety',
      summary: 'A safe requirement',
      metadata: { source: 'test' },
      tags: ['safe'],
      logicalId: 'requirement_safe',
    };

    await expect(command.run(input, { namespace: 'team', dryRun: false, records: { create } })).resolves.toBe(stored);
    expect(create).toHaveBeenCalledOnce();
    expect(create).toHaveBeenCalledWith({
      namespace: 'team',
      logicalType: 'requirement',
      content: 'must be safe',
      payload: { priority: 'high' },
      title: 'Safety',
      summary: 'A safe requirement',
      metadata: { source: 'test' },
      tags: ['safe'],
      logicalId: 'requirement_safe',
    });
  });

  it('keeps duplicate command-file dry-run entries non-mutating', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'sdlc-add-dry-run-'));
    temporaryDirectories.push(directory);
    const path = join(directory, 'commands.json');
    await writeFile(path, JSON.stringify([
      { command: 'sdlc add', args: { type: 'requirement', 'logical-id': 'duplicate_dry_run', content: 'preview only' } },
      { command: 'sdlc add', args: { type: 'requirement', 'logical-id': 'duplicate_dry_run', content: 'preview only' } },
    ]));

    const create = vi.fn(async () => {
      throw Object.assign(new Error('duplicate logical ID'), { code: 'ALREADY_EXISTS' });
    });
    const registry = new InMemoryCommandRegistry();
    registry.register(addCommand());

    const results = await runCommandFiles([path], registry, {
      dryRun: true,
      runtimeContext: { namespace: 'team', records: { create } } as never,
    });

    expect(results).toHaveLength(2);
    expect(results.map(({ result }) => result)).toEqual([
      {
        status: 'planned',
        persisted: false,
        dryRun: true,
        record: expect.objectContaining({ namespace: 'team', logicalType: 'requirement', logicalId: 'duplicate_dry_run' }),
      },
      {
        status: 'planned',
        persisted: false,
        dryRun: true,
        record: expect.objectContaining({ namespace: 'team', logicalType: 'requirement', logicalId: 'duplicate_dry_run' }),
      },
    ]);
    expect(create).not.toHaveBeenCalled();
  });
});