#!/usr/bin/env node
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { readDefaultProviderSettings, readExplicitLiveProviderSettings } from '../lib/sdk_loader.js';

const originalHome = process.env.HOME;
const names = [
  'P8_CLINE_PROVIDER', 'P8_CLINE_MODEL', 'P8_CLINE_API_KEY',
  'P9_REQUIREMENT_AUTHOR_PROVIDER', 'P9_REQUIREMENT_AUTHOR_MODEL', 'P9_REQUIREMENT_AUTHOR_API_KEY',
  'CLINE_PROVIDER', 'CLINE_MODEL', 'CLINE_API_KEY',
  'CLINE_PROVIDER_ID', 'CLINE_MODEL_ID',
  'OPENROUTER_API_KEY', 'ANTHROPIC_API_KEY', 'OPENAI_API_KEY',
];
const original = Object.fromEntries(names.map((name) => [name, process.env[name]]));
const home = await mkdtemp(join(tmpdir(), 'vector-sdk-loader-'));

try {
  process.env.HOME = home;
  for (const name of names) delete process.env[name];

  process.env.P8_CLINE_PROVIDER = 'openrouter';
  process.env.P8_CLINE_MODEL = 'env/model';
  process.env.OPENROUTER_API_KEY = 'env-provider-key';
  assert.deepEqual(readDefaultProviderSettings(), {});
  assert.throws(() => readExplicitLiveProviderSettings(), /CLINE_EXPLICIT_LIVE_CONFIGURATION_REQUIRED/);

  process.env.CLINE_PROVIDER = 'openrouter';
  process.env.CLINE_API_KEY = 'generic-key';
  assert.deepEqual(readExplicitLiveProviderSettings(), { providerId: 'openrouter', apiKey: 'generic-key' });
  assert.deepEqual(readDefaultProviderSettings(), { providerId: 'openrouter', apiKey: 'generic-key' });

  delete process.env.CLINE_API_KEY;
  assert.throws(() => readExplicitLiveProviderSettings(), /CLINE_EXPLICIT_LIVE_CONFIGURATION_REQUIRED/);

  for (const name of names) delete process.env[name];
  const settingsDir = join(home, '.cline', 'data', 'settings');
  await mkdir(settingsDir, { recursive: true });
  await writeFile(join(settingsDir, 'providers.json'), JSON.stringify({
    lastUsedProvider: 'anthropic',
    providers: { anthropic: { settings: { model: 'persisted/model', apiKey: 'persisted-key' } } },
  }), 'utf8');
  assert.deepEqual(readDefaultProviderSettings(), {
    providerId: 'anthropic', modelId: 'persisted/model', apiKey: 'persisted-key',
  });
  assert.throws(() => readExplicitLiveProviderSettings(), /CLINE_EXPLICIT_LIVE_CONFIGURATION_REQUIRED/);

  process.env.ANTHROPIC_API_KEY = 'profile-provider-key';
  assert.equal(readDefaultProviderSettings().apiKey, 'profile-provider-key');
  assert.throws(() => readExplicitLiveProviderSettings(), /CLINE_EXPLICIT_LIVE_CONFIGURATION_REQUIRED/);

  delete process.env.ANTHROPIC_API_KEY;
  process.env.P9_REQUIREMENT_AUTHOR_PROVIDER = 'anthropic';
  process.env.P9_REQUIREMENT_AUTHOR_API_KEY = 'role-key';
  assert.deepEqual(readDefaultProviderSettings(), {
    providerId: 'anthropic', modelId: 'persisted/model', apiKey: 'persisted-key',
  });
  assert.throws(() => readExplicitLiveProviderSettings(), /CLINE_EXPLICIT_LIVE_CONFIGURATION_REQUIRED/);

  console.log('SDK provider environment resolution tests passed');
} finally {
  if (originalHome === undefined) delete process.env.HOME;
  else process.env.HOME = originalHome;
  for (const name of names) {
    if (original[name] === undefined) delete process.env[name];
    else process.env[name] = original[name];
  }
  await rm(home, { recursive: true, force: true });
}
