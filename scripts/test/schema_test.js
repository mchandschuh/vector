#!/usr/bin/env node

/**
 * End-to-end schema feature verification harness for the vector CLI.
 *
 * Goals:
 * - Be highly verbose and LLM-readable.
 * - Show exactly which commands are executed.
 * - Explain what each step is proving.
 * - Assert core invariants about schema behavior.
 *
 * Usage:
 *   node scripts/test/schema_test.js
 *   node scripts/test/schema_test.js --help-only
 *   node scripts/test/schema_test.js --report
 */

import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { auditDatabaseArgs, auditDatabaseFromArgv } from '../auditConfiguration.js';
import { startManagedVectorServer } from './support/managed_vector_server.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const ROOT_DIR = join(__dirname, '..', '..');
const VECTOR_ENTRY = join(ROOT_DIR, 'bin', 'vector.js');
const CLI_ENTRY = join(ROOT_DIR, 'src', 'cli', 'main.ts');
const TSX_ENTRY = join(ROOT_DIR, 'node_modules', '.bin', 'tsx');
const INVOCATION_COMMAND = TSX_ENTRY;
const INVOCATION_PREFIX_ARGS = [CLI_ENTRY];
const AUDIT_DATABASE = auditDatabaseFromArgv(process.argv);
const DATABASE_ARGS = auditDatabaseArgs(AUDIT_DATABASE);

const HELP_ONLY = process.argv.includes('--help-only');
const STRICT_MODE = !process.argv.includes('--report');
const RUN_ID = new Date().toISOString().replace(/[^0-9]/g, '').slice(0, 14);

const TARGET_LOGICAL_TYPE = `schema_demo_type_${RUN_ID}`;
const SCHEMA_LOGICAL_ID = `schema_${TARGET_LOGICAL_TYPE}`;
const RECORD_NAMESPACE = `schema_demo_ns_${RUN_ID}`;
const SCHEMA_NAMESPACE = RECORD_NAMESPACE;
const RECORD_LOGICAL_ID = `log_schema_demo_${RUN_ID}`;
const INVALID_RECORD_LOGICAL_ID = `log_schema_demo_invalid_${RUN_ID}`;
const V2_INVALID_RECORD_LOGICAL_ID = `log_schema_demo_v2_invalid_${RUN_ID}`;
const V2_VALID_RECORD_LOGICAL_ID = `log_schema_demo_v2_valid_${RUN_ID}`;
const MALFORMED_SCHEMA_LOGICAL_ID = `schema_malformed_${RUN_ID}`;
let cleanupRegistered = false;
let summaryPrinted = false;

const VALID_RECORD_V1 = {
  title: 'Schema Demo Title',
  content: 'This content is long enough to satisfy minLength constraints.',
};
const UPDATE_BASELINE_TITLE = VALID_RECORD_V1.title;

const INVALID_RECORD_GENERIC = {
  title: 42,
  content: 'short',
};

const V1_SCHEMA = {
  type: 'object',
  required: ['title', 'content'],
  properties: {
    title: { type: 'string', minLength: 3 },
    content: { type: 'string', minLength: 10 },
    metadata: { type: 'object' },
    tags: { type: 'array', items: { type: 'string' } },
  },
  additionalProperties: true,
};

const V2_SCHEMA = {
  type: 'object',
  required: ['title', 'content', 'metadata'],
  properties: {
    title: { type: 'string', minLength: 3 },
    content: { type: 'string', minLength: 10 },
    metadata: {
      type: 'object',
      required: ['owner'],
      properties: {
        owner: { type: 'string', minLength: 2 },
      },
    },
  },
  additionalProperties: true,
};

const VALID_RECORD_NO_METADATA = {
  title: 'No metadata sample',
  content: 'This payload intentionally omits metadata for restore verification.',
};

const VALID_RECORD_WITH_METADATA = {
  title: 'With metadata sample',
  content: 'This payload includes metadata to satisfy v2 schema constraints.',
  metadata: { owner: 'team-alpha' },
};

const INVARIANTS = {
  HELP_EXPOSES_SCHEMA_SURFACE: {
    description:
      'Every schema command is discoverable and self-documented via --help output.',
    proven: false,
    evidence: [],
  },
  SCHEMA_IS_VERSIONED: {
    description:
      'Schemas are versioned records; register/history/restore demonstrate immutable version progression.',
    proven: false,
    evidence: [],
  },
  VALIDATION_ON_ADD: {
    description:
      'Record creation enforces schema constraints and rejects invalid inputs.',
    proven: false,
    evidence: [],
  },
  VALIDATION_ON_UPDATE: {
    description:
      'Record updates are schema-validated against effective record state.',
    proven: false,
    evidence: [],
  },
  RESOLUTION_PATHS: {
    description:
      'Validation can resolve schemas by target logical type and explicit schema logical ID.',
    proven: false,
    evidence: [],
  },
  RESTORE_CHANGES_RUNTIME_VALIDATION: {
    description:
      'Schema restore changes current schema behavior used at validation time.',
    proven: false,
    evidence: [],
  },
  INVALID_SCHEMA_REGISTRATION_IS_ATOMIC: {
    description:
      'Malformed schema registration fails without persisting a logical schema record.',
    proven: false,
    evidence: [],
  },
  RESTORED_SCHEMA_IS_USED_BY_RECORD_WRITES: {
    description:
      'Restored schema semantics govern record writes: valid writes record restored provenance and invalid adds/updates fail atomically.',
    proven: false,
    evidence: [],
  },
  STRUCTURED_VALIDATION_ERRORS_ARE_CONSISTENT: {
    description:
      'Invalid add, update, and assertion-mode validation return one schema error code and the same structured error-details contract.',
    proven: false,
    evidence: [],
  },
};

/** @type {Array<{name: string, passed: boolean, details: string}>} */
const AUDIT = [];

function hr(char = '=') {
  console.log(char.repeat(110));
}

function section(title) {
  hr('=');
  console.log(title);
  hr('=');
}

function subSection(title) {
  hr('-');
  console.log(title);
  hr('-');
}

