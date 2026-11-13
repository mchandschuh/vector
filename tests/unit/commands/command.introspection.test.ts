import { describe, expect, it } from 'vitest';
import { InMemoryCommandRegistry } from '../../../src/core/cli/commandRegistry.js';
import { InMemoryModuleRegistry } from '../../../src/core/modules/moduleRegistry.js';
import type { VdbCommandContext } from '../../../src/core/contracts/VdbCommandContext.js';
import type { VdbCommandModule } from '../../../src/core/contracts/VdbCommandModule.js';
import { commandListCommand } from '../../../src/commands/command/list.command.js';
import { commandModuleListCommand } from '../../../src/commands/command/module-list.command.js';
import { CommandNotFoundError, commandSchemaCommand } from '../../../src/commands/command/schema.command.js';

function module(name: string, schemaPath?: string): VdbCommandModule {
  return {
    apiVersion: 1, name, command: name, describe: `${name} description`, examples: [`vector ${name}`], schemaPath,
    supportsCommandFile: true, inputSchema: { type: 'object' }, builder: (yargs) => yargs, parse: () => ({}), run: async () => ({}),
  };
}

function context(): VdbCommandContext {
  const registry = new InMemoryCommandRegistry();
  registry.register(module('search'));
  registry.register(module('schema validate', '/schemas/schema-validate.json'));
  registry.register(module('import'));
  return { registry, moduleRegistry: new InMemoryModuleRegistry() } as unknown as VdbCommandContext;
}

describe('command introspection commands', () => {
  it('lists sorted registered command metadata and supports prefix filtering', async () => {
    const result = await commandListCommand.run(commandListCommand.parse({ prefix: 'schema' }), context());

    expect(result).toEqual({ commands: [{ name: 'schema validate', command: 'schema validate', describe: 'schema validate description', authorityClass: 'user' }], total: 1 });
  });

  it('returns registered schema metadata and canonical not-found errors', async () => {
    const registryContext = context();
    const result = await commandSchemaCommand.run(commandSchemaCommand.parse({ name: 'schema validate' }), registryContext);

    expect(result).toMatchObject({ name: 'schema validate', apiVersion: 1, schemaPath: '/schemas/schema-validate.json', hasInputSchema: true, supportsCommandFile: true, inputSchema: { type: 'object' } });
    await expect(commandSchemaCommand.run({ name: 'missing' }, registryContext)).rejects.toMatchObject({ code: 'COMMAND_NOT_FOUND', details: { commandName: 'missing' } });
    await expect(commandSchemaCommand.run({ name: 'missing' }, registryContext)).rejects.toThrow(CommandNotFoundError);
  });

  it('lists module capabilities without exposing parse or run implementation details', async () => {
    const result = await commandModuleListCommand.run({}, context());

    expect(result).toEqual({
      modules: [
        { name: 'import', apiVersion: 1, supportsCommandFile: true, hasInputSchema: true, authorityClass: 'user', source: 'builtin', modulePath: undefined, domainModule: undefined },
        { name: 'schema validate', apiVersion: 1, supportsCommandFile: true, hasInputSchema: true, authorityClass: 'user', source: 'builtin', modulePath: undefined, domainModule: undefined },
        { name: 'search', apiVersion: 1, supportsCommandFile: true, hasInputSchema: true, authorityClass: 'user', source: 'builtin', modulePath: undefined, domainModule: undefined },
      ],
      total: 3, runtime: { state: 'active', loadedDomainModuleCount: 0, startupFailure: undefined },
      capabilities: { assertions: true, mutationPlans: true },
    });
  });

  it('annotates only commands contributed by a verified loaded domain module', async () => {
    const registryContext = context();
    const domainCommand = module('fixture inspect');
    registryContext.registry.register(domainCommand);
    (registryContext.moduleRegistry as InMemoryModuleRegistry).register({
      module: { apiVersion: 1, id: 'fixture-domain', version: '2.1.0', describe: 'mutable fixture label', commands: [domainCommand], schemas: [], relationshipDefinitions: [] },
      source: { moduleId: 'fixture-domain', moduleVersion: '2.1.0', sourceKind: 'local-path', sourceLocation: '/trusted/fixture', canonicalSourceLocation: '/trusted/fixture', entrypoint: 'index.mjs', sourceIntegrity: 'sha256:fixture', apiVersion: 1, verifiedAt: 'now', discovery: 'persisted-installation' },
    });

    const result = await commandModuleListCommand.run({}, registryContext);
    expect(result.runtime).toEqual({ state: 'active', loadedDomainModuleCount: 1, startupFailure: undefined });
    expect(result.capabilities).toEqual({ assertions: true, mutationPlans: true });
    expect(result.modules.find((entry) => entry.name === 'fixture inspect')).toMatchObject({ source: 'builtin', domainModule: { moduleId: 'fixture-domain', moduleVersion: '2.1.0', loadState: 'loaded' } });
    expect(result.modules.find((entry) => entry.name === 'search')?.domainModule).toBeUndefined();
  });

  it('reports a degraded runtime summary without inventing unloaded command owners', async () => {
    const registryContext = context();
    const result = await commandModuleListCommand.run({}, { ...registryContext, moduleStartupFailure: { code: 'MODULE_UNAVAILABLE', message: 'module failed' } });
    expect(result.runtime).toEqual({ state: 'startup-failed', loadedDomainModuleCount: 0, startupFailure: { code: 'MODULE_UNAVAILABLE', message: 'module failed' } });
    expect(result.modules.every((entry) => entry.domainModule === undefined)).toBe(true);
  });

  it('counts a loaded domain module even when it contributes no command modules', async () => {
    const registryContext = context();
    (registryContext.moduleRegistry as InMemoryModuleRegistry).register({
      module: { apiVersion: 1, id: 'policy-only', version: '1.0.0', describe: 'policy-only', commands: [], schemas: [], relationshipDefinitions: [] },
      source: { moduleId: 'policy-only', moduleVersion: '1.0.0', sourceKind: 'local-path', sourceLocation: '/trusted/policy-only', canonicalSourceLocation: '/trusted/policy-only', entrypoint: 'index.mjs', sourceIntegrity: 'sha256:policy', apiVersion: 1, verifiedAt: 'now', discovery: 'persisted-installation' },
    });
    expect((await commandModuleListCommand.run({}, registryContext)).runtime.loadedDomainModuleCount).toBe(1);
  });
});