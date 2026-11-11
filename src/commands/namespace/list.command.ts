import type { Argv } from 'yargs';
import type { VdbCommandContext } from '../../core/contracts/VdbCommandContext.js';
import type { VdbCommandModule } from '../../core/contracts/VdbCommandModule.js';
import type { Namespace } from '../../core/namespaces/NamespaceService.js';

export interface NamespaceListResult {
  namespaces: Namespace[];
  total: number;
}

export const namespaceListCommand: VdbCommandModule<Record<string, never>, NamespaceListResult> = {
  apiVersion: 1,
  name: 'namespace list',
  command: 'namespace list',
  describe: 'List all namespaces',
  examples: ['vector namespace list'],
  supportsCommandFile: true,

  builder(yargs: Argv): Argv {
    return yargs;
  },

  parse(): Record<string, never> {
    return {};
  },

  async run(_: Record<string, never>, context: VdbCommandContext): Promise<NamespaceListResult> {
    const namespaces = await context.namespaces.list();
    return { namespaces, total: namespaces.length };
  },
};