function quoteArg(arg) {
  if (/^[a-zA-Z0-9_./:-]+$/.test(arg)) return arg;
  return JSON.stringify(arg);
}

function describeInvariantCatalog() {
  section('Schema Test Harness: Invariant Catalog');
  console.log('The script will attempt to prove these invariants with concrete CLI evidence:\n');
  Object.entries(INVARIANTS).forEach(([id, item]) => {
    console.log(`- ${id}: ${item.description}`);
  });
  console.log('\nInterpretation: each invariant is marked PROVEN only when every required check and prerequisite passes.');
}

function runVectorCommand(step) {
  subSection(`STEP ${step.id}: ${step.title}`);
  console.log(`Purpose: ${step.purpose}`);
  if (step.invariantNote) {
    console.log(`Invariant note: ${step.invariantNote}`);
  }

  const cliDisplay = `vector ${step.args.map(quoteArg).join(' ')}`;
  const invocationArgs = [...INVOCATION_PREFIX_ARGS, ...step.args, ...DATABASE_ARGS];
  const underlyingDisplay = `${INVOCATION_COMMAND} ${invocationArgs.map(quoteArg).join(' ')}`;

  console.log('\nCommand under test (user-facing):');
  console.log(`  ${cliDisplay}`);
  console.log('Command under the covers (actual process invocation):');
  console.log(`  ${underlyingDisplay}`);

  const result = spawnSync(INVOCATION_COMMAND, invocationArgs, {
    cwd: ROOT_DIR,
    encoding: 'utf-8',
    env: { ...process.env, FORCE_COLOR: '0' },
  });

  const stdout = result.stdout || '';
  const stderr = result.stderr || '';
  const exitCode = typeof result.status === 'number' ? result.status : 1;
  // JSON-mode successes and expected errors are both emitted on stdout. Keep
  // stderr as a fallback for parser/runtime failures outside the command adapter.
  const json = parseJsonOutput(stdout) ?? parseJsonOutput(stderr);

  console.log('\n--- STDOUT ---');
  console.log(stdout.trim() ? stdout : '(empty)');
  console.log('--- STDERR ---');
  console.log(stderr.trim() ? stderr : '(empty)');
  console.log('--- EXIT CODE ---');
  console.log(String(exitCode));

  let passed = exitCode === step.expectExit;
  const checkMessages = [];

  if (!passed) {
    checkMessages.push(`Expected exit ${step.expectExit} but got ${exitCode}`);
  }

  for (const check of step.checks) {
    let ok = false;
    try {
      ok = check.test({ stdout, stderr, exitCode, json });
    } catch (error) {
      checkMessages.push(`FAIL :: ${check.label} (check threw ${formatError(error)})`);
      passed = false;
      continue;
    }
    checkMessages.push(`${ok ? 'PASS' : 'FAIL'} :: ${check.label}`);
    if (!ok) passed = false;
  }

  console.log('\nChecks:');
  checkMessages.forEach((line) => console.log(`- ${line}`));

  AUDIT.push({
    name: `STEP ${step.id}: ${step.title}`,
    passed,
    details: checkMessages.join(' | '),
  });

  if (passed) {
    for (const invKey of step.proves ?? []) {
      INVARIANTS[invKey].evidence.push(`STEP ${step.id} (${step.title})`);
    }
  }

  return { passed, stdout, stderr, exitCode, json };
}

function cleanupNamespace() {
  if (!cleanupRegistered) return;
  spawnSync(INVOCATION_COMMAND, [...INVOCATION_PREFIX_ARGS, 'namespace', 'delete', SCHEMA_NAMESPACE, '--force', '--json', ...DATABASE_ARGS], {
    cwd: ROOT_DIR,
    encoding: 'utf-8',
    env: { ...process.env, FORCE_COLOR: '0' },
  });
}

process.once('exit', cleanupNamespace);
const managedServer = await startManagedVectorServer({ database: AUDIT_DATABASE });
process.once('exit', () => managedServer.stop());
process.once('SIGTERM', () => { managedServer.stop(); process.exit(143); });

function skipStep(step, reason) {
  console.log(`SKIP :: STEP ${step.id}: ${step.title} :: ${reason}`);
  AUDIT.push({
    name: `STEP ${step.id}: ${step.title}`,
    passed: true,
    skipped: true,
    details: `SKIP :: ${reason}`,
  });
}

function contains(text) {
  return ({ stdout, stderr }) => `${stdout}\n${stderr}`.includes(text);
}

function parseJsonOutput(output) {
  for (let offset = output.indexOf('{'); offset >= 0; offset = output.indexOf('{', offset + 1)) {
    const candidate = output.slice(offset).trim();
    try {
      return JSON.parse(candidate);
    } catch {
      // Continue until the start of a complete trailing JSON document is found.
    }
  }
  return undefined;
}

function jsonCheck(label, predicate) {
  return {
    label,
    test: ({ json }) => json !== undefined && predicate(json),
  };
}

function formatError(error) {
  return error instanceof Error ? `${error.name}: ${error.message}` : String(error);
}

function printRuntimeContext() {
  section('Schema Test Harness: Runtime Context');
  console.log(`Mode: ${HELP_ONLY ? 'help-only' : 'full'}`);
  console.log(`Strict mode: ${STRICT_MODE ? 'enabled (non-zero exit on failed checks)' : 'disabled (report-only)'}`);
  console.log(`Repository root: ${ROOT_DIR}`);
  console.log(`Vector entry (reference path): ${VECTOR_ENTRY}`);
  console.log(`Invocation mode: ${INVOCATION_COMMAND} ${INVOCATION_PREFIX_ARGS.join(' ')} <vector args>`);
  console.log(`Run ID: ${RUN_ID}`);
  console.log(`Schema namespace: ${SCHEMA_NAMESPACE}`);
  console.log(`Schema logical ID: ${SCHEMA_LOGICAL_ID}`);
  console.log(`Target logical type: ${TARGET_LOGICAL_TYPE}`);
  console.log(`Record namespace: ${RECORD_NAMESPACE}`);
  console.log(`Record logical ID: ${RECORD_LOGICAL_ID}`);
}

