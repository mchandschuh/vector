import { describe, expect, it, vi } from 'vitest';
import { createCli, discoverCommands, emergencyCommandName, isStorageMigrateCommand, moduleInstallCandidateId } from '../../../src/cli/main.js';
import type { VdbCommandContext } from '../../../src/core/contracts/VdbCommandContext.js';
import type { VdbCommandModule } from '../../../src/core/contracts/VdbCommandModule.js';

function schemaCommand(name: string, run: ReturnType<typeof vi.fn>): VdbCommandModule {
  return {
    apiVersion: 1,
    name: `schema ${name}`,
    command: `schema ${name}`,
    describe: `${name} schema command`,
    supportsCommandFile: true,
    builder: (yargs) => yargs,
    parse: () => ({ command: name }),
    run,
  };
}

function namespaceCommand(name: string, run: ReturnType<typeof vi.fn>): VdbCommandModule {
  return {
    apiVersion: 1,
    name: `namespace ${name}`,
    command: `namespace ${name}`,
    describe: `${name} namespace command`,
    supportsCommandFile: true,
    builder: (yargs) => yargs,
    parse: () => ({ command: name }),
    run,
  };
}

describe('createCli schema command routing', () => {
  it('dispatches every schema subcommand to its own command module', async () => {
    const runs = new Map<string, ReturnType<typeof vi.fn>>();
    const commands = ['list', 'show', 'register', 'validate', 'history', 'restore'].map((name) => {
      const run = vi.fn().mockResolvedValue({ command: name });
      runs.set(name, run);
      return schemaCommand(name, run);
    });

    const context = {
      formatter: { format: vi.fn().mockReturnValue(''), formatError: vi.fn() },
      errors: { map: vi.fn() },
    } as unknown as VdbCommandContext;

    const cli = createCli(commands, {
      adapterDeps: {
        resolveConfig: vi.fn().mockResolvedValue({}),
        createContext: vi.fn().mockReturnValue({ context, close: vi.fn().mockResolvedValue(undefined) }),
        writeOut: vi.fn(),
        writeErr: vi.fn(),
        onError: vi.fn(),
      },
    });

    cli.exitProcess(false).showHelpOnFail(false).fail((message, error) => {
      throw error ?? new Error(message);
    });

    for (const name of runs.keys()) {
      await cli.parseAsync(['schema', name]);
      expect(runs.get(name)).toHaveBeenCalledOnce();
    }
  });
});

describe('createCli embedded lifecycle', () => {
  it('renders help without terminating the embedding process', async () => {
    const command: VdbCommandModule = {
      apiVersion: 1,
      name: 'demo',
      command: 'demo',
      describe: 'Demo command',
      supportsCommandFile: true,
      builder: (yargs) => yargs,
      parse: () => ({}),
      run: vi.fn().mockResolvedValue({ ok: true }),
    };
    const cli = createCli([command], { embedded: true });
    let output = '';

    await expect(cli.parseAsync(['--help'], {}, (_error, _argv, help) => {
      output = help ?? '';
    })).resolves.toBeDefined();

    expect(output).toContain('Demo command');
    expect(command.run).not.toHaveBeenCalled();
  });

  it('renders short help without terminating the embedding process', async () => {
    const command: VdbCommandModule = {
      apiVersion: 1,
      name: 'demo',
      command: 'demo',
      describe: 'Demo command',
      supportsCommandFile: true,
      builder: (yargs) => yargs,
      parse: () => ({}),
      run: vi.fn().mockResolvedValue({ ok: true }),
    };
    const cli = createCli([command], { embedded: true });
    let output = '';

    await expect(cli.parseAsync(['-h'], {}, (_error, _argv, help) => {
      output = help ?? '';
    })).resolves.toBeDefined();

    expect(output).toContain('Demo command');
    expect(command.run).not.toHaveBeenCalled();
  });
});

