/**
 * Unit tests for the in-memory command registry.
 */

import { describe, it, expect } from 'vitest';
import { InMemoryCommandRegistry } from '../../../src/core/cli/commandRegistry.js';
import type { VdbCommandModule } from '../../../src/core/contracts/VdbCommandModule.js';

function makeCommand(name: string): VdbCommandModule {
  return {
    apiVersion: 1,
    name,
    command: name,
    describe: `${name} command`,
    supportsCommandFile: true,
    builder: (yargs) => yargs,
    parse: () => ({}),
    run: async () => ({}),
  };
}

describe('InMemoryCommandRegistry', () => {
  it('registers and retrieves commands by name', () => {
    const registry = new InMemoryCommandRegistry();
    const init = makeCommand('init');

    registry.register(init);

    expect(registry.has('init')).toBe(true);
    expect(registry.get('init')).toBe(init);
    expect(registry.has('missing')).toBe(false);
    expect(registry.get('missing')).toBeUndefined();
  });

  it('lists all command names and modules', () => {
    const registry = new InMemoryCommandRegistry();
    registry.register(makeCommand('init'));
    registry.register(makeCommand('add'));

    expect(registry.getNames().sort()).toEqual(['add', 'init']);
    expect(registry.getAll()).toHaveLength(2);
  });

  it('rejects a second command registered under the same name', () => {
    const registry = new InMemoryCommandRegistry();
    const first = makeCommand('init');
    const second = makeCommand('init');

    registry.register(first);
    expect(() => registry.register(second)).toThrow("Duplicate command registration for 'init'");
    expect(registry.get('init')).toBe(first);
  });
});
