import { afterEach, describe, expect, it } from 'vitest';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CustomCommandModuleError, loadCustomCommandModules } from '../../../src/core/cli/customCommandLoader.js';

const directories: string[] = [];
afterEach(async () => { await Promise.all(directories.splice(0).map((path) => rm(path, { recursive: true, force: true }))); });
async function moduleFile(source: string): Promise<string> { const directory = await mkdtemp(join(tmpdir(), 'vdb-custom-module-')); directories.push(directory); const path = join(directory, 'hello.command.mjs'); await writeFile(path, source); return directory; }

describe('custom command module loader', () => {
  it('loads compatible modules with provenance metadata', async () => {
    const directory = await moduleFile(`export const hello = { apiVersion: 1, name: 'hello', command: 'hello', describe: 'hello', supportsCommandFile: true, inputSchema: { type: 'object' }, builder: y => y, parse: () => ({}), run: async () => ({ hello: true }) };`);
    const modules = await loadCustomCommandModules(directory, ['add']);
    expect(modules).toHaveLength(1);
    expect(modules[0]).toMatchObject({ name: 'hello', moduleSource: 'custom', modulePath: expect.stringContaining('hello.command.mjs') });
  });

  it('rejects duplicate names and command-file modules without input schemas', async () => {
    const duplicate = await moduleFile(`export default { apiVersion: 1, name: 'add', command: 'add', describe: 'x', supportsCommandFile: true, inputSchema: { type: 'object' }, builder: y => y, parse: () => ({}), run: async () => ({}) };`);
    await expect(loadCustomCommandModules(duplicate, ['add'])).rejects.toThrow(CustomCommandModuleError);
    const invalid = await moduleFile(`export default { apiVersion: 1, name: 'bad', command: 'bad', describe: 'x', supportsCommandFile: true, builder: y => y, parse: () => ({}), run: async () => ({}) };`);
    await expect(loadCustomCommandModules(invalid)).rejects.toMatchObject({ details: { reason: expect.stringContaining('must declare inputSchema') } });
  });
});