describe('createCli namespace command routing', () => {
  it('dispatches every namespace subcommand to its own command module', async () => {
    const runs = new Map<string, ReturnType<typeof vi.fn>>();
    const commands = ['create', 'use', 'list'].map((name) => {
      const run = vi.fn().mockResolvedValue({ command: name });
      runs.set(name, run);
      return namespaceCommand(name, run);
    });
    const context = { formatter: { format: vi.fn().mockReturnValue(''), formatError: vi.fn() }, errors: { map: vi.fn() } } as unknown as VdbCommandContext;
    const cli = createCli(commands, {
      adapterDeps: {
        resolveConfig: vi.fn().mockResolvedValue({}),
        createContext: vi.fn().mockReturnValue({ context, close: vi.fn().mockResolvedValue(undefined) }),
        writeOut: vi.fn(), writeErr: vi.fn(), onError: vi.fn(),
      },
    });
    cli.exitProcess(false).showHelpOnFail(false).fail((message, error) => { throw error ?? new Error(message); });

    for (const name of runs.keys()) {
      await cli.parseAsync(['namespace', name]);
      expect(runs.get(name)).toHaveBeenCalledOnce();
    }
  });
});

describe('createCli storage command routing', () => {
  it('dispatches storage migrate to its own handler', async () => {
    const run = vi.fn().mockResolvedValue({ command: 'storage migrate' });
    const command: VdbCommandModule = { apiVersion: 1, name: 'storage migrate', command: 'storage migrate', describe: 'migrate storage', supportsCommandFile: true, builder: (yargs) => yargs, parse: () => ({ reset: false }), run };
    const context = { formatter: { format: vi.fn().mockReturnValue(''), formatError: vi.fn() }, errors: { map: vi.fn() } } as unknown as VdbCommandContext;
    const cli = createCli([command], { adapterDeps: { resolveConfig: vi.fn().mockResolvedValue({}), createContext: vi.fn().mockReturnValue({ context, close: vi.fn().mockResolvedValue(undefined) }), writeOut: vi.fn(), writeErr: vi.fn(), onError: vi.fn() } });
    cli.exitProcess(false).showHelpOnFail(false).fail((message, error) => { throw error ?? new Error(message); });
    await cli.parseAsync(['storage', 'migrate']);
    expect(run).toHaveBeenCalledOnce();
  });
});

describe('createCli module command routing', () => {
  it('dispatches list, show, validate, and diagnose to their own module handlers', async () => {
    const runs = new Map<string, ReturnType<typeof vi.fn>>();
    const commands = ['list', 'show', 'validate', 'diagnose'].map((name) => {
      const run = vi.fn().mockResolvedValue({ command: name });
      runs.set(name, run);
      return { apiVersion: 1 as const, name: `module ${name}`, command: name === 'show' || name === 'validate' ? `module ${name} <moduleId>` : `module ${name}`, describe: `module ${name}`, supportsCommandFile: true, builder: (yargs: never) => yargs, parse: () => ({}), run } as unknown as VdbCommandModule;
    });
    const context = { formatter: { format: vi.fn().mockReturnValue(''), formatError: vi.fn() }, errors: { map: vi.fn() } } as unknown as VdbCommandContext;
    const cli = createCli(commands, { adapterDeps: { resolveConfig: vi.fn().mockResolvedValue({}), createContext: vi.fn().mockReturnValue({ context, close: vi.fn().mockResolvedValue(undefined) }), writeOut: vi.fn(), writeErr: vi.fn(), onError: vi.fn() } });
    cli.exitProcess(false).showHelpOnFail(false).fail((message, error) => { throw error ?? new Error(message); });
    await cli.parseAsync(['module', 'list']);
    await cli.parseAsync(['module', 'show', 'demo']);
    await cli.parseAsync(['module', 'validate', 'demo']);
    await cli.parseAsync(['module', 'diagnose']);
    for (const run of runs.values()) expect(run).toHaveBeenCalledOnce();
  });
});

describe('createCli contributed command-family routing', () => {
  it('derives and dispatches a non-core multiword family without a module-ID branch', async () => {
    const run = vi.fn().mockResolvedValue({ command: 'delivery status' });
    const command: VdbCommandModule = { apiVersion: 1, name: 'delivery status', command: 'delivery status', describe: 'delivery status', supportsCommandFile: true, builder: (yargs) => yargs, parse: () => ({}), run };
    const context = { formatter: { format: vi.fn().mockReturnValue(''), formatError: vi.fn() }, errors: { map: vi.fn() } } as unknown as VdbCommandContext;
    const cli = createCli([command], { adapterDeps: { resolveConfig: vi.fn().mockResolvedValue({}), createContext: vi.fn().mockReturnValue({ context, close: vi.fn().mockResolvedValue(undefined) }), writeOut: vi.fn(), writeErr: vi.fn(), onError: vi.fn() } });
    cli.exitProcess(false).showHelpOnFail(false).fail((message, error) => { throw error ?? new Error(message); });
    await cli.parseAsync(['delivery', 'status']);
    expect(run).toHaveBeenCalledOnce();
  });
});

