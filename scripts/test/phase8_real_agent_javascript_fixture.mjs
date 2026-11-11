import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';

const SAFE_PROVIDER_KEYS = Object.freeze(['providerId', 'modelId', 'apiKey']);

export function createP818Identity() {
  return `p818_${randomUUID().replaceAll('-', '').slice(0, 12)}`;
}

export function createP819Identity() {
  return `p819_${randomUUID().replaceAll('-', '').slice(0, 12)}`;
}

export function summarizeProviderSettings(settings = {}) {
  return Object.freeze({
    configured: SAFE_PROVIDER_KEYS.every((key) => typeof settings[key] === 'string' && settings[key].trim().length > 0),
    providerConfigured: Boolean(settings.providerId?.trim()),
    modelConfigured: Boolean(settings.modelId?.trim()),
    apiKeyConfigured: Boolean(settings.apiKey?.trim()),
  });
}

/** Extract the generic candidate receipt from bounded public façade envelopes. */
export function observedCandidateReceipt(value) {
  let candidate = value?.candidate;
  for (let depth = 0; depth < 3 && candidate && typeof candidate === 'object' && 'candidate' in candidate && !Array.isArray(candidate.receipts); depth += 1) candidate = candidate.candidate;
  return candidate;
}

export async function createGitFixture(namespace) {
  if (!/^p81[89]_[a-z0-9]{12}$/.test(namespace)) throw new Error('P8_FIXTURE_NAMESPACE_INVALID');
  const repository = await mkdtemp(join(tmpdir(), `${namespace}-git-`));
  try {
    execFileSync('git', ['init', '-q'], { cwd: repository, stdio: 'ignore' });
    execFileSync('git', ['-c', 'user.name=P818 Fixture', '-c', 'user.email=p818@example.invalid', 'commit', '--allow-empty', '-q', '-m', 'base'], { cwd: repository, stdio: 'ignore' });
    const baseOid = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repository, encoding: 'utf8' }).trim();
    return { namespace, repository, baseOid, teardown: () => teardownGitFixture(repository) };
  } catch (error) {
    await rm(repository, { recursive: true, force: true });
    throw error;
  }
}

export async function teardownGitFixture(repository) {
  if (repository) await rm(repository, { recursive: true, force: true });
  return Object.freeze({ repository, absent: !repository || !existsSync(repository) });
}

export function safeError(error) {
  return String(error?.message ?? error)
    .replace(/(?:password|secret|token|api[_-]?key)\s*[=:]\s*\S+/gi, '[REDACTED]')
    .slice(0, 240);
}

