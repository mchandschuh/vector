import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { InMemoryCommandRegistry } from '../../../src/core/cli/commandRegistry.js';
import { CommandFileError, readCommandFile, runCommandFiles } from '../../../src/core/cli/commandFileRunner.js';
import type { VdbCommandModule } from '../../../src/core/contracts/VdbCommandModule.js';
import type { VdbCommandContext } from '../../../src/core/contracts/VdbCommandContext.js';
import { searchCommand } from '../../../src/commands/search.command.js';
import { prepareBuiltinCommand } from '../../../src/core/cli/builtinCommandSchemas.js';

const directories: string[] = [];
afterEach(async () => { await Promise.all(directories.splice(0).map((path) => rm(path, { recursive: true, force: true }))); });
async function file(contents: unknown): Promise<string> { const dir = await mkdtemp(join(tmpdir(), 'vdb-command-file-')); directories.push(dir); const path = join(dir, 'commands.json'); await writeFile(path, JSON.stringify(contents)); return path; }
function command(name: string, run: ReturnType<typeof vi.fn>, schema?: Record<string, unknown>): VdbCommandModule { return { apiVersion: 1, name, command: name, describe: name, supportsCommandFile: true, inputSchema: schema, builder: (yargs) => yargs, parse: (argv) => argv, run }; }
function runtime() { return { resolveConfig: vi.fn().mockResolvedValue({}), createContext: vi.fn().mockImplementation(() => ({ context: {}, close: vi.fn().mockResolvedValue(undefined) })) } as never; }

describe('command-file runner', () => {
  it('accepts object and array files, executing entries sequentially', async () => {
    const one = vi.fn(async (args) => ({ value: args.value }));
    const two = vi.fn(async (args) => ({ value: args.value }));
    const registry = new InMemoryCommandRegistry(); registry.register(command('one', one)); registry.register(command('two', two));
    const path = await file([{ command: 'one', args: { value: 1 } }, { command: 'two', args: { value: 2 } }]);

    const result = await runCommandFiles([path], registry, runtime());

    expect(result).toEqual([{ command: 'one', result: { value: 1 } }, { command: 'two', result: { value: 2 } }]);
    expect(one.mock.invocationCallOrder[0]).toBeLessThan(two.mock.invocationCallOrder[0]);
  });

  it('rejects malformed documents and stops after a schema-invalid entry without running it', async () => {
    await expect(readCommandFile(await file({ command: 7 }))).rejects.toMatchObject({ code: 'COMMAND_ERROR', details: { errors: expect.any(Array) } });
    const run = vi.fn(); const registry = new InMemoryCommandRegistry(); registry.register(command('safe', run, { type: 'object', required: ['value'], properties: { value: { type: 'string' } }, additionalProperties: false }));

    await expect(runCommandFiles([await file({ command: 'safe', args: { value: 4 } })], registry, runtime())).rejects.toMatchObject({ code: 'COMMAND_SCHEMA_VALIDATION_FAILED' });
    expect(run).not.toHaveBeenCalled();
  });

  it('returns a command-not-found failure with the failing array index', async () => {
    const registry = new InMemoryCommandRegistry();
    await expect(runCommandFiles([await file([{ command: 'missing', args: {} }])], registry, runtime())).rejects.toMatchObject({ code: 'COMMAND_NOT_FOUND', details: { index: 0, command: 'missing' } });
    await expect(runCommandFiles([await file([{ command: 'missing', args: {} }])], registry, runtime())).rejects.toThrow(CommandFileError);
  });

  it('uses the supplied startup context without resolving or creating a replacement context', async () => {
    const observed = vi.fn(async (_input, context: VdbCommandContext) => ({ moduleRegistry: context.moduleRegistry, namespace: context.namespace, dryRun: context.dryRun, jsonMode: context.jsonMode }));
    const registry = new InMemoryCommandRegistry(); registry.register(command('governed', observed));
    const runtimeContext = { namespace: 'startup', moduleRegistry: { marker: 'loaded-at-startup' } } as unknown as VdbCommandContext;
    const resolveConfig = vi.fn(); const createContext = vi.fn();

    const result = await runCommandFiles([await file({ command: 'governed', args: { namespace: 'entry' } })], registry, { runtimeContext, dryRun: true, resolveConfig: resolveConfig as never, createContext: createContext as never });

    expect(resolveConfig).not.toHaveBeenCalled(); expect(createContext).not.toHaveBeenCalled();
    expect(observed).toHaveBeenCalledOnce();
    expect(result[0]?.result).toEqual({ moduleRegistry: runtimeContext.moduleRegistry, namespace: 'entry', dryRun: true, jsonMode: true });
    expect(runtimeContext.namespace).toBe('startup');
  });

  it('executes every registered command because command-file support is universal', async () => {
    const parse = vi.fn(() => ({ accepted: true })); const run = vi.fn(async (input) => input); const registry = new InMemoryCommandRegistry();
    registry.register({ ...command('universal', run), supportsCommandFile: true, parse });

    await expect(runCommandFiles([await file({ command: 'universal', args: {} })], registry, runtime())).resolves.toEqual([{ command: 'universal', result: { accepted: true } }]);
    expect(parse).toHaveBeenCalledOnce(); expect(run).toHaveBeenCalledOnce();
  });

  it('retains result-aware non-zero exit status for HTTP command-file consumers', async () => {
    const registry = new InMemoryCommandRegistry();
    registry.register({ ...command('incomplete', vi.fn(async () => ({ remaining: 1 }))), exitCode: () => 1 });

    await expect(runCommandFiles([await file({ command: 'incomplete', args: {} })], registry, runtime())).resolves.toEqual([
      { command: 'incomplete', result: { remaining: 1 }, exitCode: 1 },
    ]);
  });

  it('preflights endpoint authority before executing any command-file entry', async () => {
    const run = vi.fn(async () => ({ ok: true }));
    const registry = new InMemoryCommandRegistry();
    registry.register({ ...command('admin-action', run), authorityClass: 'admin' });

    await expect(runCommandFiles([await file([{ command: 'admin-action', args: {} }])], registry, { ...runtime(), commandAuthorityClass: 'user' })).rejects.toMatchObject({ code: 'COMMAND_AUTHORITY_DENIED' });
    expect(run).not.toHaveBeenCalled();
  });

  it.each([
    { tagsAny: [7] }, { tagsAll: ['reviewed', 'reviewed'] }, { limit: 0 }, { limit: 1001 }, { mode: 'invalid' }, { unknownFilter: true },
  ])('rejects unsafe search command-file arguments before execution: %o', async (invalid) => {
    const run = vi.fn(); const registry = new InMemoryCommandRegistry();
    registry.register({ ...prepareBuiltinCommand(searchCommand), run });
    await expect(runCommandFiles([await file({ command: 'search', args: { query: 'safe query', ...invalid } })], registry, { runtimeContext: {} as VdbCommandContext })).rejects.toMatchObject({ code: 'COMMAND_SCHEMA_VALIDATION_FAILED', details: { command: 'search' } });
    expect(run).not.toHaveBeenCalled();
  });
});