function buildHelpSteps() {
  return [
    {
      id: 'H1',
      title: 'schema list help',
      purpose: 'Document list semantics and namespace filtering flags.',
      invariantNote:
        'Command discoverability invariant: operators and agents must be able to self-discover usage.',
      args: ['schema', 'list', '--help'],
      expectExit: 0,
      checks: [
        { label: 'help identifies schema list command', test: contains('vector schema list') },
        { label: 'help mentions namespace option', test: contains('--namespace') },
      ],
      proves: ['HELP_EXPOSES_SCHEMA_SURFACE'],
    },
    {
      id: 'H2',
      title: 'schema show help',
      purpose: 'Document direct lookup by schema logical ID.',
      args: ['schema', 'show', '--help'],
      expectExit: 0,
      checks: [
        { label: 'help identifies schema show command', test: contains('vector schema show') },
        { label: 'help includes logical-id positional', test: contains('<logical-id>') },
      ],
      proves: ['HELP_EXPOSES_SCHEMA_SURFACE'],
    },
    {
      id: 'H3',
      title: 'schema register help',
      purpose: 'Document schema registration/update parameters and schema payload input.',
      args: ['schema', 'register', '--help'],
      expectExit: 0,
      checks: [
        { label: 'help identifies schema register command', test: contains('vector schema register') },
        { label: 'help includes --target', test: contains('--target') },
        { label: 'help includes --schema', test: contains('--schema') },
      ],
      proves: ['HELP_EXPOSES_SCHEMA_SURFACE'],
    },
    {
      id: 'H4',
      title: 'schema validate help',
      purpose: 'Document data validation entry points (target-based and explicit schema ID).',
      args: ['schema', 'validate', '--help'],
      expectExit: 0,
      checks: [
        { label: 'help identifies schema validate command', test: contains('vector schema validate') },
        { label: 'help includes --data', test: contains('--data') },
        { label: 'help includes --schema-logical-id', test: contains('--schema-logical-id') },
        { label: 'help includes --assert-valid', test: contains('--assert-valid') },
      ],
      proves: ['HELP_EXPOSES_SCHEMA_SURFACE'],
    },
    {
      id: 'H5',
      title: 'schema history help',
      purpose: 'Document schema version history inspection.',
      args: ['schema', 'history', '--help'],
      expectExit: 0,
      checks: [
        { label: 'help identifies schema history command', test: contains('vector schema history') },
        { label: 'help includes logical-id positional', test: contains('<logical-id>') },
      ],
      proves: ['HELP_EXPOSES_SCHEMA_SURFACE'],
    },
    {
      id: 'H6',
      title: 'schema restore help',
      purpose: 'Document restore workflow and required --version.',
      args: ['schema', 'restore', '--help'],
      expectExit: 0,
      checks: [
        { label: 'help identifies schema restore command', test: contains('vector schema restore') },
        { label: 'help includes --schema-version', test: contains('--schema-version') },
      ],
      proves: ['HELP_EXPOSES_SCHEMA_SURFACE'],
    },
  ];
}

