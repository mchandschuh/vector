import { describe, expect, it, vi } from 'vitest';
import { exportCommand } from '../../../src/commands/export.command.js';
import { importCommand } from '../../../src/commands/import.command.js';

describe('transfer command surfaces', () => {
  it('permits command-file routing and suppresses export writes on dry run', async () => {
    expect(exportCommand.supportsCommandFile).toBe(true);
    expect(importCommand.supportsCommandFile).toBe(true);
    const transfers = { export: vi.fn().mockResolvedValue({ namespace: 'work', lines: ['{}'], counts: { records: 0, modules: 0, definitions: 0, relationships: 0 } }) };
    await expect(exportCommand.run({ file: '/not-written.jsonl' }, { namespace: 'work', dryRun: true, transfers } as never)).resolves.toMatchObject({ file: '/not-written.jsonl', namespace: 'work' });
    await expect(importCommand.run({ file: '/also-not-read.jsonl' }, { dryRun: true } as never)).resolves.toEqual({ dryRun: true, file: '/also-not-read.jsonl' });
    await expect(importCommand.run({ file: '/temporal-not-read.jsonl', temporal: true }, { dryRun: true } as never)).resolves.toEqual({ dryRun: true, file: '/temporal-not-read.jsonl', temporal: true });
  });

  it('normalizes explicit temporal transfer intent without changing the default DTO', async () => {
    expect(exportCommand.parse({ file: 'history.jsonl', temporal: true })).toEqual({ file: 'history.jsonl', temporal: true });
    expect(exportCommand.parse({ file: 'phase2.jsonl' })).toEqual({ file: 'phase2.jsonl', temporal: false });
    expect(importCommand.parse({ file: 'history.jsonl', temporal: true })).toEqual({ file: 'history.jsonl', temporal: true });
    expect(importCommand.parse({ file: 'phase2.jsonl' })).toEqual({ file: 'phase2.jsonl', temporal: false });
  });
});