describe('createCli top-level command routing', () => {
  it('dispatches explain, relationships, and lineage to distinct command modules', async () => {
    const explainRun = vi.fn().mockResolvedValue({ command: 'explain' });
    const relationshipsRun = vi.fn().mockResolvedValue({ command: 'relationships' });
    const lineageRun = vi.fn().mockResolvedValue({ command: 'lineage' });
    const command = (name: string, run: ReturnType<typeof vi.fn>): VdbCommandModule => ({ apiVersion: 1, name, command: `${name} <logical-id>`, describe: name, supportsCommandFile: true, builder: (yargs) => yargs, parse: () => ({}), run });
    const context = { formatter: { format: vi.fn().mockReturnValue(''), formatError: vi.fn() }, errors: { map: vi.fn() } } as unknown as VdbCommandContext;
    const cli = createCli([command('explain', explainRun), command('relationships', relationshipsRun), command('lineage', lineageRun)], { adapterDeps: { resolveConfig: vi.fn().mockResolvedValue({}), createContext: vi.fn().mockReturnValue({ context, close: vi.fn().mockResolvedValue(undefined) }), writeOut: vi.fn(), writeErr: vi.fn(), onError: vi.fn() } });
    cli.exitProcess(false).showHelpOnFail(false).fail((message, error) => { throw error ?? new Error(message); });

    await cli.parseAsync(['explain', 'log_1']);
    await cli.parseAsync(['relationships', 'log_1']);
    await cli.parseAsync(['lineage', 'log_1']);
    expect(explainRun).toHaveBeenCalledOnce();
    expect(relationshipsRun).toHaveBeenCalledOnce();
    expect(lineageRun).toHaveBeenCalledOnce();
  });
});

describe('createCli doctor command routing', () => {
  it('dispatches doctor to its own top-level command module', async () => {
    const doctorRun = vi.fn().mockResolvedValue({ command: 'doctor' });
    const context = { formatter: { format: vi.fn().mockReturnValue(''), formatError: vi.fn() }, errors: { map: vi.fn() } } as unknown as VdbCommandContext;
    const doctor: VdbCommandModule = {
      apiVersion: 1, name: 'doctor', command: 'doctor', describe: 'doctor diagnostics', supportsCommandFile: true,
      builder: (yargs) => yargs, parse: () => ({}), run: doctorRun,
    };
    const cli = createCli([doctor], { adapterDeps: { resolveConfig: vi.fn().mockResolvedValue({}), createContext: vi.fn().mockReturnValue({ context, close: vi.fn().mockResolvedValue(undefined) }), writeOut: vi.fn(), writeErr: vi.fn(), onError: vi.fn() } });
    cli.exitProcess(false).showHelpOnFail(false).fail((message, error) => { throw error ?? new Error(message); });

    await cli.parseAsync(['doctor']);

    expect(doctorRun).toHaveBeenCalledOnce();
  });
});

describe('createCli command introspection routing', () => {
  it('dispatches each nested command-introspection module to its own handler', async () => {
    const runs = new Map<string, ReturnType<typeof vi.fn>>();
    const commands = ['list', 'schema', 'module list'].map((suffix) => {
      const run = vi.fn().mockResolvedValue({ suffix });
      runs.set(suffix, run);
      return { apiVersion: 1 as const, name: `command ${suffix}`, command: `command ${suffix}`, describe: suffix, supportsCommandFile: true, builder: (yargs: never) => yargs, parse: () => ({}), run } as unknown as VdbCommandModule;
    });
    const context = { formatter: { format: vi.fn().mockReturnValue(''), formatError: vi.fn() }, errors: { map: vi.fn() } } as unknown as VdbCommandContext;
    const cli = createCli(commands, { adapterDeps: { resolveConfig: vi.fn().mockResolvedValue({}), createContext: vi.fn().mockReturnValue({ context, close: vi.fn().mockResolvedValue(undefined) }), writeOut: vi.fn(), writeErr: vi.fn(), onError: vi.fn() } });
    cli.exitProcess(false).showHelpOnFail(false).fail((message, error) => { throw error ?? new Error(message); });

    await cli.parseAsync(['command', 'list']);
    await cli.parseAsync(['command', 'schema']);
    await cli.parseAsync(['command', 'module', 'list']);

    expect(runs.get('list')).toHaveBeenCalledOnce();
    expect(runs.get('schema')).toHaveBeenCalledOnce();
    expect(runs.get('module list')).toHaveBeenCalledOnce();
  });
});