function buildBehaviorSteps() {
  return [
    {
      id: 'B1',
      title: 'Initialize database/migrations',
      purpose: 'Ensure storage schema and built-in records are available before schema operations.',
      invariantNote: 'Initialization must be idempotent and safe to run before feature tests.',
      args: ['init', '--json'],
      expectExit: 0,
      checks: [jsonCheck('JSON health report indicates database is healthy', (json) => json.health?.ok === true)],
    },
    {
      id: 'B1a',
      title: 'Initialize database/migrations a second time',
      purpose: 'Prove initialization is idempotent and leaves the database healthy on repeated execution.',
      invariantNote: 'Deployment and local tooling may invoke init repeatedly without duplicating or corrupting state.',
      args: ['init', '--json'],
      expectExit: 0,
      checks: [jsonCheck('second health report remains healthy', (json) => json.health?.ok === true)],
    },
    {
      id: 'B1b',
      title: 'Reject schema registration in an unknown namespace',
      purpose: 'Prove schema operations fail closed and do not provision misspelled namespaces.',
      args: ['schema', 'register', '--namespace', `missing_${SCHEMA_NAMESPACE}`, '--target', TARGET_LOGICAL_TYPE, '--schema', JSON.stringify(V1_SCHEMA), '--json'],
      expectExit: 1,
      checks: [jsonCheck('returns canonical namespace-not-found error', (json) => json.error === 'NAMESPACE_NOT_FOUND')],
    },
    {
      id: 'B1c',
      title: 'Create generated schema namespace',
      purpose: 'Provision the explicit namespace required by all subsequent schema and record operations.',
      args: ['namespace', 'create', SCHEMA_NAMESPACE, '--description', `Schema test namespace ${RUN_ID}`, '--json'],
      expectExit: 0,
      checks: [
        jsonCheck('returns exact namespace, description, and parseable creation time', (json) =>
          json.name === SCHEMA_NAMESPACE &&
          json.description === `Schema test namespace ${RUN_ID}` &&
          typeof json.createdAt === 'string' && !Number.isNaN(Date.parse(json.createdAt))),
      ],
    },
    {
      id: 'B1d',
      title: 'Verify generated schema namespace persists',
      purpose: 'Establish the fixture precondition before exercising the schema lifecycle.',
      args: ['namespace', 'list', '--json'],
      expectExit: 0,
      checks: [jsonCheck('namespace exists exactly once', (json) => json.namespaces?.filter((entry) => entry.name === SCHEMA_NAMESPACE).length === 1)],
    },
    {
      id: 'B1e',
      title: 'Reject malformed schema definition before persistence',
      purpose: 'Prove invalid JSON Schema is rejected before it can become a current schema version.',
      args: ['schema', 'register', '--namespace', SCHEMA_NAMESPACE, '--target', `malformed_${RUN_ID}`, '--logical-id', MALFORMED_SCHEMA_LOGICAL_ID, '--schema', '{"type":"definitely-not-a-json-schema-type"}', '--json'],
      expectExit: 1,
      checks: [jsonCheck('reports schema validation failure', (json) => json.error === 'SCHEMA_VALIDATION_FAILED')],
      proves: ['INVALID_SCHEMA_REGISTRATION_IS_ATOMIC'],
    },
    {
      id: 'B1f',
      title: 'Confirm rejected malformed schema was not persisted',
      purpose: 'Prove malformed schema registration is atomic and leaves no logical schema record.',
      args: ['schema', 'show', MALFORMED_SCHEMA_LOGICAL_ID, '--namespace', SCHEMA_NAMESPACE, '--json'],
      expectExit: 1,
      checks: [jsonCheck('schema is not found', (json) => json.error === 'SCHEMA_NOT_FOUND')],
      proves: ['INVALID_SCHEMA_REGISTRATION_IS_ATOMIC'],
    },
    {
      id: 'B2',
      title: 'Register schema v1',
      purpose:
        'Create a dedicated test schema for a unique logical type so this run is isolated and reproducible.',
      args: [
        'schema',
        'register',
        '--namespace',
        SCHEMA_NAMESPACE,
        '--target',
        TARGET_LOGICAL_TYPE,
        '--logical-id',
        SCHEMA_LOGICAL_ID,
        '--schema',
        JSON.stringify(V1_SCHEMA),
        '--title',
        `Schema test v1 (${RUN_ID})`,
        '--summary',
        'Version 1 schema for test harness',
        '--content',
        'V1 schema requires title and content.',
        '--metadata',
        JSON.stringify({ runId: RUN_ID, version: 1 }),
        '--json',
      ],
      expectExit: 0,
      checks: [
        jsonCheck('result has exact schema logical ID', (json) => json.logicalId === SCHEMA_LOGICAL_ID),
        jsonCheck('result has exact target logical type', (json) => json.targetLogicalType === TARGET_LOGICAL_TYPE),
      ],
      proves: ['SCHEMA_IS_VERSIONED'],
    },
    {
      id: 'B3',
      title: 'Show schema details',
      purpose: 'Verify schema is readable via logical ID lookup.',
      args: ['schema', 'show', SCHEMA_LOGICAL_ID, '--namespace', SCHEMA_NAMESPACE, '--json'],
      expectExit: 0,
      checks: [
        jsonCheck('schema has exact logical ID', (json) => json.schema?.logicalId === SCHEMA_LOGICAL_ID),
        jsonCheck('schema has exact target logical type', (json) => json.schema?.payload?.targetLogicalType === TARGET_LOGICAL_TYPE),
      ],
      proves: ['SCHEMA_IS_VERSIONED'],
    },
    {
      id: 'B4',
      title: 'List schemas in namespace',
      purpose: 'Verify schema list includes the newly registered test schema.',
      args: ['schema', 'list', '--namespace', SCHEMA_NAMESPACE, '--json'],
      expectExit: 0,
      checks: [jsonCheck('list contains exact schema logical ID', (json) => json.schemas?.some((schema) => schema.logicalId === SCHEMA_LOGICAL_ID))],
      proves: ['SCHEMA_IS_VERSIONED'],
    },
    {
      id: 'B5',
      title: 'Validate by target logical type (valid payload)',
      purpose: 'Demonstrate schema resolution by target type + namespace and successful validation.',
      args: [
        'schema',
        'validate',
        '--target',
        TARGET_LOGICAL_TYPE,
        '--namespace',
        SCHEMA_NAMESPACE,
        '--data',
        JSON.stringify(VALID_RECORD_V1),
        '--json',
      ],
      expectExit: 0,
      checks: [jsonCheck('validator reports valid=true', (json) => json.valid === true)],
      proves: ['RESOLUTION_PATHS'],
    },
    {
      id: 'B6',
      title: 'Validate by explicit schema logical ID (invalid payload)',
      purpose: 'Demonstrate explicit schema lookup and field-level validation failure.',
      args: [
        'schema',
        'validate',
        '--schema-logical-id',
        SCHEMA_LOGICAL_ID,
        '--namespace',
        SCHEMA_NAMESPACE,
        '--data',
        JSON.stringify(INVALID_RECORD_GENERIC),
        '--json',
      ],
      expectExit: 0,
      checks: [jsonCheck('validator reports valid=false', (json) => json.valid === false && json.errors?.length > 0)],
      proves: ['RESOLUTION_PATHS'],
    },
    {
      id: 'B7',
      title: 'Add valid record (schema-enforced path)',
      purpose: 'Prove create flow accepts records satisfying schema constraints.',
      args: [
        'add',
        '--namespace',
        RECORD_NAMESPACE,
        '--type',
        TARGET_LOGICAL_TYPE,
        '--logical-id',
        RECORD_LOGICAL_ID,
        '--title',
        VALID_RECORD_V1.title,
        '--content',
        VALID_RECORD_V1.content,
        '--metadata',
        JSON.stringify({ owner: 'team-alpha' }),
        '--json',
      ],
      expectExit: 0,
      checks: [jsonCheck('add result has exact logical ID', (json) => json.logicalId === RECORD_LOGICAL_ID)],
      proves: ['VALIDATION_ON_ADD'],
    },
    {
      id: 'B8',
      title: 'Add invalid record (expect rejection)',
      purpose:
        'Prove create flow rejects schema-invalid input and emits validation-related error details.',
      args: [
        'add',
        '--namespace',
        RECORD_NAMESPACE,
        '--type',
        TARGET_LOGICAL_TYPE,
        '--logical-id',
        INVALID_RECORD_LOGICAL_ID,
        '--title',
        'ok-title',
        '--content',
        'short',
        '--json',
      ],
      expectExit: 1,
      checks: [jsonCheck('error has canonical schema-validation details', (json) => json.error === 'SCHEMA_VALIDATION_FAILED' && json.details?.targetLogicalType === TARGET_LOGICAL_TYPE && json.details?.namespace === RECORD_NAMESPACE && json.details?.schemaLogicalId === SCHEMA_LOGICAL_ID && json.details?.schemaVersion === 1 && Array.isArray(json.details?.errors) && json.details.errors.length > 0)],
      proves: ['VALIDATION_ON_ADD', 'STRUCTURED_VALIDATION_ERRORS_ARE_CONSISTENT'],
    },
    {
      id: 'B8a',
      title: 'Confirm rejected add was not persisted',
      purpose: 'Verify the failed schema-invalid create did not write a logical record.',
      invariantNote: 'Rejected mutations must be atomic: failure leaves no newly-created record behind.',
      args: ['get', INVALID_RECORD_LOGICAL_ID, '--namespace', RECORD_NAMESPACE, '--json'],
      expectExit: 1,
      checks: [jsonCheck('get reports NOT_FOUND for rejected logical ID', (json) => json.error === 'NOT_FOUND')],
      proves: ['VALIDATION_ON_ADD'],
    },
    {
      id: 'B9',
      title: 'Update record with invalid title (expect rejection)',
      purpose:
        'Prove update flow re-validates effective record state and blocks invalid mutation.',
      args: ['update', RECORD_LOGICAL_ID, '--namespace', RECORD_NAMESPACE, '--title', 'no', '--json'],
      expectExit: 1,
      checks: [jsonCheck('error has canonical schema-validation details', (json) => json.error === 'SCHEMA_VALIDATION_FAILED' && json.details?.targetLogicalType === TARGET_LOGICAL_TYPE && json.details?.namespace === RECORD_NAMESPACE && json.details?.schemaLogicalId === SCHEMA_LOGICAL_ID && json.details?.schemaVersion === 1 && Array.isArray(json.details?.errors) && json.details.errors.length > 0)],
      proves: ['VALIDATION_ON_UPDATE', 'STRUCTURED_VALIDATION_ERRORS_ARE_CONSISTENT'],
    },
    {
      id: 'B9a',
      title: 'Confirm rejected update preserved current record state',
      purpose: 'Verify the failed update did not advance the version or replace the valid title.',
      invariantNote: 'Rejected mutations must preserve the prior current version exactly.',
      args: ['get', RECORD_LOGICAL_ID, '--namespace', RECORD_NAMESPACE, '--json'],
      expectExit: 0,
      checks: [
        jsonCheck('record remains at version 1', (json) => json.currentVersion === 1),
        jsonCheck('record retains original title', (json) => json.title === UPDATE_BASELINE_TITLE),
      ],
      proves: ['VALIDATION_ON_UPDATE'],
    },
    {
      id: 'B9b',
      title: 'Update record with a valid v1 partial mutation',
      purpose: 'Prove a valid partial update creates an immutable successor while preserving unchanged content.',
      args: ['update', RECORD_LOGICAL_ID, '--namespace', RECORD_NAMESPACE, '--title', 'Updated Valid Title', '--json'],
      expectExit: 0,
      checks: [
        jsonCheck('valid update creates version 2', (json) => json.version === 2 && json.recordId !== undefined),
        jsonCheck('valid update retains v1 schema provenance', (json) => json.validatedBySchemaVersion === 1),
      ],
      proves: ['VALIDATION_ON_UPDATE'],
    },
    {
      id: 'B9c',
      title: 'Confirm valid v1 update persisted expected state',
      purpose: 'Verify the new version has changed title, preserved content, and schema provenance.',
      args: ['get', RECORD_LOGICAL_ID, '--namespace', RECORD_NAMESPACE, '--json'],
      expectExit: 0,
      checks: [
        jsonCheck('current record is version 2 with changed title', (json) => json.currentVersion === 2 && json.title === 'Updated Valid Title'),
        jsonCheck('current record retains original content', (json) => json.content === VALID_RECORD_V1.content),
        jsonCheck('current record records schema v1 provenance and v2-compatible owner metadata', (json) => json.validatedBySchemaLogicalId === SCHEMA_LOGICAL_ID && json.validatedBySchemaVersion === 1 && json.metadata?.owner === 'team-alpha'),
      ],
      proves: ['VALIDATION_ON_UPDATE'],
    },
    {
      id: 'B10',
      title: 'Register schema v2 (stricter metadata requirement)',
      purpose:
        'Create a new current schema version to verify history and runtime behavior change.',
      args: [
        'schema',
        'register',
        '--namespace',
        SCHEMA_NAMESPACE,
        '--target',
        TARGET_LOGICAL_TYPE,
        '--logical-id',
        SCHEMA_LOGICAL_ID,
        '--schema',
        JSON.stringify(V2_SCHEMA),
        '--title',
        `Schema test v2 (${RUN_ID})`,
        '--summary',
        'Version 2 schema requiring metadata.owner',
        '--content',
        'V2 requires metadata.owner and should tighten validation.',
        '--metadata',
        JSON.stringify({ runId: RUN_ID, version: 2 }),
        '--json',
      ],
      expectExit: 0,
      checks: [jsonCheck('result has exact schema logical ID', (json) => json.logicalId === SCHEMA_LOGICAL_ID && json.version === 2)],
      proves: ['SCHEMA_IS_VERSIONED'],
    },
    {
      id: 'B11',
      title: 'Show schema history',
      purpose: 'Confirm schema history contains multiple versions for the same logical schema.',
      args: ['schema', 'history', SCHEMA_LOGICAL_ID, '--namespace', SCHEMA_NAMESPACE, '--json'],
      expectExit: 0,
      checks: [
        jsonCheck('history references exact schema logical ID', (json) => json.logicalId === SCHEMA_LOGICAL_ID),
        jsonCheck('history includes versions 1 and 2', (json) => json.versions?.some((version) => version.version === 1) && json.versions?.some((version) => version.version === 2)),
      ],
      proves: ['SCHEMA_IS_VERSIONED'],
    },
    {
      id: 'B12',
      title: 'Validate payload without metadata under v2 (expect invalid)',
      purpose:
        'Demonstrate that stricter current schema immediately affects validation outcomes.',
      args: [
        'schema',
        'validate',
        '--target',
        TARGET_LOGICAL_TYPE,
        '--namespace',
        SCHEMA_NAMESPACE,
        '--data',
        JSON.stringify(VALID_RECORD_NO_METADATA),
        '--json',
      ],
      expectExit: 0,
      checks: [jsonCheck('validator reports valid=false', (json) => json.valid === false)],
      proves: ['RESTORE_CHANGES_RUNTIME_VALIDATION'],
    },
    {
      id: 'B13',
      title: 'Validate payload with metadata under v2 (expect valid)',
      purpose: 'Show positive control: payload satisfying v2 schema passes.',
      args: [
        'schema',
        'validate',
        '--target',
        TARGET_LOGICAL_TYPE,
        '--namespace',
        SCHEMA_NAMESPACE,
        '--data',
        JSON.stringify(VALID_RECORD_WITH_METADATA),
        '--json',
      ],
      expectExit: 0,
      checks: [jsonCheck('validator reports valid=true', (json) => json.valid === true)],
      proves: ['RESTORE_CHANGES_RUNTIME_VALIDATION'],
    },
    {
      id: 'B13a',
      title: 'Assert-invalid v2 validation exits non-zero',
      purpose: 'Demonstrate query-mode versus assertion-mode validation exit behavior.',
      args: ['schema', 'validate', '--target', TARGET_LOGICAL_TYPE, '--namespace', SCHEMA_NAMESPACE, '--data', JSON.stringify(VALID_RECORD_NO_METADATA), '--assert-valid', '--json'],
      expectExit: 1,
      checks: [jsonCheck('assertion mode returns canonical schema-validation details', (json) => json.error === 'SCHEMA_VALIDATION_FAILED' && json.details?.targetLogicalType === TARGET_LOGICAL_TYPE && json.details?.namespace === SCHEMA_NAMESPACE && json.details?.schemaLogicalId === SCHEMA_LOGICAL_ID && json.details?.schemaVersion === 2 && Array.isArray(json.details?.errors) && json.details.errors.length > 0)],
      proves: ['STRUCTURED_VALIDATION_ERRORS_ARE_CONSISTENT'],
    },
    {
      id: 'B13b',
      title: 'Add invalid v2 record (expect rejection)',
      purpose: 'Prove the RecordService write path enforces the stricter v2 metadata requirement.',
      args: ['add', '--namespace', RECORD_NAMESPACE, '--type', TARGET_LOGICAL_TYPE, '--logical-id', V2_INVALID_RECORD_LOGICAL_ID, '--title', 'Valid title', '--content', VALID_RECORD_V1.content, '--json'],
      expectExit: 1,
      checks: [jsonCheck('v2 add reports schema validation failure', (json) => json.error === 'SCHEMA_VALIDATION_FAILED')],
    },
    {
      id: 'B13c',
      title: 'Confirm rejected v2 add was not persisted',
      purpose: 'Prove a v2 validation failure leaves no logical record behind.',
      args: ['get', V2_INVALID_RECORD_LOGICAL_ID, '--namespace', RECORD_NAMESPACE, '--json'],
      expectExit: 1,
      checks: [jsonCheck('rejected v2 record is not found', (json) => json.error === 'NOT_FOUND')],
    },
    {
      id: 'B13d',
      title: 'Add valid v2 record with metadata.owner',
      purpose: 'Prove the full write path accepts a record satisfying v2 and records validation provenance.',
      args: ['add', '--namespace', RECORD_NAMESPACE, '--type', TARGET_LOGICAL_TYPE, '--logical-id', V2_VALID_RECORD_LOGICAL_ID, '--title', 'V2 Valid Title', '--content', VALID_RECORD_V1.content, '--metadata', JSON.stringify({ owner: 'team-alpha' }), '--json'],
      expectExit: 0,
      checks: [jsonCheck('v2 add records exact schema v2 provenance', (json) => json.validatedBySchemaLogicalId === SCHEMA_LOGICAL_ID && json.validatedBySchemaVersion === 2)],
    },
    {
      id: 'B13e',
      title: 'Update legacy v1 record under compatible v2',
      purpose: 'Prove a record already compatible with the candidate schema can receive a v2-governed successor.',
      args: ['update', RECORD_LOGICAL_ID, '--namespace', RECORD_NAMESPACE, '--title', 'Updated under v2', '--json'],
      expectExit: 0,
      checks: [jsonCheck('legacy record update creates version 3 under schema v2', (json) => json.version === 3 && json.validatedBySchemaVersion === 2)],
    },
    {
      id: 'B14',
      title: 'Restore schema back to version 1',
      purpose: 'Demonstrate schema restore workflow and current-version pointer movement.',
      args: ['schema', 'restore', SCHEMA_LOGICAL_ID, '--namespace', SCHEMA_NAMESPACE, '--schema-version', '1', '--json'],
      expectExit: 0,
      checks: [
        jsonCheck('restore result references exact schema logical ID', (json) => json.logicalId === SCHEMA_LOGICAL_ID),
        jsonCheck('restore creates version 3 from version 1', (json) => json.version === 3 && json.targetLogicalType === TARGET_LOGICAL_TYPE),
      ],
      proves: ['SCHEMA_IS_VERSIONED', 'RESTORE_CHANGES_RUNTIME_VALIDATION'],
    },
    {
      id: 'B15',
      title: 'Validate payload without metadata after restore (expect valid again)',
      purpose:
        'Prove restore changed active schema semantics used by runtime validation (v1 behavior restored).',
      args: [
        'schema',
        'validate',
        '--target',
        TARGET_LOGICAL_TYPE,
        '--namespace',
        SCHEMA_NAMESPACE,
        '--data',
        JSON.stringify(VALID_RECORD_NO_METADATA),
        '--json',
      ],
      expectExit: 0,
      checks: [jsonCheck('validator reports valid=true', (json) => json.valid === true)],
      proves: ['RESTORE_CHANGES_RUNTIME_VALIDATION'],
    },
    {
      id: 'B15a',
      title: 'Write a record that is invalid under v2 but valid after restored v1',
      purpose: 'Prove restore changes the actual RecordService write policy, not only standalone validation output.',
      args: ['add', '--namespace', RECORD_NAMESPACE, '--type', TARGET_LOGICAL_TYPE, '--logical-id', `post_restore_${RUN_ID}`, '--title', 'Post restore record', '--content', VALID_RECORD_V1.content, '--json'],
      expectExit: 0,
      checks: [jsonCheck('write records restored v3 schema provenance', (json) => json.validatedBySchemaLogicalId === SCHEMA_LOGICAL_ID && json.validatedBySchemaVersion === 3)],
      proves: ['RESTORED_SCHEMA_IS_USED_BY_RECORD_WRITES', 'RESTORE_CHANGES_RUNTIME_VALIDATION'],
    },
    {
      id: 'B15b',
      title: 'Reject an invalid add under restored v1 without persistence',
      purpose: 'Prove the restored schema rejects invalid writes atomically, rather than only accepting formerly-v2-invalid valid data.',
      args: ['add', '--namespace', RECORD_NAMESPACE, '--type', TARGET_LOGICAL_TYPE, '--logical-id', `post_restore_invalid_${RUN_ID}`, '--title', 'no', '--content', 'short', '--json'],
      expectExit: 1,
      checks: [jsonCheck('invalid restored-schema add returns validation failure', (json) => json.error === 'SCHEMA_VALIDATION_FAILED')],
      proves: ['RESTORED_SCHEMA_IS_USED_BY_RECORD_WRITES'],
    },
    {
      id: 'B15c',
      title: 'Confirm invalid restored-schema add was not persisted',
      purpose: 'Verify the rejected restored-schema create did not create a logical ID or trigger a durable write.',
      args: ['get', `post_restore_invalid_${RUN_ID}`, '--namespace', RECORD_NAMESPACE, '--json'],
      expectExit: 1,
      checks: [jsonCheck('rejected restored-schema record is not found', (json) => json.error === 'NOT_FOUND')],
      proves: ['RESTORED_SCHEMA_IS_USED_BY_RECORD_WRITES'],
    },
    {
      id: 'B15d',
      title: 'Reject an invalid update under restored v1 without advancing version',
      purpose: 'Prove restored-schema update validation is atomic and preserves the current durable version.',
      args: ['update', `post_restore_${RUN_ID}`, '--namespace', RECORD_NAMESPACE, '--title', 'no', '--json'],
      expectExit: 1,
      checks: [jsonCheck('invalid restored-schema update returns validation failure', (json) => json.error === 'SCHEMA_VALIDATION_FAILED')],
      proves: ['RESTORED_SCHEMA_IS_USED_BY_RECORD_WRITES'],
    },
    {
      id: 'B15e',
      title: 'Confirm invalid restored-schema update preserved version and content',
      purpose: 'Verify rejection did not advance the version, change content, or mutate restored-schema provenance.',
      args: ['get', `post_restore_${RUN_ID}`, '--namespace', RECORD_NAMESPACE, '--json'],
      expectExit: 0,
      checks: [jsonCheck('record remains version one with unchanged content and restored provenance', (json) => json.currentVersion === 1 && json.content === VALID_RECORD_V1.content && json.validatedBySchemaVersion === 3)],
      proves: ['RESTORED_SCHEMA_IS_USED_BY_RECORD_WRITES'],
    },
    {
      id: 'B16',
      title: 'Inspect immutable restore history and provenance',
      purpose: 'Verify restore created a distinct current v3 copied from v1 with auditable source metadata.',
      args: ['schema', 'history', SCHEMA_LOGICAL_ID, '--namespace', SCHEMA_NAMESPACE, '--json'],
      expectExit: 0,
      checks: [
        jsonCheck('history is [3, 2, 1] with only v3 current', (json) => json.versions?.map((entry) => entry.version).join(',') === '3,2,1' && json.versions[0].isCurrent === true && json.versions[1].isCurrent === false && json.versions[2].isCurrent === false),
        jsonCheck('restore v3 is a new record with v1 schema and provenance', (json) => {
          const versions = Array.isArray(json.versions) ? json.versions : [];
          const [v3, , v1] = versions;
          return Boolean(v3 && v1) &&
            v3.recordId !== v1.recordId &&
            JSON.stringify(v3.payload?.jsonSchema) === JSON.stringify(v1.payload?.jsonSchema) &&
            v3.metadata?.restoredFromVersion === 1 &&
            v3.metadata?.restoredFromRecordId === v1.recordId;
        }),
      ],
      proves: ['SCHEMA_IS_VERSIONED', 'RESTORE_CHANGES_RUNTIME_VALIDATION'],
    },
  ];
}

