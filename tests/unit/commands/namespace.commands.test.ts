import { describe, expect, it, vi } from 'vitest';
import { namespaceCreateCommand } from '../../../src/commands/namespace/create.command.js';
import { namespaceListCommand } from '../../../src/commands/namespace/list.command.js';
import { namespaceUseCommand } from '../../../src/commands/namespace/use.command.js';
import { namespaceDeleteCommand } from '../../../src/commands/namespace/delete.command.js';
import type { VdbCommandContext } from '../../../src/core/contracts/VdbCommandContext.js';

function makeContext(overrides: Partial<VdbCommandContext> = {}): VdbCommandContext {
  return {
    dryRun: false,
    clock: { now: vi.fn(() => '2024-01-01T00:00:00.000Z') },
    namespaces: {
      create: vi.fn(),
      list: vi.fn().mockResolvedValue([]),
      exists: vi.fn(),
      delete: vi.fn(),
    },
    ...overrides,
  } as unknown as VdbCommandContext;
}

describe('namespace commands', () => {
  it('namespace create parses and delegates the name and description', async () => {
    const context = makeContext();
    context.namespaces.create = vi.fn().mockResolvedValue({ name: 'project-alpha', createdAt: '2024-01-01T00:00:00.000Z' });

    const input = namespaceCreateCommand.parse({ name: 'project-alpha', description: 'Project Alpha' });
    await expect(namespaceCreateCommand.run(input, context)).resolves.toMatchObject({ name: 'project-alpha' });
    expect(context.namespaces.create).toHaveBeenCalledWith('project-alpha', 'Project Alpha');
  });

  it('namespace create dry-run does not write', async () => {
    const context = makeContext({ dryRun: true });

    await expect(namespaceCreateCommand.run({ name: 'project-alpha', description: 'Project Alpha' }, context)).resolves.toEqual({
      name: 'project-alpha',
      description: 'Project Alpha',
      createdAt: '2024-01-01T00:00:00.000Z',
    });
    expect(context.namespaces.create).not.toHaveBeenCalled();
  });

  it('namespace list returns the namespace collection and total', async () => {
    const context = makeContext();
    context.namespaces.list = vi.fn().mockResolvedValue([{ name: 'system', createdAt: '2024-01-01T00:00:00.000Z' }]);

    await expect(namespaceListCommand.run({}, context)).resolves.toEqual({
      namespaces: [{ name: 'system', createdAt: '2024-01-01T00:00:00.000Z' }],
      total: 1,
    });
  });

  it('namespace use confirms existence and returns shell-safe export instructions', async () => {
    const context = makeContext();
    context.namespaces.exists = vi.fn().mockResolvedValue(true);

    await expect(namespaceUseCommand.run({ name: 'project-alpha' }, context)).resolves.toEqual({
      namespace: 'project-alpha',
      instructions: 'export VDB_NAMESPACE=project-alpha',
    });
    expect(context.namespaces.exists).toHaveBeenCalledWith('project-alpha');
  });

  it('namespace use rejects an unknown namespace without changing application state', async () => {
    const context = makeContext();
    context.namespaces.exists = vi.fn().mockResolvedValue(false);
    await expect(namespaceUseCommand.run({ name: 'missing' }, context)).rejects.toMatchObject({
      code: 'NAMESPACE_NOT_FOUND',
      details: { namespace: 'missing' },
    });
    await expect(namespaceUseCommand.run({ name: 'missing' }, context)).rejects.toThrow("Namespace 'missing' does not exist");
    expect(context.namespaces.create).not.toHaveBeenCalled();
  });

  it('namespace delete delegates to the cascading namespace lifecycle operation', async () => {
    const context = makeContext();
    await expect(namespaceDeleteCommand.run({ name: 'project-alpha', force: false }, context)).resolves.toEqual({ name: 'project-alpha', deleted: true });
    expect(context.namespaces.delete).toHaveBeenCalledWith('project-alpha', false);
  });

  it('namespace delete dry-run preserves the namespace', async () => {
    const context = makeContext({ dryRun: true });
    await expect(namespaceDeleteCommand.run({ name: 'project-alpha' }, context)).resolves.toEqual({ name: 'project-alpha', deleted: false });
    expect(context.namespaces.delete).not.toHaveBeenCalled();
  });
});