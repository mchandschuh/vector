import { describe, expect, it } from 'vitest';
import {
  assertCliCommandAuthority,
  assertCommandAuthority,
  authorityForCliArgs,
  authorityForCommandFile,
  builtinCommandAuthority,
  CommandAuthorityError,
} from '../../../src/core/cli/commandAuthority.js';
import { InMemoryCommandRegistry } from '../../../src/core/cli/commandRegistry.js';
import { prepareBuiltinCommand } from '../../../src/core/cli/builtinCommandSchemas.js';
import { doctorCommand } from '../../../src/commands/doctor.command.js';
import { moduleInstallCommand } from '../../../src/commands/module-install.command.js';

describe('command authority policy', () => {
  it('classifies built-in operations without relying on endpoint names', () => {
    const registry = new InMemoryCommandRegistry();
    registry.register(prepareBuiltinCommand(doctorCommand));
    registry.register(prepareBuiltinCommand(moduleInstallCommand));
    expect(authorityForCliArgs(['doctor'], registry)).toBe('maintenance');
    expect(authorityForCliArgs(['module', 'install', 'fixture'], registry)).toBe('admin');
  });

  it('rejects a lower-authority endpoint before execution', () => {
    const command = { name: 'module install', authorityClass: 'admin' as const };
    expect(() => assertCommandAuthority(command, 'maintenance')).toThrow(CommandAuthorityError);
  });

  it('rejects local elevation through the server CLI boundary', () => {
    const registry = new InMemoryCommandRegistry();
    expect(() => assertCliCommandAuthority(['--local', 'doctor'], registry, 'user')).toThrow(CommandAuthorityError);
  });

  it('defaults legacy trusted module commands to the least-privileged class', () => {
    const registry = new InMemoryCommandRegistry();
    registry.register({ name: 'legacy command', authorityClass: undefined } as never);
    expect(authorityForCliArgs(['legacy', 'command'], registry)).toBe('user');
  });

  it('recognizes admin commands when explicit database options precede the command', () => {
    const registry = new InMemoryCommandRegistry();
    registry.register({ name: 'namespace delete', authorityClass: 'admin' } as never);
    expect(authorityForCliArgs(['--db-host', '127.0.0.1', '--db-port', '5432', 'namespace', 'delete', 'fixture'], registry)).toBe('admin');
  });

  it('selects the highest authority required by a command file', () => {
    const registry = new InMemoryCommandRegistry();
    registry.register({ name: 'search', authorityClass: 'user' } as never);
    registry.register({ name: 'doctor', authorityClass: 'maintenance' } as never);
    registry.register({ name: 'module install', authorityClass: 'admin' } as never);
    expect(authorityForCommandFile([{ command: 'search' }], registry)).toBe('user');
    expect(authorityForCommandFile([{ command: 'search' }, { command: 'doctor' }], registry)).toBe('maintenance');
    expect(authorityForCommandFile([{ command: 'doctor' }, { command: 'module install' }], registry)).toBe('admin');
  });
});