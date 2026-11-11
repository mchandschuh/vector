import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Loads `@cline/sdk` dynamically (it is an optional-at-parse-time runtime
 * dependency: the CLI-surface --dry-run/--help paths must work even if it
 * is not installed). Extracted from `step_iterator.js`'s former
 * module-level `loadSdk` function as part of the OOP prefactor described
 * in `.docs/long-term-planning/automation_orchestrator_design_notes.md`.
 *
 * @param {(message: string, code?: number) => never} fail
 */
export async function loadSdk(fail) {
  try {
    return await import('@cline/sdk');
  } catch (error) {
    fail(
      `Failed to load '@cline/sdk': ${error instanceof Error ? error.message : String(error)}. ` +
      `Run 'npm install' (it is a declared dependency in package.json) and retry.`,
      3,
    );
  }
}

/**
 * Resolves the provider/model/key used by the SDK and CLI-backed automation.
 *
 * Explicit environment variables are preferred so fresh-process audits and
 * operator runs do not depend on a user's persisted Cline profile. The local
 * Cline settings file remains a convenience fallback for existing automation.
 * Secrets are returned only to the in-memory SDK configuration and are never
 * included in manifests, logs, or status artifacts.
 */
export function readDefaultProviderSettings(env = process.env) {
  const providerId = firstNonEmpty(env.CLINE_PROVIDER, env.CLINE_PROVIDER_ID);
  const modelId = firstNonEmpty(env.CLINE_MODEL, env.CLINE_MODEL_ID);
  const explicitApiKey = firstNonEmpty(env.CLINE_API_KEY);

  let persisted = {};
  try {
    const path = join(env.HOME ?? '', '.cline', 'data', 'settings', 'providers.json');
    if (existsSync(path)) {
      const data = JSON.parse(readFileSync(path, 'utf8'));
      const persistedProviderId = providerId ?? data.lastUsedProvider ?? 'openrouter';
      const settings = data.providers?.[persistedProviderId]?.settings ?? {};
      persisted = { providerId: persistedProviderId, modelId: settings.model, apiKey: settings.apiKey };
    }
  } catch {
    // An unreadable local profile must not prevent explicit environment config.
  }

  const resolvedProviderId = providerId ?? persisted.providerId;
  const resolvedModelId = modelId ?? persisted.modelId;
  const providerKeyName = providerApiKeyName(resolvedProviderId);
  const providerApiKey = providerKeyName ? firstNonEmpty(env[providerKeyName]) : undefined;
  const resolvedApiKey = explicitApiKey ?? providerApiKey ?? persisted.apiKey;
  return {
    ...(resolvedProviderId ? { providerId: resolvedProviderId } : {}),
    ...(resolvedModelId ? { modelId: resolvedModelId } : {}),
    ...(resolvedApiKey ? { apiKey: resolvedApiKey } : {}),
  };
}

/**
 * Resolves the credential contract required by an explicitly authorized live audit.
 *
 * Live audits deliberately do not use model environment variables or persisted Cline
 * profiles. Each owner supplies its checked-in model separately; this function supplies
 * only the shared provider and API key and fails closed when either is absent.
 */
export function readExplicitLiveProviderSettings(env = process.env) {
  const providerId = firstNonEmpty(env.CLINE_PROVIDER);
  const apiKey = firstNonEmpty(env.CLINE_API_KEY);
  if (!providerId || !apiKey) throw new Error('CLINE_EXPLICIT_LIVE_CONFIGURATION_REQUIRED');
  return { providerId, apiKey };
}

function firstNonEmpty(...values) {
  return values.find((value) => typeof value === 'string' && value.trim())?.trim();
}

function providerApiKeyName(providerId) {
  const normalized = String(providerId ?? '').trim().toLowerCase();
  if (normalized === 'openrouter') return 'OPENROUTER_API_KEY';
  if (normalized === 'anthropic') return 'ANTHROPIC_API_KEY';
  if (normalized === 'openai' || normalized === 'openai-native') return 'OPENAI_API_KEY';
  return undefined;
}
