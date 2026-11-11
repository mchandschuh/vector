import { describe, expect, it, vi } from 'vitest';
import { moduleInstallCommand } from '../../../src/commands/module-install.command.js';
import type { VdbCommandContext } from '../../../src/core/contracts/VdbCommandContext.js';
describe('module install command', () => { it('routes verified runtime installation to the context service', async () => { const install = vi.fn().mockResolvedValue({ outcome: 'installed' }); const context = { namespace: 'work', moduleInstallations: { install } } as unknown as VdbCommandContext; await expect(moduleInstallCommand.run({ moduleId: 'demo', expectedVersion: '1.2.3' }, context)).resolves.toEqual({ outcome: 'installed' }); expect(install).toHaveBeenCalledWith({ moduleId: 'demo', namespace: 'work', expectedVersion: '1.2.3' }); }); });
