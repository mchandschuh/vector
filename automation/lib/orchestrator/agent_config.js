import { existsSync, readFileSync, statSync } from 'node:fs';

import { resolveRepositoryPath, sha256, utf8ByteLength } from './handoff_artifacts.js';

export const PROCESS_SKILL_PATH = '.cline/skills/process/SKILL.md';
export const DEFAULT_PROVIDER = 'openrouter';

function assert(condition, message) {
  if (!condition) throw new Error(`Invalid agent configuration: ${message}`);
}

function optionalString(value, name) {
  assert(value === undefined || value === null || (typeof value === 'string' && value.trim()), `${name} must be a non-empty string when set.`);
  return typeof value === 'string' ? value.trim() : null;
}

function normalizeSkillPaths(paths, name) {
  assert(paths === undefined || Array.isArray(paths), `${name} must be an array when set.`);
  return (paths ?? []).map((path, index) => {
    assert(typeof path === 'string' && path.trim(), `${name}[${index}] must be a non-empty string.`);
    return path.trim();
  });
}

function loadSkill(root, configuredPath) {
  const path = resolveRepositoryPath(root, configuredPath);
  assert(existsSync(path), `skill file does not exist: ${configuredPath}`);
  assert(statSync(path).isFile(), `skill path is not a file: ${configuredPath}`);
  const content = readFileSync(path, 'utf8');
  return { configuredPath, path, content, utf8Bytes: utf8ByteLength(content), sha256: sha256(content) };
}

/** Renders exact host-loaded instructions in every direct role prompt. */
export function renderLoadedSkills(skills) {
  return [
    '--- REQUIRED LOADED SKILLS ---',
    ...skills.flatMap((skill) => [`### ${skill.configuredPath}`, skill.content]),
    '--- END REQUIRED LOADED SKILLS ---',
  ].join('\n');
}

/** Removes raw contents before a role result/manifests crosses a handoff boundary. */
export function describeLoadedSkills(skills) {
  return skills.map(({ configuredPath, path, utf8Bytes, sha256: digest }) => ({ configuredPath, path, utf8Bytes, sha256: digest }));
}

/**
 * Resolves one direct role's common policy. Stage scalar values override base
 * values. A present stage skills array replaces base skills, while the process
 * skill is always prepended and path-deduplicated as a mandatory baseline.
 */
export function resolveAgentConfig({ root, base = {}, stage = {}, defaultProviderSettings = {} }) {
  assert(base && typeof base === 'object' && !Array.isArray(base), 'base must be an object.');
  assert(stage && typeof stage === 'object' && !Array.isArray(stage), 'stage must be an object.');
  assert(defaultProviderSettings && typeof defaultProviderSettings === 'object' && !Array.isArray(defaultProviderSettings), 'defaultProviderSettings must be an object.');
  const baseSkills = normalizeSkillPaths(base.skills, 'base.skills');
  const stageSkills = normalizeSkillPaths(stage.skills, 'stage.skills');
  const configuredSkills = stage.skills === undefined ? baseSkills : stageSkills;
  const uniquePaths = [...new Set([PROCESS_SKILL_PATH, ...configuredSkills])];
  return {
    // Direct pipeline configurations commonly select an OpenRouter model at
    // each stage while relying on the established OpenRouter provider. The
    // SDK requires providerId to be a string, so never propagate null when
    // neither policy layer selected an explicit provider.
    provider: optionalString(stage.provider ?? base.provider, 'provider') ?? optionalString(defaultProviderSettings.providerId, 'defaultProviderSettings.providerId') ?? DEFAULT_PROVIDER,
    model: optionalString(stage.model ?? base.model, 'model') ?? optionalString(defaultProviderSettings.modelId, 'defaultProviderSettings.modelId'),
    thinking: optionalString(stage.thinking ?? base.thinking, 'thinking'),
    // This value is used only by the in-memory SDK start configuration. Do
    // not add it to role manifests, logs, prompts, status, or summaries.
    apiKey: optionalString(defaultProviderSettings.apiKey, 'defaultProviderSettings.apiKey') ?? '',
    skills: uniquePaths.map((path) => loadSkill(root, path)),
  };
}