function printAuditSummary() {
  summaryPrinted = true;
  section('Schema Test Harness: Step Audit Summary');
  const passed = AUDIT.filter((a) => a.passed).length;
  const failed = AUDIT.length - passed;

  AUDIT.forEach((row) => {
    console.log(`${row.passed ? 'PASS' : 'FAIL'} :: ${row.name}`);
    console.log(`  ${row.details}`);
  });

  console.log(`\nStep totals => passed: ${passed}, failed: ${failed}, total: ${AUDIT.length}`);
}

function printInvariantSummary() {
  section('Schema Test Harness: Invariant Summary');
  let allProven = true;

  const requiredEvidence = {
    HELP_EXPOSES_SCHEMA_SURFACE: ['H1', 'H2', 'H3', 'H4', 'H5', 'H6'],
    SCHEMA_IS_VERSIONED: ['B1c', 'B1d', 'B2', 'B10', 'B11', 'B14', 'B16'],
    VALIDATION_ON_ADD: ['B1c', 'B1d', 'B7', 'B8', 'B8a'],
    VALIDATION_ON_UPDATE: ['B1c', 'B1d', 'B9', 'B9a', 'B9b', 'B9c'],
    RESOLUTION_PATHS: ['B1c', 'B1d', 'B5', 'B6'],
    RESTORE_CHANGES_RUNTIME_VALIDATION: ['B1c', 'B1d', 'B12', 'B13', 'B13d', 'B13e', 'B14', 'B15', 'B15a', 'B16'],
    INVALID_SCHEMA_REGISTRATION_IS_ATOMIC: ['B1c', 'B1d', 'B1e', 'B1f'],
    RESTORED_SCHEMA_IS_USED_BY_RECORD_WRITES: ['B1c', 'B1d', 'B14', 'B15a', 'B15b', 'B15c', 'B15d', 'B15e'],
    STRUCTURED_VALIDATION_ERRORS_ARE_CONSISTENT: ['B1c', 'B1d', 'B8', 'B9', 'B13a'],
  };

  for (const [id, item] of Object.entries(INVARIANTS)) {
    const required = requiredEvidence[id];
    item.proven = required.every((stepId) => AUDIT.some((audit) => audit.passed && audit.name.startsWith(`STEP ${stepId}:`)));
    const state = item.proven ? 'PROVEN' : 'NOT PROVEN';
    if (!item.proven) allProven = false;
    console.log(`${state} :: ${id}`);
    console.log(`  Description: ${item.description}`);
    console.log(
      `  Evidence: ${item.evidence.length > 0 ? item.evidence.join(', ') : 'No successful step explicitly proved this invariant.'}`
    );
  }

  console.log('\nInvariant interpretation note:');
  console.log(
    '- NOT PROVEN means this harness did not collect sufficient evidence in this run; it may indicate either a real product issue or an early-step failure cascade.'
  );

  return allProven;
}

