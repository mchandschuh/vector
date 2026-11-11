import { InMemoryCommandRegistry } from '../../../src/core/cli/commandRegistry.js';
import { InMemoryModuleRegistry } from '../../../src/core/modules/moduleRegistry.js';
import { commandModuleListCommand } from '../../../src/commands/command/module-list.command.js';
import type { VdbCommandModule } from '../../../src/core/contracts/VdbCommandModule.js';

const command: VdbCommandModule = { apiVersion: 1, name: 'probe inspect', command: 'probe inspect', describe: 'probe', supportsCommandFile: true, builder: (yargs) => yargs, parse: () => ({}), run: async () => ({}) };
const registry = new InMemoryCommandRegistry();
registry.register(command);
const moduleRegistry = new InMemoryModuleRegistry();
moduleRegistry.register({ module: { apiVersion: 1, id: 'audit.probe', version: '1.2.3', describe: 'not an identity', commands: [command], schemas: [], relationshipDefinitions: [] }, source: { moduleId: 'audit.probe', moduleVersion: '1.2.3', sourceKind: 'local-path', sourceLocation: '/not-an-output-identity', canonicalSourceLocation: '/not-an-output-identity', entrypoint: 'index.mjs', sourceIntegrity: 'sha256:probe', apiVersion: 1, verifiedAt: 'now', discovery: 'persisted-installation' } });
console.log(JSON.stringify(await commandModuleListCommand.run({}, { registry, moduleRegistry } as never)));