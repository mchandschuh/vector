/**
 * Configuration Resolution
 * 
 * Loads and merges config from:
 * 1. Default values
 * 2. Environment variables (VDB_*)
 * 3. .vdbrc file (JSON)
 * 4. Command line arguments
 */

import { readFile } from 'fs/promises';
import { existsSync } from 'fs';
import { isAbsolute, join, resolve } from 'path';
import { VdbConfig, VdbResolvedConfig, DEFAULT_CONFIG, type ModuleRuntimeConfig } from './configTypes.js';

const ENV_PREFIX = 'VDB_';

function getEnvConfig(): Partial<VdbConfig> {
  const config: Partial<VdbConfig> = {};
  
  // Database config from environment
  if (process.env[`${ENV_PREFIX}DB_HOST`]) {
    config.database = {
      host: process.env[`${ENV_PREFIX}DB_HOST`]!,
      port: parseInt(process.env[`${ENV_PREFIX}DB_PORT`] || '5432', 10),
      database: process.env[`${ENV_PREFIX}DB_NAME`] || 'vdb',
      user: process.env[`${ENV_PREFIX}DB_USER`] || 'postgres',
      password: process.env[`${ENV_PREFIX}DB_PASSWORD`] || '',
      ssl: process.env[`${ENV_PREFIX}DB_SSL`] === 'true',
    };
  }
  
  // Embedding config from environment
  if (process.env[`${ENV_PREFIX}EMBEDDING_PROVIDER`]) {
    config.embedding = {
      provider: process.env[`${ENV_PREFIX}EMBEDDING_PROVIDER`] as VdbConfig['embedding']['provider'],
      model: process.env[`${ENV_PREFIX}EMBEDDING_MODEL`] || 'openai/text-embedding-3-small',
      apiKey: process.env[`${ENV_PREFIX}EMBEDDING_API_KEY`],
      baseUrl: process.env[`${ENV_PREFIX}EMBEDDING_BASE_URL`],
      dimensions: parseInt(process.env[`${ENV_PREFIX}EMBEDDING_DIMENSIONS`] || '1536', 10),
    };
  }
  
  // Logging config from environment
  if (process.env[`${ENV_PREFIX}LOG_LEVEL`]) {
    config.logging = {
      level: process.env[`${ENV_PREFIX}LOG_LEVEL`] as VdbConfig['logging']['level'],
      format: (process.env[`${ENV_PREFIX}LOG_FORMAT`] || 'text') as VdbConfig['logging']['format'],
    };
  }

  const moduleConfig: Partial<ModuleRuntimeConfig> = {};
  const roots = process.env[`${ENV_PREFIX}MODULE_TRUSTED_LOCAL_ROOTS`];
  if (roots !== undefined) moduleConfig.trustedLocalRoots = roots.split(process.platform === 'win32' ? ';' : ':');
  const allowPackages = process.env[`${ENV_PREFIX}MODULE_ALLOW_PACKAGE_RESOLUTION`];
  if (allowPackages !== undefined) moduleConfig.allowPackageResolution = parseBooleanEnv(`${ENV_PREFIX}MODULE_ALLOW_PACKAGE_RESOLUTION`, allowPackages);
  const requiredIntegrity = process.env[`${ENV_PREFIX}MODULE_REQUIRED_INTEGRITY`];
  if (requiredIntegrity !== undefined) moduleConfig.requiredIntegrity = parseBooleanEnv(`${ENV_PREFIX}MODULE_REQUIRED_INTEGRITY`, requiredIntegrity);
  if (Object.keys(moduleConfig).length > 0) config.modules = moduleConfig as ModuleRuntimeConfig;
  
  return config;
}

function parseBooleanEnv(name: string, value: string): boolean {
  if (value === 'true') return true;
  if (value === 'false') return false;
  throw new Error(`${name} must be exactly "true" or "false".`);
}

function normalizeModuleConfig(value: unknown, cwd: string): ModuleRuntimeConfig {
  if (!value || typeof value !== 'object') throw new Error('modules configuration must be an object.');
  const config = value as Partial<ModuleRuntimeConfig>;
  if (!Array.isArray(config.trustedLocalRoots)) throw new Error('modules.trustedLocalRoots must be an array.');
  if (typeof config.allowPackageResolution !== 'boolean') throw new Error('modules.allowPackageResolution must be a boolean.');
  if (typeof config.requiredIntegrity !== 'boolean') throw new Error('modules.requiredIntegrity must be a boolean.');
  const trustedLocalRoots = [...new Set(config.trustedLocalRoots.map((root) => {
    if (typeof root !== 'string' || root.trim() === '' || root.includes('\0') || /^[a-z][a-z0-9+.-]*:/i.test(root)) {
      throw new Error('modules.trustedLocalRoots entries must be non-empty filesystem paths, not URLs.');
    }
    const normalized = resolve(cwd, root);
    if (!isAbsolute(normalized)) throw new Error('modules.trustedLocalRoots entries must resolve to absolute paths.');
    return normalized;
  }))].sort((left, right) => left.localeCompare(right));
  if (!Array.isArray(config.installCandidates)) throw new Error('modules.installCandidates must be an array.');
  const installCandidates = config.installCandidates.map((candidate) => {
    if (!candidate || typeof candidate !== 'object') throw new Error('modules.installCandidates entries must be source descriptors.');
    const source = candidate as Partial<import('../modules/moduleSourceVerifier.js').DeclaredModuleSource>;
    if (typeof source.moduleId !== 'string' || source.moduleId.trim() === '' || typeof source.sourceKind !== 'string' || typeof source.sourceLocation !== 'string' || source.sourceLocation.trim() === '') throw new Error('modules.installCandidates entries require moduleId, sourceKind, and sourceLocation.');
    return { moduleId: source.moduleId, moduleVersion: source.moduleVersion, sourceKind: source.sourceKind as import('../modules/moduleIdentity.js').ModuleSourceKind, sourceLocation: source.sourceLocation, entrypoint: source.entrypoint, sourceIntegrity: source.sourceIntegrity };
  }).sort((left, right) => left.moduleId.localeCompare(right.moduleId));
  if (new Set(installCandidates.map((candidate) => candidate.moduleId)).size !== installCandidates.length) throw new Error('modules.installCandidates must not declare a module ID more than once.');
  return { trustedLocalRoots, allowPackageResolution: config.allowPackageResolution, requiredIntegrity: config.requiredIntegrity, installCandidates };
}