function runAudit() {
  printRuntimeContext();
  describeInvariantCatalog();

  section('Phase A: Schema Command Help Documentation Coverage');
  const helpSteps = buildHelpSteps();
  for (const step of helpSteps) {
    runVectorCommand(step);
  }

  if (HELP_ONLY) {
    section('Help-only mode complete');
    console.log('Skipping behavioral schema tests by request (--help-only).');
    printAuditSummary();
    const allProven = printInvariantSummary();
    const failures = AUDIT.filter((a) => !a.passed).length;
    const helpInvariantProven = INVARIANTS.HELP_EXPOSES_SCHEMA_SURFACE.proven;
    if (!allProven) {
      console.log(
        '\nNote: Some non-help invariants are expected to remain NOT PROVEN in --help-only mode.'
      );
    }
    if (!STRICT_MODE) {
      console.log(
        '\nReport-only mode is enabled. Exiting 0 so this script can be used for narrative/LLM analysis even when checks fail.'
      );
      process.exit(0);
    }
    process.exit(failures === 0 && helpInvariantProven ? 0 : 1);
  }

  section('Phase B: Live Schema Behavior & Invariant Verification');
  const behaviorSteps = buildBehaviorSteps();
  const fixtureSteps = behaviorSteps.filter((step) => ['B1', 'B1a', 'B1b', 'B1c', 'B1d', 'B1e', 'B1f'].includes(step.id));
  for (const step of fixtureSteps) {
    runVectorCommand(step);
    if (step.id === 'B1c') {
      cleanupRegistered = AUDIT.some((audit) => audit.name.startsWith('STEP B1c:') && audit.passed);
    }
  }

  const fixtureReady = fixtureSteps.every((step) =>
    AUDIT.some((audit) => audit.name.startsWith(`STEP ${step.id}:`) && audit.passed)
  );
  const lifecycleSteps = behaviorSteps.filter((step) => !fixtureSteps.includes(step));
  if (!fixtureReady) {
    section('Schema lifecycle skipped: fixture setup failed');
    for (const step of lifecycleSteps) {
      skipStep(step, 'schema namespace setup did not complete successfully');
    }
  } else {
    for (const step of lifecycleSteps) {
      runVectorCommand(step);
    }
  }

  const teardown = runVectorCommand({
    id: 'T1',
    title: 'Tear down generated schema namespace',
    purpose: 'Remove every schema and record fixture from this audit run without resetting the shared database.',
    args: ['namespace', 'delete', SCHEMA_NAMESPACE, '--force', '--json'],
    expectExit: 0,
    checks: [jsonCheck('deletes the generated schema namespace', (json) => json.name === SCHEMA_NAMESPACE && json.deleted === true)],
  });
  runVectorCommand({
    id: 'T2',
    title: 'Verify generated schema namespace is absent',
    purpose: 'Prove this audit leaves no namespace-scoped fixture data behind.',
    args: ['namespace', 'list', '--json'],
    expectExit: 0,
    checks: [jsonCheck('does not list the generated schema namespace', (json) => !json.namespaces?.some((entry) => entry.name === SCHEMA_NAMESPACE))],
  });
  if (teardown.passed) cleanupRegistered = false;

  printAuditSummary();
  const allProven = printInvariantSummary();

  const failures = AUDIT.filter((a) => !a.passed).length;
  if (!STRICT_MODE) {
    section('Final Result: REPORT COMPLETE (non-strict mode)');
    console.log('Strict mode is disabled, so script exits 0 regardless of failed checks.');
    console.log('Use the default strict mode for CI-style failure behavior.');
    process.exit(0);
  }

  if (failures > 0 || !allProven) {
    section('Final Result: FAIL');
    console.log('One or more step checks failed, or one or more invariants were not proven.');
    console.log('Review logs above for exact command output and failed assertions.');
    process.exit(1);
  }

  section('Final Result: PASS');
  console.log('All checks passed and all declared schema invariants were proven with explicit evidence.');
}

