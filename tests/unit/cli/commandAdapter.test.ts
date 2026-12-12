/**
 * Unit tests for the yargs command adapter.
 */

import { describe, it, expect, vi } from 'vitest';
import { toYargsCommand, type AdapterDeps } from '../../../src/core/cli/commandAdapter.js';
import type { VdbCommandModule } from '../../../src/core/contracts/VdbCommandModule.js';
import type { VdbCommandContext } from '../../../src/core/contracts/VdbCommandContext.js';
import type { VdbResolvedConfig } from '../../../src/core/config/configTypes.js';
import { JsonOutputFormatter } from '../../../src/core/contracts/OutputFormatter.js';
import { DefaultErrorMapper } from '../../../src/core/contracts/ErrorMapper.js';
import { ModuleUnavailableError } from '../../../src/core/contracts/index.js';

function makeConfig(): VdbResolvedConfig {
  return {
    database: { host: 'localhost', port: 5432, database: 'vdb_test', user: 'postgres', password: '', ssl: false },
    embedding: { provider: 'openrouter', model: 'm', dimensions: 1536 },
    logging: { level: 'info', format: 'text' },
    resolvedAt: new Date(),
    cwd: '/tmp/project',
  };
}

/**
 * Build a fake context plus the deps that feed it into the adapter.
 */
function makeDeps(overrides: { jsonMode?: boolean } = {}): {
  deps: AdapterDeps;
  out: string[];
  err: string[];
  exitCodes: number[];
  closed: () => boolean;
  capturedJsonMode: () => boolean | undefined;
  capturedNamespace: () => string | undefined;
} {
  const out: string[] = [];
  const err: string[] = [];
  const exitCodes: number[] = [];
  let isClosed = false;
  let capturedJsonMode: boolean | undefined;
  let capturedNamespace: string | undefined;

  const context = {
    formatter: new JsonOutputFormatter(),
    errors: new DefaultErrorMapper(),
  } as unknown as VdbCommandContext;

  const deps: AdapterDeps = {
    cwd: '/tmp/project',
    resolveConfig: async () => makeConfig(),
    createContext: (options) => {
      capturedJsonMode = options.jsonMode;
      capturedNamespace = options.namespace;
      return {
        context,
        async close() {
          isClosed = true;
        },
      };
    },
    writeOut: (t) => out.push(t),
    writeErr: (t) => err.push(t),
    onError: (code) => exitCodes.push(code),
  };

  void overrides;
  return { deps, out, err, exitCodes, closed: () => isClosed, capturedJsonMode: () => capturedJsonMode, capturedNamespace: () => capturedNamespace };
}

function makeModule(impl: Partial<VdbCommandModule> = {}): VdbCommandModule {
  return {
    apiVersion: 1,
    name: 'demo',
    command: 'demo',
    describe: 'demo command',
    supportsCommandFile: true,
    builder: (yargs) => yargs,
    parse: (argv) => argv,
    run: async () => ({ ok: true }),
    ...impl,
  };
}

