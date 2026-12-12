#!/usr/bin/env node

/**
 * Persistent local Vector instance operator commands.
 *
 * The helper owns orchestration only. Database migrations, core initialization,
 * and module installation remain explicit Vector commands; normal server startup
 * never resets storage or installs modules implicitly.
 */

import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { copyFile, cp, mkdir, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const instanceDirectory = resolve(process.env.VECTOR_INSTANCE_DIR ?? join(root, '.vector-instance'));
const instanceConfig = resolve(process.env.VECTOR_INSTANCE_CONFIG ?? join(instanceDirectory, 'vdbrc.json'));
process.env.VECTOR_INSTANCE_CONFIG = instanceConfig;
const namespace = process.env.VECTOR_NAMESPACE ?? 'default';
// Domain modules to install, e.g. VECTOR_MODULES=habits,personal, from the environment or .env.
// Vector itself names none; the core module ships with Vector and is always present.
const moduleIds = (process.env.VECTOR_MODULES ?? envFileValue('VECTOR_MODULES') ?? '')
  .split(',')
  .map((value) => value.trim())
  .filter(Boolean);
const composeProject = process.env.VECTOR_COMPOSE_PROJECT ?? 'vector';
// Domain modules are repositories named vector-module-<moduleId>, found beside this checkout unless
// VDB_MODULE_SOURCES_ROOT names another directory. They are staged into build/modules, which the
// runtime image copies to /app/modules next to the core module from this repository's modules/.
const moduleSourcesRoot = resolve(root, process.env.VDB_MODULE_SOURCES_ROOT ?? '..');
const stagedModulesRoot = join(root, 'build', 'modules');
const command = process.argv[2] ?? 'help';
const explicitReleaseTag = process.env.VECTOR_RELEASE_TAG;

// The checked-in .env is also used by host-side tests and may set
// VDB_DB_HOST=127.0.0.1. Every lifecycle command in this helper runs inside
// the Compose network, where PostgreSQL is addressed by its service name.
process.env.VDB_DB_HOST = 'postgres';
process.env.VDB_DB_PORT = '5432';

function fail(message) {
  console.error(`local-instance: ${message}`);
  process.exit(1);
}

function requireCommand(name) {
  const check = spawnSync('sh', ['-c', `command -v ${name}`], { encoding: 'utf8' });
  if (check.status !== 0) fail(`${name} is required but was not found on PATH.`);
}

function compose(args, options = {}) {
  const result = spawnSync('docker', ['compose', '--project-name', composeProject, ...args], {
    cwd: root,
    stdio: options.capture ? ['ignore', 'pipe', 'pipe'] : 'inherit',
    encoding: 'utf8',
    env: process.env,
  });
  if (result.status !== 0) fail(`docker compose ${args.join(' ')} failed.`);
  return result;
}

function releaseTag() {
  if (explicitReleaseTag) return explicitReleaseTag;
  const stamp = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
  return `local-${stamp}`;
}

function assertReleaseTag(tag) {
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(tag)) fail(`invalid release tag '${tag}'; use letters, numbers, dots, underscores, or hyphens.`);
  return tag;
}

async function filesUnder(directory) {
  const entries = (await readdir(directory, { withFileTypes: true }))
    .sort((left, right) => left.name.localeCompare(right.name));
  const files = [];
  for (const entry of entries) {
    if (entry.name === '.git') continue;
    const path = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await filesUnder(path));
    else if (entry.isFile()) files.push(path);
    else fail(`module source contains unsupported filesystem entry: ${path}`);
  }
  return files;
}

async function moduleIntegrity(moduleDirectory) {
  const canonicalRoot = await realpath(moduleDirectory);
  const hash = createHash('sha256');
  for (const path of await filesUnder(canonicalRoot)) {
    const name = relative(canonicalRoot, path).split(sep).join('/');
    const data = await readFile(path);
    hash.update(`${Buffer.byteLength(name)}:${name}:${data.byteLength}:`);
    hash.update(data);
  }
  return `sha256:${hash.digest('hex')}`;
}

function moduleSourceDirectory(moduleId) {
  return join(moduleSourcesRoot, `vector-module-${moduleId}`);
}