async function getFileConfig(cwd: string): Promise<Partial<VdbConfig>> {
  const configPaths = [
    join(cwd, '.vdbrc'),
    join(cwd, '.vdbrc.json'),
    join(cwd, 'vdb.config.json'),
    join(process.env.HOME || '', '.vdbrc'),
    join(process.env.HOME || '', '.config', 'vdb.json')
  ];
  
  for (const configPath of configPaths) {
    if (existsSync(configPath)) {
      try {
        const content = await readFile(configPath, 'utf-8');
        return JSON.parse(content);
      } catch (error) {
        console.warn(`Failed to load config from ${configPath}:`, error);
      }
    }
  }
  
  return {};
}

export async function resolveConfig(cwd: string, cliArgs?: Partial<VdbConfig>): Promise<VdbResolvedConfig> {
  // Merge in order of precedence (later overrides earlier)
  const config: VdbConfig = {
    database: { ...DEFAULT_CONFIG.database! },
    embedding: { ...DEFAULT_CONFIG.embedding! },
    logging: { ...DEFAULT_CONFIG.logging! },
    modules: { ...DEFAULT_CONFIG.modules! },
  };
  
  // Apply defaults
  // (already done above)
  
  // Apply file config
  const fileConfig = await getFileConfig(cwd);
  Object.assign(config.database, fileConfig.database);
  Object.assign(config.embedding, fileConfig.embedding);
  Object.assign(config.logging, fileConfig.logging);
  Object.assign(config.modules, fileConfig.modules);
  
  // Apply environment config
  const envConfig = getEnvConfig();
  if (envConfig.database) Object.assign(config.database, envConfig.database);
  if (envConfig.embedding) Object.assign(config.embedding, envConfig.embedding);
  if (envConfig.logging) Object.assign(config.logging, envConfig.logging);
  if (envConfig.modules) Object.assign(config.modules, envConfig.modules);
  
  // Apply CLI args (highest precedence)
  if (cliArgs?.database) Object.assign(config.database, cliArgs.database);
  if (cliArgs?.embedding) Object.assign(config.embedding, cliArgs.embedding);
  if (cliArgs?.logging) Object.assign(config.logging, cliArgs.logging);
  if (cliArgs?.modules) Object.assign(config.modules, cliArgs.modules);

  config.modules = normalizeModuleConfig(config.modules, cwd);
  
  return {
    ...config,
    resolvedAt: new Date(),
    cwd
  };
}

/** Parse the database subset used by explicit aggregate-audit invocations. */
export function parseCliDatabaseArgs(args: readonly string[]): Partial<VdbConfig> {
  const database: Partial<NonNullable<VdbConfig['database']>> = {};
  const keys = { '--db-host': 'host', '--db-port': 'port', '--db-name': 'database', '--db-user': 'user', '--db-password': 'password' } as const;
  let ssl: boolean | undefined;
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index]!;
    const match = /^(--db-host|--db-port|--db-name|--db-user|--db-password)(?:=(.*))?$/.exec(argument);
    if (match) {
      const value = match[2] ?? args[++index];
      if (value === undefined || value.startsWith('--')) throw new Error(`${match[1]} requires a value.`);
      const key = keys[match[1] as keyof typeof keys];
      (database as Record<string, unknown>)[key] = key === 'port' ? Number(value) : value;
    } else if (argument === '--db-ssl') ssl = true;
    else if (argument === '--no-db-ssl') ssl = false;
  }
  if (ssl !== undefined) database.ssl = ssl;
  return Object.keys(database).length > 0 ? { database: database as VdbConfig['database'] } : {};
}

export function getDatabaseUrl(config: VdbResolvedConfig): string {
  const { host, port, database, user, password, ssl } = config.database;
  const sslPart = ssl ? '?sslmode=require' : '';
  return `postgresql://${user}:${password}@${host}:${port}/${database}${sslPart}`;
}