describe('toYargsCommand', () => {
  it('exposes command metadata from the module', () => {
    const yc = toYargsCommand(makeModule());
    expect(yc.command).toBe('demo');
    expect(yc.describe).toBe('demo command');
  });

  it('runs parse then run and writes the formatted result', async () => {
    const { deps, out, err, exitCodes, closed } = makeDeps();
    const parse = vi.fn((argv) => ({ value: (argv as { value?: number }).value }));
    const run = vi.fn(async (input: { value?: number }) => ({ doubled: (input.value ?? 0) * 2 }));

    const yc = toYargsCommand(makeModule({ parse, run }), deps);
    await (yc.handler as (argv: unknown) => Promise<void>)({ value: 21 });

    expect(parse).toHaveBeenCalledOnce();
    expect(run).toHaveBeenCalledOnce();
    expect(out).toHaveLength(1);
    expect(JSON.parse(out[0])).toEqual({ doubled: 42 });
    expect(err).toHaveLength(0);
    expect(exitCodes).toHaveLength(0);
    expect(closed()).toBe(true);
  });

  it('passes json mode through to the context factory', async () => {
    const { deps, capturedJsonMode } = makeDeps();
    const yc = toYargsCommand(makeModule(), deps);

    await (yc.handler as (argv: unknown) => Promise<void>)({ json: true });

    expect(capturedJsonMode()).toBe(true);
  });

  it('resolves namespace with CLI option precedence over VDB_NAMESPACE', async () => {
    const original = process.env.VDB_NAMESPACE;
    process.env.VDB_NAMESPACE = 'from-env';
    try {
      const { deps, capturedNamespace } = makeDeps();
      const yc = toYargsCommand(makeModule(), deps);
      await (yc.handler as (argv: unknown) => Promise<void>)({ namespace: 'from-cli' });
      expect(capturedNamespace()).toBe('from-cli');
    } finally {
      if (original === undefined) delete process.env.VDB_NAMESPACE;
      else process.env.VDB_NAMESPACE = original;
    }
  });

  it('does not treat a command-local repeatable namespace option as global context', async () => {
    const { deps, capturedNamespace } = makeDeps();
    const yc = toYargsCommand(makeModule(), deps);

    await (yc.handler as (argv: unknown) => Promise<void>)({ namespace: ['first', 'second'] });

    expect(capturedNamespace()).toBe('default');
  });

  it('uses VDB_NAMESPACE then the default fallback when no CLI namespace is supplied', async () => {
    const original = process.env.VDB_NAMESPACE;
    try {
      process.env.VDB_NAMESPACE = 'from-env';
      const fromEnv = makeDeps();
      await (toYargsCommand(makeModule(), fromEnv.deps).handler as (argv: unknown) => Promise<void>)({});
      expect(fromEnv.capturedNamespace()).toBe('from-env');

      delete process.env.VDB_NAMESPACE;
      const fallback = makeDeps();
      await (toYargsCommand(makeModule(), fallback.deps).handler as (argv: unknown) => Promise<void>)({});
      expect(fallback.capturedNamespace()).toBe('default');
    } finally {
      if (original === undefined) delete process.env.VDB_NAMESPACE;
      else process.env.VDB_NAMESPACE = original;
    }
  });

  it('maps errors, writes a formatted error, and exits non-zero', async () => {
    const { deps, out, err, exitCodes, closed } = makeDeps();
    const run = vi.fn(async () => {
      throw new Error('record not found');
    });

    const yc = toYargsCommand(makeModule({ run }), deps);
    await (yc.handler as (argv: unknown) => Promise<void>)({});

    expect(out).toHaveLength(0);
    expect(err).toHaveLength(1);
    const mapped = JSON.parse(err[0]);
    // Error format is now { error: 'CODE', message: '...' }
    expect(mapped.error).toBe('NOT_FOUND');
    expect(exitCodes).toEqual([1]);
    // Context must still be closed even on failure.
    expect(closed()).toBe(true);
  });

  it('writes one structured JSON error to stdout without diagnostic output in JSON mode', async () => {
    const { deps, out, err, exitCodes } = makeDeps();
    const yc = toYargsCommand(makeModule({ run: async () => { throw new Error('record not found'); } }), deps);

    await (yc.handler as (argv: unknown) => Promise<void>)({ json: true });

    expect(err).toEqual([]);
    expect(JSON.parse(out[0])).toMatchObject({ error: 'NOT_FOUND' });
    expect(exitCodes).toEqual([1]);
  });

  it('preserves typed module error code and details in the JSON CLI envelope', async () => {
    const { deps, out, exitCodes } = makeDeps();
    const yc = toYargsCommand(makeModule({ run: async () => { throw new ModuleUnavailableError({ moduleId: 'sample', namespace: 'default', operation: 'install' }); } }), deps);
    await (yc.handler as (argv: unknown) => Promise<void>)({ json: true });
    expect(JSON.parse(out[0])).toMatchObject({ error: 'MODULE_UNAVAILABLE', details: { moduleId: 'sample', namespace: 'default', operation: 'install' } });
    expect(exitCodes).toEqual([1]);
  });

  it('rejects normalized inputs that violate a declared JSON schema before run', async () => {
    const { deps, out, exitCodes } = makeDeps();
    const run = vi.fn(async () => ({ shouldNotRun: true }));
    const module = makeModule({ inputSchema: { type: 'object', required: ['count'], properties: { count: { type: 'integer', minimum: 1 } }, additionalProperties: false }, parse: () => ({ count: 0 }), run });

    await (toYargsCommand(module, deps).handler as (argv: unknown) => Promise<void>)({ json: true });

    expect(run).not.toHaveBeenCalled();
    expect(JSON.parse(out[0])).toMatchObject({ error: 'COMMAND_SCHEMA_VALIDATION_FAILED', details: { command: 'demo' } });
    expect(exitCodes).toEqual([1]);
  });

  it('borrows a runtime context without resolving, rebuilding, or closing it', async () => {
    const runtimeContext = { namespace: 'default', formatter: new JsonOutputFormatter(), errors: new DefaultErrorMapper() } as unknown as VdbCommandContext;
    const resolveConfig = vi.fn(); const createContext = vi.fn(); const output: string[] = [];
    await (toYargsCommand(makeModule(), { runtimeContext, resolveConfig, createContext, writeOut: (value) => output.push(value), onError: vi.fn() }).handler as (argv: unknown) => Promise<void>)({ json: true, namespace: 'other' });
    expect(resolveConfig).not.toHaveBeenCalled(); expect(createContext).not.toHaveBeenCalled(); expect(output).toHaveLength(1);
  });
});