/** Parses bounded JSON trace events without treating terminal formatting as authority. */
export function hasVerboseP819Conversation(output) {
  const values = output.split('\n').flatMap((line) => {
    try {
      const event = JSON.parse(line);
      return typeof event.argumentsPreview === 'string' || typeof event.inputPreview === 'string' ? [event.argumentsPreview ?? event.inputPreview] : [];
    } catch { return []; }
  }).flatMap((preview) => {
    try { return [JSON.parse(preview)]; } catch { return []; }
  });
  return values.some((value) => value?.questionId && value.questionId !== '[REDACTED]' && value.questionText && value.questionText !== '[REDACTED]' && value.rationale && value.rationale !== '[REDACTED]') && values.some((value) => typeof value?.content === 'string' && /^\s*print\(["']Hello World["']\)/.test(value.content));
}

/** Compares only the durable fixture's expected records; framework-owned namespace records are reported, not treated as fixture failures. */
export function inspectFixtureGraph(records, expectedRecords, namespace, persistedRefs = new Map()) {
  const expected = expectedRecords.filter((record) => record.logicalType !== 'clarification-request').map((record) => ({ namespace, logicalId: record.ref.logicalId, logicalType: record.logicalType }));
  const expectedById = new Map(expected.map((record) => [record.logicalId, record]));
  const namespaceRecords = records.filter((record) => record.namespace === namespace);
  const matching = namespaceRecords.filter((record) => expectedById.has(record.logicalId));
  const actualById = new Map(matching.map((record) => [record.logicalId, record]));
  const missingLogicalIds = expected.filter((record) => !actualById.has(record.logicalId)).map((record) => record.logicalId);
  const typeMismatches = expected.filter((record) => actualById.get(record.logicalId)?.logicalType !== record.logicalType).map((record) => ({ logicalId: record.logicalId, expected: record.logicalType, actual: actualById.get(record.logicalId)?.logicalType ?? null }));
  const refMismatches = expected.filter((record) => { const actual = actualById.get(record.logicalId); const expectedRef = persistedRefs.get(record.logicalId); return !expectedRef || expectedRef.namespace !== namespace || expectedRef.logicalId !== record.logicalId || typeof expectedRef.recordId !== 'string' || !Number.isInteger(expectedRef.version) || (actual && actual.currentVersion !== expectedRef.version); }).map((record) => ({ logicalId: record.logicalId, expected: persistedRefs.get(record.logicalId) ?? null, actualVersion: actualById.get(record.logicalId)?.currentVersion ?? null }));
  const frameworkRecords = namespaceRecords.filter((record) => !expectedById.has(record.logicalId));
  return { exact: missingLogicalIds.length === 0 && typeMismatches.length === 0 && refMismatches.length === 0, expectedCount: expected.length, matchedCount: matching.length, namespaceRecordCount: namespaceRecords.length, missingLogicalIds: missingLogicalIds.slice(0, 8), typeMismatches: typeMismatches.slice(0, 8), refMismatches: refMismatches.slice(0, 8), frameworkRecordCount: frameworkRecords.length, frameworkLogicalTypes: [...new Set(frameworkRecords.map((record) => record.logicalType).filter((value) => typeof value === 'string'))].slice(0, 8) };
}

export function exactRef(namespace, logicalId) {
  return Object.freeze({ namespace, logicalId, recordId: `${logicalId}-v1`, version: 1 });
}

export function clarificationSeed(namespace, suffix) {
  const refs = Object.freeze({
    clarification: exactRef(namespace, `clarification_${suffix}`),
    workItem: exactRef(namespace, `work-item_${suffix}`),
    requirement: exactRef(namespace, `requirement_${suffix}`),
    repository: exactRef(namespace, `repository_${suffix}`),
    attempt: exactRef(namespace, `attempt_${suffix}`),
    wait: exactRef(namespace, `wait_${suffix}`),
    profile: exactRef(namespace, `profile_${suffix}`),
  });
  const extension = {
    workItem: refs.workItem,
    requirement: refs.requirement,
    repository: refs.repository,
    branch: 'main',
    phase: 'pre-question',
    attempt: refs.attempt,
    wait: refs.wait,
    intendedAnswerer: { kind: 'human', id: 'p818-human' },
    languagePolicy: { selected: 'javascript', aliases: ['javascript', 'js'] },
    executionRequirement: { profile: refs.profile, roleId: 'sdlc.clarification-author@1', requiredCapabilityIds: ['cap.clarification.read', 'cap.clarification.propose'] },
  };
  const records = [
    { ref: refs.workItem, logicalType: 'work-item', title: 'P8-18 bounded Hello World work item', payload: { kind: 'task', status: 'open' } },
    { ref: refs.requirement, logicalType: 'requirement', title: 'P8-18 Hello World requirement', payload: { kind: 'functional', status: 'draft', acceptanceCriteria: [{ id: 'AC-HELLO-1', statement: 'The selected-language app prints Hello World.' }] } },
    { ref: refs.repository, logicalType: 'repository', title: 'P8-18 repository', payload: { canonicalUrl: 'https://example.invalid/vector.git', objectFormat: 'sha1', defaultBranch: 'main' } },
    { ref: refs.attempt, logicalType: 'workflow-attempt', title: 'P8-18 clarification attempt', payload: { state: 'waiting-for-condition' } },
    { ref: refs.wait, logicalType: 'workflow-wait', title: 'P8-18 human wait', payload: { state: 'waiting' } },
    { ref: refs.profile, logicalType: 'workflow-profile', title: 'P8-18 clarification profile', payload: { lifecycle: 'enabled' } },
    {
      ref: refs.clarification,
      logicalType: 'clarification-request',
      title: 'P8-18 JavaScript language clarification',
      payload: {
        status: 'open',
        requestedBy: { kind: 'human', id: 'p818-human' },
        intendedAnswerer: { kind: 'human', id: 'p818-human' },
        createdAt: new Date().toISOString(),
        questions: [{ questionId: 'language', text: 'Which language should the implementation use?', rationale: 'The bounded command does not select a language.', required: true, answerFormat: 'single-choice', choices: ['javascript', 'python'], affectedRefs: [refs.workItem], blocksGates: ['implementation-start'], state: 'open' }],
        assumptions: [],
        extensions: { 'sdlc.clarification-workflow': extension },
      },
    },
  ];
  return Object.freeze({ refs, records: Object.freeze(records) });
}

/** Python-specific P8-19 seed retaining the same bounded two-language clarification policy. */
export function pythonClarificationSeed(namespace, suffix) {
  const seed = structuredClone(clarificationSeed(namespace, suffix));
  const clarification = seed.records.find((record) => record.logicalType === 'clarification-request');
  const work = seed.records.find((record) => record.logicalType === 'work-item');
  clarification.title = 'P8-19 Python language clarification';
  clarification.payload.requestedBy = { kind: 'human', id: 'p819-human' };
  clarification.payload.intendedAnswerer = { kind: 'human', id: 'p819-human' };
  clarification.payload.extensions['sdlc.clarification-workflow'].intendedAnswerer = { kind: 'human', id: 'p819-human' };
  clarification.payload.extensions['sdlc.clarification-workflow'].languagePolicy = { selected: 'python', aliases: ['python', 'py'] };
  work.title = 'P8-19 bounded Hello World work item';
  return Object.freeze({ refs: Object.freeze(seed.refs), records: Object.freeze(seed.records) });
}