function emergencyFinalize(error) {
  section('Schema Test Harness: Unexpected Harness Error');
  console.log(`The harness caught an unexpected error and will report incomplete evidence: ${formatError(error)}`);
  AUDIT.push({
    name: 'HARNESS: unexpected error',
    passed: false,
    details: formatError(error),
  });

  try {
    if (cleanupRegistered) {
      const teardown = runVectorCommand({
        id: 'T-EMERGENCY',
        title: 'Emergency tear down generated schema namespace',
        purpose: 'Ensure an unexpected harness error does not leave this run\'s generated namespace behind.',
        args: ['namespace', 'delete', SCHEMA_NAMESPACE, '--force', '--json'],
        expectExit: 0,
        checks: [jsonCheck('deletes the generated schema namespace', (json) => json.name === SCHEMA_NAMESPACE && json.deleted === true)],
      });
      cleanupRegistered = !teardown.passed;
    }
  } catch (cleanupError) {
    AUDIT.push({ name: 'HARNESS: emergency teardown', passed: false, details: formatError(cleanupError) });
  } finally {
    if (!summaryPrinted) {
      printAuditSummary();
      printInvariantSummary();
    }
  }
}

function main() {
  try {
    runAudit();
  } catch (error) {
    emergencyFinalize(error);
    process.exit(1);
  }
}

main();
