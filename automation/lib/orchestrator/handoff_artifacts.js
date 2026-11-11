import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve } from 'node:path';

export const HANDOFF_ARTIFACT_VERSION = 1;
export const HANDOFF_ARTIFACT_KINDS = Object.freeze({
  PLANNER_MEMORY_DUMP: 'planner-memory-dump',
  IMPLEMENTOR_ALLOCATION: 'implementor-allocation',
  ACT_MEMORY_DUMP: 'act-memory-dump',
  IMPLEMENTOR_RESULT: 'implementor-result',
});

function assert(condition, message) {
  if (!condition) throw new Error(`Invalid handoff artifact: ${message}`);
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function assertNonEmptyString(value, name) {
  assert(typeof value === 'string' && value.trim(), `${name} must be a non-empty string.`);
}

function assertPackageId(value) {
  assert(typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(value) && !value.includes('..'), 'package.id must be a safe filename-like identifier.');
}

/** Exact serialized UTF-8 payload size, independent of JavaScript UTF-16 code units. */
export function utf8ByteLength(text) {
  assert(typeof text === 'string', 'UTF-8 byte measurement requires text content.');
  return Buffer.byteLength(text, 'utf8');
}

export function sha256(text) {
  assert(typeof text === 'string', 'SHA-256 digest requires text content.');
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

/** Resolves a path and rejects traversal outside the declared repository root. */
export function resolveRepositoryPath(root, candidatePath) {
  assertNonEmptyString(root, 'root');
  assertNonEmptyString(candidatePath, 'artifact path');
  const absoluteRoot = resolve(root);
  const absolutePath = resolve(absoluteRoot, candidatePath);
  const pathFromRoot = relative(absoluteRoot, absolutePath);
  assert(pathFromRoot !== '..' && !pathFromRoot.startsWith(`..${process.platform === 'win32' ? '\\' : '/'}`) && !isAbsolute(pathFromRoot), `path escapes repository root: ${candidatePath}`);
  return absolutePath;
}

/** Writes a JSON artifact atomically once its path has passed root containment. */
export function writeJsonArtifact(root, artifactPath, artifact) {
  const path = resolveRepositoryPath(root, artifactPath);
  mkdirSync(dirname(path), { recursive: true });
  const temporaryPath = `${path}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(temporaryPath, `${JSON.stringify(artifact, null, 2)}\n`, 'utf8');
  renameSync(temporaryPath, path);
  return path;
}

export function readJsonArtifact(root, artifactPath) {
  const path = resolveRepositoryPath(root, artifactPath);
  assert(existsSync(path), `artifact file does not exist: ${path}`);
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch (error) {
    throw new Error(`Invalid handoff artifact: artifact file is not valid JSON: ${path} (${error instanceof Error ? error.message : String(error)})`);
  }
}

/** Describes a repository-contained UTF-8 text artifact for a later role to verify. */
export function describeTextArtifact(root, artifactPath) {
  const path = resolveRepositoryPath(root, artifactPath);
  assert(existsSync(path), `text artifact does not exist: ${path}`);
  const text = readFileSync(path, 'utf8');
  return { path, utf8Bytes: utf8ByteLength(text), sha256: sha256(text) };
}

function validateTextDescriptor(root, descriptor, name) {
  assert(isObject(descriptor), `${name} must be an object.`);
  assertNonEmptyString(descriptor.path, `${name}.path`);
  assert(Number.isSafeInteger(descriptor.utf8Bytes) && descriptor.utf8Bytes >= 0, `${name}.utf8Bytes must be a non-negative safe integer.`);
  assert(typeof descriptor.sha256 === 'string' && /^[a-f0-9]{64}$/.test(descriptor.sha256), `${name}.sha256 must be a lowercase SHA-256 hex digest.`);
  const observed = describeTextArtifact(root, descriptor.path);
  assert(observed.utf8Bytes === descriptor.utf8Bytes, `${name}.utf8Bytes does not match the referenced file.`);
  assert(observed.sha256 === descriptor.sha256, `${name}.sha256 does not match the referenced file.`);
  return { ...descriptor, path: observed.path };
}

function sameTextDescriptor(left, right) {
  return left.path === right.path && left.utf8Bytes === right.utf8Bytes && left.sha256 === right.sha256;
}

function assertMatchingStep(root, actual, expected, name) {
  assert(isObject(expected), `${name} expected step is required.`);
  assert(actual.id === expected.id, `${name}.step.id does not match the active step.`);
  if (expected.path !== undefined) {
    assert(actual.path === resolveRepositoryPath(root, expected.path), `${name}.step.path does not match the active step.`);
  }
  if (expected.ledgerPath !== undefined) {
    assert(actual.ledgerPath === resolveRepositoryPath(root, expected.ledgerPath), `${name}.step.ledgerPath does not match the active step.`);
  }
}

function assertMatchingPackage(actual, expected, name) {
  assert(isObject(expected), `${name} expected package is required.`);
  for (const key of ['id', 'sequence', 'objective', 'finalizesStep']) {
    assert(actual[key] === expected[key], `${name}.package.${key} does not match the allocated package.`);
  }
  assert(Array.isArray(actual.dependsOn) && Array.isArray(expected.dependsOn)
    && actual.dependsOn.length === expected.dependsOn.length
    && actual.dependsOn.every((dependency, index) => dependency === expected.dependsOn[index]), `${name}.package.dependsOn does not match the allocated package.`);
}

/**
 * Binds a structurally valid handoff to the active pipeline context before a
 * receiver can trust it. Generic validators verify one artifact in isolation;
 * this check rejects a valid artifact substituted from another run, step, or
 * allocated package.
 */
export function assertHandoffContext(root, artifact, { runId, step, package: expectedPackage = null, sourceMemoryDump = null, name = 'handoff' } = {}) {
  assertNonEmptyString(runId, `${name} expected runId`);
  assert(artifact.runId === runId, `${name}.runId does not match the active run.`);
  assertMatchingStep(root, artifact.step, step, name);
  if (expectedPackage) assertMatchingPackage(artifact.package, expectedPackage, name);
  if (sourceMemoryDump) {
    const observed = validateTextDescriptor(root, artifact.sourceMemoryDump, `${name}.sourceMemoryDump`);
    assert(sameTextDescriptor(observed, sourceMemoryDump), `${name}.sourceMemoryDump does not match the planner handoff.`);
  }
  return artifact;
}

function validateEventLogDescriptor(root, descriptor, name, expected = {}) {
  assert(isObject(descriptor), `${name} must be an object.`);
  const eventLog = validateTextDescriptor(root, descriptor, name);
  if (descriptor.status !== undefined) {
    assert(['complete', 'partial', 'not-started', 'deterministic-bypass', 'logger-failed'].includes(descriptor.status), `${name}.status is invalid.`);
  }
  if (descriptor.eventCount !== undefined) assert(Number.isSafeInteger(descriptor.eventCount) && descriptor.eventCount >= 0, `${name}.eventCount must be a non-negative safe integer.`);
  if (descriptor.filteredEventCount !== undefined) assert(Number.isSafeInteger(descriptor.filteredEventCount) && descriptor.filteredEventCount >= 0, `${name}.filteredEventCount must be a non-negative safe integer.`);
  if (descriptor.metadata !== undefined) {
    const metadata = validateTextDescriptor(root, descriptor.metadata, `${name}.metadata`);
    try {
      const parsed = JSON.parse(readFileSync(metadata.path, 'utf8'));
      assert(parsed.schemaVersion === 1, `${name}.metadata.schemaVersion must be 1.`);
      assert(typeof parsed.runId === 'string' && parsed.runId, `${name}.metadata.runId is required.`);
      assert(typeof parsed.role === 'string' && parsed.role, `${name}.metadata.role is required.`);
      for (const [key, value] of Object.entries(expected)) {
        if (value !== undefined && value !== null) assert(parsed[key] === value, `${name}.metadata.${key} does not match its manifest.`);
      }
      if (descriptor.status !== undefined) assert(parsed.status === descriptor.status, `${name}.metadata.status does not match descriptor.status.`);
    } catch (error) {
      if (error instanceof SyntaxError) throw new Error(`${name}.metadata is not valid JSON.`);
      throw error;
    }
    eventLog.metadata = metadata;
  }
  return eventLog;
}

function validatePackageTopology(packages, maxImplementors) {
  assert(Array.isArray(packages) && packages.length > 0, 'packages must be a non-empty array.');
  assert(packages.length <= maxImplementors, `packages exceeds maxImplementors (${maxImplementors}).`);
  const ids = new Set();
  const sequences = new Set();
  let finalizationCount = 0;
  for (const pkg of packages) {
    assert(isObject(pkg), 'each package must be an object.');
    assertPackageId(pkg.id);
    assert(!ids.has(pkg.id), `package id is duplicated: ${pkg.id}`);
    ids.add(pkg.id);
    assert(Number.isSafeInteger(pkg.sequence) && pkg.sequence >= 1, `package ${pkg.id}.sequence must be a positive safe integer.`);
    assert(!sequences.has(pkg.sequence), `package sequence is duplicated: ${pkg.sequence}`);
    sequences.add(pkg.sequence);
    assertNonEmptyString(pkg.objective, `package ${pkg.id}.objective`);
    assert(typeof pkg.finalizesStep === 'boolean', `package ${pkg.id}.finalizesStep must be boolean.`);
    if (pkg.finalizesStep) finalizationCount += 1;
    assert(Array.isArray(pkg.dependsOn), `package ${pkg.id}.dependsOn must be an array.`);
  }
  for (let sequence = 1; sequence <= packages.length; sequence += 1) {
    assert(sequences.has(sequence), `package sequences must be contiguous from 1; missing ${sequence}.`);
  }
  assert(finalizationCount === 1, 'exactly one package must have finalizesStep=true.');
  const byId = new Map(packages.map((pkg) => [pkg.id, pkg]));
  for (const pkg of packages) {
    for (const dependencyId of pkg.dependsOn) {
      assert(typeof dependencyId === 'string' && dependencyId, `package ${pkg.id}.dependsOn contains an invalid id.`);
      const dependency = byId.get(dependencyId);
      assert(dependency, `package ${pkg.id} depends on unknown package ${dependencyId}.`);
      assert(dependency.sequence < pkg.sequence, `package ${pkg.id} has a forward dependency on ${dependencyId}.`);
    }
    if (pkg.finalizesStep) assert(pkg.sequence === packages.length, `finalization package ${pkg.id} must be last.`);
  }
}

/**
 * Validates the planner's durable handoff before a decomposer or implementor
 * receives it. Validation re-reads the two referenced text files, preventing
 * later stages from trusting stale byte counts or content digests.
 */
export function validatePlannerMemoryDumpManifest(root, artifact) {
  assert(isObject(artifact), 'planner manifest must be an object.');
  assert(artifact.artifactVersion === HANDOFF_ARTIFACT_VERSION, `artifactVersion must be ${HANDOFF_ARTIFACT_VERSION}.`);
  assert(artifact.kind === HANDOFF_ARTIFACT_KINDS.PLANNER_MEMORY_DUMP, `kind must be "${HANDOFF_ARTIFACT_KINDS.PLANNER_MEMORY_DUMP}".`);
  assert(artifact.generatingRole === 'planner', 'generatingRole must be "planner".');
  assert(artifact.status === 'completed', 'status must be "completed".');
  assertNonEmptyString(artifact.runId, 'runId');
  assert(isObject(artifact.step), 'step must be an object.');
  assertNonEmptyString(artifact.step.id, 'step.id');
  assertNonEmptyString(artifact.step.path, 'step.path');
  assertNonEmptyString(artifact.step.ledgerPath, 'step.ledgerPath');
  resolveRepositoryPath(root, artifact.step.path);
  resolveRepositoryPath(root, artifact.step.ledgerPath);
  return {
    ...artifact,
    step: { ...artifact.step, path: resolveRepositoryPath(root, artifact.step.path), ledgerPath: resolveRepositoryPath(root, artifact.step.ledgerPath) },
    memoryDump: validateTextDescriptor(root, artifact.memoryDump, 'memoryDump'),
    plan: validateTextDescriptor(root, artifact.plan, 'plan'),
    ...(artifact.eventLog ? { eventLog: validateEventLogDescriptor(root, artifact.eventLog, 'eventLog', { runId: artifact.runId, role: 'planner', stepId: artifact.step.id }) } : {}),
  };
}

/** Validates one bounded ACT handoff generated by the problem decomposer. */
export function validateActMemoryDumpManifest(root, artifact, { maxActMemoryDumpBytes = Number.MAX_SAFE_INTEGER } = {}) {
  assert(isObject(artifact), 'ACT memory-dump manifest must be an object.');
  assert(artifact.artifactVersion === HANDOFF_ARTIFACT_VERSION, `artifactVersion must be ${HANDOFF_ARTIFACT_VERSION}.`);
  assert(artifact.kind === HANDOFF_ARTIFACT_KINDS.ACT_MEMORY_DUMP, `kind must be "${HANDOFF_ARTIFACT_KINDS.ACT_MEMORY_DUMP}".`);
  assert(artifact.generatingRole === 'problem_decomposer', 'generatingRole must be "problem_decomposer".');
  assert(artifact.status === 'completed', 'status must be "completed".');
  assert(isObject(artifact.step), 'step must be an object.');
  assertNonEmptyString(artifact.step.id, 'step.id');
  assert(isObject(artifact.package), 'package must be an object.');
  const pkg = artifact.package;
  assertPackageId(pkg.id);
  assert(Number.isSafeInteger(pkg.sequence) && pkg.sequence >= 1, 'package.sequence must be a positive safe integer.');
  assertNonEmptyString(pkg.objective, 'package.objective');
  assert(typeof pkg.finalizesStep === 'boolean', 'package.finalizesStep must be boolean.');
  assert(Array.isArray(pkg.dependsOn), 'package.dependsOn must be an array.');
  const memoryDump = validateTextDescriptor(root, artifact.memoryDump, 'memoryDump');
  assert(memoryDump.utf8Bytes <= maxActMemoryDumpBytes, `memoryDump.utf8Bytes exceeds maxActMemoryDumpBytes (${maxActMemoryDumpBytes}).`);
  return { ...artifact, package: { ...pkg, dependsOn: [...pkg.dependsOn] }, memoryDump };
}

/** Validates allocation ordering and all emitted bounded ACT handoff artifacts. */
export function validateImplementorAllocationManifest(root, artifact, { maxImplementors = Number.MAX_SAFE_INTEGER, maxActMemoryDumpBytes = Number.MAX_SAFE_INTEGER } = {}) {
  assert(isObject(artifact), 'implementor allocation manifest must be an object.');
  assert(artifact.artifactVersion === HANDOFF_ARTIFACT_VERSION, `artifactVersion must be ${HANDOFF_ARTIFACT_VERSION}.`);
  assert(artifact.kind === HANDOFF_ARTIFACT_KINDS.IMPLEMENTOR_ALLOCATION, `kind must be "${HANDOFF_ARTIFACT_KINDS.IMPLEMENTOR_ALLOCATION}".`);
  assert(artifact.generatingRole === 'problem_decomposer', 'generatingRole must be "problem_decomposer".');
  assert(artifact.status === 'completed', 'status must be "completed".');
  assertNonEmptyString(artifact.runId, 'runId');
  assert(isObject(artifact.step), 'step must be an object.');
  assertNonEmptyString(artifact.step.id, 'step.id');
  const sourceMemoryDump = validateTextDescriptor(root, artifact.sourceMemoryDump, 'sourceMemoryDump');
  validatePackageTopology(artifact.packages, maxImplementors);
  const packages = artifact.packages.map((pkg) => {
    assertNonEmptyString(pkg.actMemoryDumpManifestPath, `package ${pkg.id}.actMemoryDumpManifestPath`);
    const actManifest = validateActMemoryDumpManifest(root, readJsonArtifact(root, pkg.actMemoryDumpManifestPath), { maxActMemoryDumpBytes });
    assert(actManifest.package.id === pkg.id, `package ${pkg.id} does not match its ACT memory-dump manifest.`);
    return { ...pkg, actMemoryDumpManifestPath: resolveRepositoryPath(root, pkg.actMemoryDumpManifestPath) };
  });
  return { ...artifact, sourceMemoryDump, packages, ...(artifact.eventLog ? { eventLog: validateEventLogDescriptor(root, artifact.eventLog, 'eventLog', { runId: artifact.runId, role: 'problem_decomposer', stepId: artifact.step.id }) } : {}) };
}

/** Validates an ACT package's terminal result before the pipeline advances. */
export function validateImplementorResultManifest(root, artifact) {
  assert(isObject(artifact), 'implementor result manifest must be an object.');
  assert(artifact.artifactVersion === HANDOFF_ARTIFACT_VERSION, `artifactVersion must be ${HANDOFF_ARTIFACT_VERSION}.`);
  assert(artifact.kind === HANDOFF_ARTIFACT_KINDS.IMPLEMENTOR_RESULT, `kind must be "${HANDOFF_ARTIFACT_KINDS.IMPLEMENTOR_RESULT}".`);
  assert(artifact.generatingRole === 'implementor', 'generatingRole must be "implementor".');
  assert(artifact.status === 'completed' || artifact.status === 'blocked', 'status must be "completed" or "blocked".');
  assertNonEmptyString(artifact.runId, 'runId');
  assert(isObject(artifact.step) && typeof artifact.step.id === 'string' && artifact.step.id, 'step.id is required.');
  assert(isObject(artifact.package), 'package must be an object.');
  assertPackageId(artifact.package.id);
  assert(typeof artifact.package.finalizesStep === 'boolean', 'package.finalizesStep must be boolean.');
  assert(typeof artifact.actText === 'object', 'actText descriptor is required.');
  const actText = validateTextDescriptor(root, artifact.actText, 'actText');
  const eventLog = artifact.eventLog ? validateEventLogDescriptor(root, artifact.eventLog, 'eventLog', { runId: artifact.runId, role: 'implementor', stepId: artifact.step.id, packageId: artifact.package.id }) : undefined;
  if (!artifact.package.finalizesStep) {
    assert(artifact.trailerResult !== 'closed', 'an intermediate implementor package must not report a closed step trailer.');
  }
  return { ...artifact, actText, ...(eventLog ? { eventLog } : {}) };
}