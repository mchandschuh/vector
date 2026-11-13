import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateAuditDatabase } from './auditConfiguration.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const TSX = join(ROOT, 'node_modules', '.bin', 'tsx');
const CLI = join(ROOT, 'src', 'cli', 'main.ts');

export function testDatabaseEnvironment(database, baseEnvironment = process.env) {
  try { validateAuditDatabase(database); } catch (error) { return { error: error instanceof Error ? error.message : String(error) }; }
  return { environment: { ...process.env, ...baseEnvironment }, database: database.database };
}

export function parseJsonOutput(stdout, stderr = '') {
  for (const text of [stdout, stderr]) {
    for (let offset = text.indexOf('{'); offset >= 0; offset = text.indexOf('{', offset + 1)) {
      try { return JSON.parse(text.slice(offset)); } catch { /* locate a trailing JSON document */ }
    }
  }
  return undefined;
}

export function bootstrapPreflight(result) {
  const exitCode = typeof result.status === 'number' ? result.status : 1;
  const doctor = parseJsonOutput(result.stdout ?? '', result.stderr ?? '');
  if (exitCode !== 0) return { ready: false, reason: doctor?.checks?.namespace?.message ?? doctor?.checks?.migrations?.message ?? result.error?.message ?? `doctor exited ${exitCode}` };
  if (doctor?.ok !== true || doctor?.checks?.namespace?.status !== 'ok') return { ready: false, reason: doctor?.checks?.namespace?.message ?? 'doctor did not report a ready default namespace' };
  return { ready: true };
}

export function remediationCommand() {
  return `npm run prepare:test-db`;
}

export function preflightAggregateAudits({ database, environment = {}, spawn = spawnSync, cliArgs = [] } = {}) {
  const configured = testDatabaseEnvironment(database, environment);
  if ('error' in configured) return { ready: false, reason: configured.error, remediation: remediationCommand() };
  const result = spawn(TSX, [CLI, '--local', 'doctor', '--assert-healthy', '--json', ...cliArgs], { cwd: ROOT, encoding: 'utf8', env: configured.environment });
  const preflight = bootstrapPreflight(result);
  return { ...preflight, database: configured.database, remediation: preflight.ready ? undefined : remediationCommand() };
}

export function prepareTestDatabase({ database, environment = {}, spawn = spawnSync, cliArgs = [] } = {}) {
  const configured = testDatabaseEnvironment(database, environment);
  if ('error' in configured) return { ok: false, reason: configured.error };
  for (const args of [['--local', 'storage', 'migrate', '--json'], ['--local', 'init', '--json'], ['--local', 'namespace', 'create', 'default', '--json']]) {
    const result = spawn(TSX, [CLI, ...args, ...cliArgs], { cwd: ROOT, encoding: 'utf8', env: configured.environment });
    if (result.status !== 0) return { ok: false, reason: `${args.join(' ')} exited ${result.status ?? 'unknown'}`, result };
  }
  const preflight = preflightAggregateAudits({ database, environment: configured.environment, spawn, cliArgs });
  return { ok: preflight.ready, reason: preflight.reason, database: configured.database };
}