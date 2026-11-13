import { describe, expect, it } from 'vitest';
import {
  assertCliCommandAuthority,
  assertCommandAuthority,
  authorityForCliArgs,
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
});