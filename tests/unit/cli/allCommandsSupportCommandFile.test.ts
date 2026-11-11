import { describe, expect, it } from 'vitest';
import { discoverCommands } from '../../../src/cli/main.js';

describe('production command-file capability contract', () => {
  it('exposes every discovered built-in command through the shared command-file runner', async () => {
    const commands = await discoverCommands();

    expect(commands.length).toBeGreaterThan(0);
    expect(commands.every((command) => command.supportsCommandFile === true)).toBe(true);
    expect(commands.every((command) => Boolean(command.inputSchema || command.schemaPath))).toBe(true);
  });
});