/** Copy the selected domain modules into build/modules/<moduleId>, without their .git and node_modules. */
async function stageModules() {
  await rm(stagedModulesRoot, { recursive: true, force: true });
  await mkdir(stagedModulesRoot, { recursive: true });
  for (const moduleId of moduleIds) {
    if (moduleId === 'core') fail('core ships with Vector; do not list it in VECTOR_MODULES.');
    const source = moduleSourceDirectory(moduleId);
    if (!existsSync(join(source, 'module-catalog.json'))) fail(`module '${moduleId}' was not found at ${source}; check out vector-module-${moduleId} there or set VDB_MODULE_SOURCES_ROOT.`);
    await cp(source, join(stagedModulesRoot, moduleId), { recursive: true, filter: (path) => !/[/\\](\.git|node_modules)([/\\]|$)/.test(relative(source, path) ? `/${relative(source, path)}` : '') });
  }
}

/** One KEY=value from this checkout's .env, if present; values are not interpreted further. */
function envFileValue(key) {
  const file = join(root, '.env');
  if (!existsSync(file)) return undefined;
  const line = readFileSync(file, 'utf8').split('\n').find((entry) => entry.startsWith(`${key}=`));
  return line === undefined ? undefined : line.slice(key.length + 1).trim().replace(/^(['"])(.*)\1$/, '$2');
}

async function moduleCandidate(moduleId) {
  const moduleDirectory = join(stagedModulesRoot, moduleId);
  if (!existsSync(join(moduleDirectory, 'index.mjs'))) fail(`module '${moduleId}' has no index.mjs in ${moduleDirectory}.`);
  const loaded = await import(pathToFileURL(join(moduleDirectory, 'index.mjs')).href);
  const module = loaded.vdbDomainModule;
  if (!module || module.id !== moduleId || !module.version) fail(`module '${moduleId}' has an invalid vdbDomainModule identity.`);
  return {
    moduleId,
    moduleVersion: module.version,
    sourceKind: 'local-path',
    sourceLocation: `/app/modules/${moduleId}`,
    entrypoint: 'index.mjs',
    sourceIntegrity: await moduleIntegrity(moduleDirectory),
  };
}

async function writeModuleConfig(tag) {
  await mkdir(instanceDirectory, { recursive: true });
  await stageModules();
  const candidates = await Promise.all(moduleIds.map(moduleCandidate));
  const config = {
    modules: {
      trustedLocalRoots: ['/app/modules'],
      allowPackageResolution: false,
      requiredIntegrity: true,
      installCandidates: candidates,
    },
  };
  const serialized = `${JSON.stringify(config, null, 2)}\n`;
  const releaseConfig = join(instanceDirectory, 'releases', tag, 'vdbrc.json');
  await mkdir(dirname(releaseConfig), { recursive: true });
  await writeFile(releaseConfig, serialized, { mode: 0o600 });
  await writeFile(instanceConfig, serialized, { mode: 0o600 });
  return candidates;
}

function vectorCommand(args) {
  const normalizedArgs = args.filter((arg) => arg !== '--json');
  compose(['run', '--rm', '--no-deps', '-e', 'VDB_DB_HOST=postgres', '-e', 'VDB_DB_PORT=5432', 'vector', 'node', 'dist/cli/main.js', '--local', '--json', ...normalizedArgs]);
}

function waitForHttp(path, expected = 200, attempts = 60) {
  const port = process.env.VDB_HTTP_PORT ?? '10001';
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const result = spawnSync('curl', ['--silent', '--show-error', '--output', '/dev/null', '--write-out', '%{http_code}', `http://127.0.0.1:${port}${path}`], { encoding: 'utf8' });
    if (result.status === 0 && Number(result.stdout) === expected) return;
    spawnSync('sleep', ['1']);
  }
  fail(`Vector did not return HTTP ${expected} from ${path} within ${attempts} seconds.`);
}

function waitForPostgres(attempts = 60) {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const result = spawnSync('docker', ['compose', '--project-name', composeProject, 'exec', '-T', 'postgres', 'pg_isready'], {
      cwd: root,
      stdio: 'ignore',
      env: process.env,
    });
    if (result.status === 0) return;
    spawnSync('sleep', ['1']);
  }
  fail(`PostgreSQL did not become ready within ${attempts} seconds.`);
}

function ensureNamespace() {
  vectorCommand(['namespace', 'create', namespace, '--description', 'Permanent local Vector instance namespace', '--json']);
}

async function prepare() {
  requireCommand('docker');
  requireCommand('curl');
  if (!existsSync(join(root, '.env'))) fail(`missing ${join(root, '.env')}; copy .env.example and set a permanent local password first.`);
  const tag = assertReleaseTag(releaseTag());
  await writeModuleConfig(tag);
  return tag;
}

async function init() {
  const tag = await prepare();
  process.env.VECTOR_IMAGE = `vector-runtime:${tag}`;
  compose(['build', 'vector', 'postgres']);
  compose(['up', '-d', 'postgres']);
  waitForPostgres();
  vectorCommand(['storage', 'migrate', '--json']);
  vectorCommand(['init', '--json']);
  ensureNamespace();
  for (const moduleId of moduleIds) vectorCommand(['module', 'install', moduleId, '--namespace', namespace, '--expected-version', await installedVersion(moduleId), '--json']);
  compose(['up', '-d', 'vector']);
  waitForHttp('/healthz', 200);
  waitForHttp('/readyz', 200);
  console.log(`Persistent Vector instance initialized with release image vector-runtime:${tag}.`);
}

async function installedVersion(moduleId) {
  const loaded = await import(pathToFileURL(join(stagedModulesRoot, moduleId, 'index.mjs')).href);
  return loaded.vdbDomainModule.version;
}

async function release() {
  const tag = await prepare();
  process.env.VECTOR_IMAGE = `vector-runtime:${tag}`;
  compose(['stop', 'vector']);
  compose(['build', 'vector']);
  compose(['up', '-d', 'postgres']);
  vectorCommand(['storage', 'migrate', '--json']);
  vectorCommand(['init', '--json']);
  ensureNamespace();
  for (const moduleId of moduleIds) vectorCommand(['module', 'install', moduleId, '--namespace', namespace, '--expected-version', await installedVersion(moduleId), '--json']);
  compose(['up', '-d', 'vector']);
  waitForHttp('/healthz', 200);
  waitForHttp('/readyz', 200);
  console.log(`Vector release ${tag} is running; PostgreSQL data volume was preserved.`);
}

async function rollback() {
  const tag = assertReleaseTag(process.argv[3] ?? '');
  const savedConfig = join(instanceDirectory, 'releases', tag, 'vdbrc.json');
  if (!existsSync(savedConfig)) fail(`no saved module config exists for release '${tag}'.`);
  await copyFile(savedConfig, instanceConfig);
  process.env.VECTOR_IMAGE = `vector-runtime:${tag}`;
  compose(['stop', 'vector']);
  compose(['up', '-d', 'vector']);
  waitForHttp('/healthz', 200);
  waitForHttp('/readyz', 200);
  console.log(`Vector rolled back to release ${tag}; PostgreSQL data volume was preserved.`);
}

async function backup() {
  requireCommand('docker');
  await mkdir(join(instanceDirectory, 'backups'), { recursive: true });
  const file = join(instanceDirectory, 'backups', `vector-${new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14)}.dump`);
  const result = spawnSync('sh', ['-c', 'docker compose --project-name "$1" exec -T postgres sh -c \'PGPASSWORD="$POSTGRES_PASSWORD" pg_dump --format=custom --username="$POSTGRES_USER" --dbname="$POSTGRES_DB"\' > "$2"', 'local-instance', composeProject, file], { cwd: root, stdio: 'inherit' });
  if (result.status !== 0) fail('database backup failed.');
  console.log(`Database backup written to ${file}.`);
}

function status() {
  requireCommand('docker');
  compose(['ps']);
  waitForHttp('/healthz', 200, 1);
  waitForHttp('/readyz', 200, 1);
  console.log('Vector is healthy and ready.');
}

function help() {
  console.log(`Usage: node scripts/local-instance.mjs <command>

Commands:
  init       Build, migrate, initialize, install modules, and start the permanent instance.
  release    Stop Vector, build a new release image, migrate/init/install, and restart Vector.
  rollback   Restart Vector from a previously built release tag and saved module config.
  status     Show Compose state and require /healthz plus /readyz.
  logs       Follow Vector/PostgreSQL logs.
  backup     Write a custom-format PostgreSQL backup under the instance directory.
  stop       Stop Vector and PostgreSQL without deleting the named data volume.

Environment:
  VECTOR_MODULES       Comma-separated domain module IDs to install, from the
                       environment or .env (default: none). Core is always present.
  VDB_MODULE_SOURCES_ROOT
                       Directory holding the vector-module-<id> repositories
                       (default: the parent of this checkout).
  VECTOR_NAMESPACE     Installation namespace (default: default).
  VECTOR_INSTANCE_DIR  Generated config/backups directory (default: .vector-instance).
  VECTOR_RELEASE_TAG   Explicit Docker image tag suffix for release.
`);
}

if (command === 'init') await init();
else if (command === 'release') await release();
else if (command === 'rollback') await rollback();
else if (command === 'status') status();
else if (command === 'logs') { requireCommand('docker'); compose(['logs', '--follow', '--tail=100', 'postgres', 'vector']); }
else if (command === 'backup') await backup();
else if (command === 'stop') { requireCommand('docker'); compose(['stop', 'vector', 'postgres']); }
else help();