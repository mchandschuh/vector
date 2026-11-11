import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { resolveConfig } from '../../../src/core/config/resolveConfig.js';

const moduleEnv = [
  'VDB_MODULE_TRUSTED_LOCAL_ROOTS',
  'VDB_MODULE_ALLOW_PACKAGE_RESOLUTION',
  'VDB_MODULE_REQUIRED_INTEGRITY',
] as const;
const embeddingEnv = [
  'VDB_EMBEDDING_PROVIDER',
  'VDB_EMBEDDING_MODEL',
  'VDB_EMBEDDING_API_KEY',
  'VDB_EMBEDDING_BASE_URL',
  'VDB_EMBEDDING_DIMENSIONS',
] as const;
const temporaryDirectories: string[] = [];

async function workspace(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'vector-config-'));
  temporaryDirectories.push(directory);
  return directory;
}

afterEach(async () => {
  for (const _name of [...moduleEnv, ...embeddingEnv]) vi.unstubAllEnvs();
  await Promise.all(temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
});

describe('resolveConfig module trust policy', () => {
  it('defaults to deny all source locations, packages, and missing integrity', async () => {
    const config = await resolveConfig(await workspace());
    expect(config.modules).toEqual({ trustedLocalRoots: [], allowPackageResolution: false, requiredIntegrity: true, installCandidates: [] });
  });

  it('normalizes, deduplicates, and sorts file-configured local roots relative to cwd', async () => {
    const cwd = await workspace();
    await writeFile(join(cwd, '.vdbrc.json'), JSON.stringify({ modules: { trustedLocalRoots: ['./z-root', './a-root', './z-root'], allowPackageResolution: true, requiredIntegrity: false } }));

    const config = await resolveConfig(cwd);
    expect(config.modules).toEqual({ trustedLocalRoots: [resolve(cwd, 'a-root'), resolve(cwd, 'z-root')], allowPackageResolution: true, requiredIntegrity: false, installCandidates: [] });
  });

  it('merges environment module fields individually and lets CLI overrides win', async () => {
    const cwd = await workspace();
    await writeFile(join(cwd, '.vdbrc'), JSON.stringify({ modules: { trustedLocalRoots: ['./file-root'], allowPackageResolution: false, requiredIntegrity: false } }));
    vi.stubEnv('VDB_MODULE_ALLOW_PACKAGE_RESOLUTION', 'true');

    const config = await resolveConfig(cwd, { modules: { trustedLocalRoots: ['./cli-root'], allowPackageResolution: false, requiredIntegrity: true } });
    expect(config.modules).toEqual({ trustedLocalRoots: [resolve(cwd, 'cli-root')], allowPackageResolution: false, requiredIntegrity: true, installCandidates: [] });
  });

  it('resolves the embedding provider configuration from the environment', async () => {
    vi.stubEnv('VDB_EMBEDDING_PROVIDER', 'openrouter');
    vi.stubEnv('VDB_EMBEDDING_MODEL', 'openai/text-embedding-3-small');
    vi.stubEnv('VDB_EMBEDDING_API_KEY', 'test-embedding-key');
    vi.stubEnv('VDB_EMBEDDING_BASE_URL', 'http://embedding.test');
    vi.stubEnv('VDB_EMBEDDING_DIMENSIONS', '1536');

    const config = await resolveConfig(await workspace());

    expect(config.embedding).toEqual({
      provider: 'openrouter',
      model: 'openai/text-embedding-3-small',
      apiKey: 'test-embedding-key',
      baseUrl: 'http://embedding.test',
      dimensions: 1536,
    });
  });

  it.each([
    [{ trustedLocalRoots: ['https://example.test/module'], allowPackageResolution: false, requiredIntegrity: true }, 'filesystem paths'],
    [{ trustedLocalRoots: [''], allowPackageResolution: false, requiredIntegrity: true }, 'filesystem paths'],
    [{ trustedLocalRoots: ['\0bad'], allowPackageResolution: false, requiredIntegrity: true }, 'filesystem paths'],
  ])('rejects invalid root configuration %#', async (modules, message) => {
    await expect(resolveConfig(await workspace(), { modules })).rejects.toThrow(message);
  });

  it('rejects malformed security booleans rather than silently loosening policy', async () => {
    vi.stubEnv('VDB_MODULE_REQUIRED_INTEGRITY', 'yes');
    await expect(resolveConfig(await workspace())).rejects.toThrow('VDB_MODULE_REQUIRED_INTEGRITY must be exactly "true" or "false".');
  });
});