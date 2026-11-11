import { describe, expect, it, vi } from 'vitest';
import { lineageCommand } from '../../../src/commands/lineage.command.js';
import type { VdbCommandContext } from '../../../src/core/contracts/VdbCommandContext.js';

describe('lineage command', () => {
  it('parses defaults and delegates namespace-scoped traversal options', async () => {
    const context = { namespace: 'project-a', records: { getLineage: vi.fn().mockResolvedValue({ logicalId: 'log_a', nodes: [], edges: [] }) } } as unknown as VdbCommandContext;
    const input = lineageCommand.parse({ 'logical-id': 'log_a' });
    expect(input).toEqual({ logicalId: 'log_a', depth: 20, activeOnly: false });
    await expect(lineageCommand.run({ logicalId: 'log_a', depth: 3, activeOnly: true }, context)).resolves.toEqual({ logicalId: 'log_a', nodes: [], edges: [] });
    expect(context.records.getLineage).toHaveBeenCalledWith('log_a', { depth: 3, activeOnly: true }, 'project-a');
  });

  it('exposes the required positional plus bounded traversal options', () => {
    const builder = lineageCommand.builder as (yargs: any) => any;
    const yargs = { positional: vi.fn().mockReturnThis(), option: vi.fn().mockReturnThis(), check: vi.fn().mockReturnThis() };
    builder(yargs);
    expect(yargs.positional).toHaveBeenCalledWith('logical-id', expect.objectContaining({ demandOption: 'Logical ID is required' }));
    expect(yargs.option).toHaveBeenCalledWith('depth', expect.objectContaining({ default: 20 }));
    expect(yargs.option).toHaveBeenCalledWith('active-only', expect.any(Object));
  });
});