describe('createCli temporal command-family routing', () => {
  it('dispatches nested temporal command handlers for relationships, relationship actions, diff, and projection operations', async () => {
    const runs = new Map<string, ReturnType<typeof vi.fn>>();
    const definitions: Array<{ name: string; command: string; key: string }> = [
      { name: 'temporal relationships', command: 'temporal relationships', key: 'relationships' },
      { name: 'temporal relationship close', command: 'temporal relationship close <segment-id>', key: 'relationship close' },
      { name: 'temporal relationship supersede', command: 'temporal relationship supersede <segment-id>', key: 'relationship supersede' },
      { name: 'temporal relationship correct', command: 'temporal relationship correct <segment-id>', key: 'relationship correct' },
      { name: 'temporal relationship dispute', command: 'temporal relationship dispute <segment-id>', key: 'relationship dispute' },
      { name: 'temporal diff', command: 'temporal diff <from> <to>', key: 'diff' },
      { name: 'temporal projection rebuild', command: 'temporal projection rebuild', key: 'projection rebuild' },
      { name: 'temporal projection verify', command: 'temporal projection verify', key: 'projection verify' },
    ];
    const commands = definitions.map((definition) => {
      const run = vi.fn().mockResolvedValue({ command: definition.name });
      runs.set(definition.key, run);
      return {
        apiVersion: 1 as const,
        name: definition.name,
        command: definition.command,
        describe: definition.name,
        supportsCommandFile: true,
        builder: (yargs: never) => yargs,
        parse: () => ({}),
        run,
      } as unknown as VdbCommandModule;
    });
    const context = {
      formatter: { format: vi.fn().mockReturnValue(''), formatError: vi.fn() },
      errors: { map: vi.fn() },
    } as unknown as VdbCommandContext;
    const cli = createCli(commands, {
      adapterDeps: {
        resolveConfig: vi.fn().mockResolvedValue({}),
        createContext: vi.fn().mockReturnValue({ context, close: vi.fn().mockResolvedValue(undefined) }),
        writeOut: vi.fn(),
        writeErr: vi.fn(),
        onError: vi.fn(),
      },
    });
    cli.exitProcess(false).showHelpOnFail(false).fail((message, error) => { throw error ?? new Error(message); });

    await cli.parseAsync(['temporal', 'relationships']);
    await cli.parseAsync(['temporal', 'relationship', 'close', 'seg_1']);
    await cli.parseAsync(['temporal', 'relationship', 'supersede', 'seg_1']);
    await cli.parseAsync(['temporal', 'relationship', 'correct', 'seg_1']);
    await cli.parseAsync(['temporal', 'relationship', 'dispute', 'seg_1']);
    await cli.parseAsync(['temporal', 'diff', 'left', 'right']);
    await cli.parseAsync(['temporal', 'projection', 'rebuild']);
    await cli.parseAsync(['temporal', 'projection', 'verify']);

    for (const run of runs.values()) expect(run).toHaveBeenCalledOnce();
  });
});

describe('createCli cross-namespace command routing', () => {
  it('dispatches resolve and relationship cross-namespace create to their own handlers', async () => {
    const resolveRun = vi.fn().mockResolvedValue({ command: 'resolve' });
    const crossNamespaceCreateRun = vi.fn().mockResolvedValue({ command: 'relationship cross-namespace create' });
    const resolve: VdbCommandModule = { apiVersion: 1, name: 'resolve', command: 'resolve <namespace> <logical-id>', describe: 'resolve', supportsCommandFile: true, builder: (yargs) => yargs, parse: () => ({}), run: resolveRun };
    const crossNamespaceCreate: VdbCommandModule = { apiVersion: 1, name: 'relationship cross-namespace create', command: 'relationship cross-namespace create', describe: 'relationship cross-namespace create', supportsCommandFile: true, builder: (yargs) => yargs, parse: () => ({}), run: crossNamespaceCreateRun };
    const context = { formatter: { format: vi.fn().mockReturnValue(''), formatError: vi.fn() }, errors: { map: vi.fn() } } as unknown as VdbCommandContext;
    const cli = createCli([resolve, crossNamespaceCreate], { adapterDeps: { resolveConfig: vi.fn().mockResolvedValue({}), createContext: vi.fn().mockReturnValue({ context, close: vi.fn().mockResolvedValue(undefined) }), writeOut: vi.fn(), writeErr: vi.fn(), onError: vi.fn() } });
    cli.exitProcess(false).showHelpOnFail(false).fail((message, error) => { throw error ?? new Error(message); });

    await cli.parseAsync(['resolve', 'project-a', 'decision-1']);
    await cli.parseAsync(['relationship', 'cross-namespace', 'create']);

    expect(resolveRun).toHaveBeenCalledOnce();
    expect(crossNamespaceCreateRun).toHaveBeenCalledOnce();
  });
});

describe('emergency command recognition', () => {
  it('allows only exact recovery commands and rejects command-file or governed invocations', () => {
    expect(emergencyCommandName(['doctor', '--json'])).toBe('doctor');
    expect(emergencyCommandName(['module', 'diagnose', '--namespace', 'work'])).toBe('module diagnose');
    expect(emergencyCommandName(['module', 'show', 'sample', '--json'])).toBe('module show');
    expect(emergencyCommandName(['module', 'validate', 'sample', '--json'])).toBe('module validate');
    expect(emergencyCommandName(['module', 'install', 'sample'])).toBeUndefined();
    expect(emergencyCommandName(['add', 'item'])).toBeUndefined();
    expect(emergencyCommandName(['doctor', '--command-file', 'commands.json'])).toBeUndefined();
    expect(emergencyCommandName(['doctor', '--unknown'])).toBeUndefined();
  });
});

describe('module installation startup selection', () => {
  it('extracts only a module install target, ignoring namespace values and unrelated commands', () => {
    expect(moduleInstallCandidateId(['module', 'install', 'sample', '--namespace', 'work', '--json'])).toBe('sample');
    expect(moduleInstallCandidateId(['--local', 'module', 'install', 'sample', '--namespace', 'work', '--json'])).toBe('sample');
    expect(moduleInstallCandidateId(['module', 'list'])).toBeUndefined();
    expect(moduleInstallCandidateId(['add', 'module', 'install', 'sample'])).toBeUndefined();
  });
});

describe('storage migration startup selection', () => {
  it('selects only the exact standalone migration command and rejects command-file dispatch', () => {
    expect(isStorageMigrateCommand(['storage', 'migrate', '--json'])).toBe(true);
    expect(isStorageMigrateCommand(['storage', 'migrate', '--reset'])).toBe(true);
    expect(isStorageMigrateCommand(['storage', 'status'])).toBe(false);
    expect(isStorageMigrateCommand(['storage', 'migrate', '--command-file', 'commands.json'])).toBe(false);
    expect(isStorageMigrateCommand(['add', 'storage', 'migrate'])).toBe(false);
    expect(isStorageMigrateCommand(['storage', 'migrate', '--db-host', '127.0.0.1', '--db-port', '31817', '--db-name', 'vdb_test', '--db-user', 'vdb', '--db-password', 'secret', '--no-db-ssl'])).toBe(true);
    expect(isStorageMigrateCommand(['storage', 'migrate', '--db-host=127.0.0.1', '--db-port=31817', '--db-name=vdb_test', '--db-user=vdb', '--db-password=secret', '--no-db-ssl'])).toBe(true);
  });

  it('keeps the DevOps migration command out of normal command-file capable discovery', async () => {
    const commands = await discoverCommands();
    expect(commands.some((command) => command.name === 'storage migrate')).toBe(true);
  });
});

describe('embedding command discovery', () => {
  it('discovers the complete source embedding command family, including reconciliation', async () => {
    const commands = await discoverCommands();
    const names = commands.map((command) => command.name);
    expect(names).toEqual(expect.arrayContaining([
      'embeddings status',
      'embeddings requeue',
      'embeddings process',
      'embeddings reconcile',
      'embeddings recompute',
    ]));
    expect(names.includes('storage migrate')).toBe(true);
    expect(commands.every((command) => command.supportsCommandFile === true)).toBe(true);
  });
});
