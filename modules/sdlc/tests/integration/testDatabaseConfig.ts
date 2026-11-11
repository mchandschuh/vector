import type { VdbResolvedConfig } from '../../../../src/core/config/configTypes.js';

type Environment = NodeJS.ProcessEnv;

type DiagnosticWriter = (message: string) => void;

const defaultDiagnosticWriter: DiagnosticWriter = (message) => {
  process.stderr.write(`${message}\n`);
};

function firstNonEmpty(environment: Environment, names: string[]): { value: string | undefined; source: string } {
  for (const name of names) {
    const value = environment[name];
    if (typeof value === 'string' && value.length > 0) return { value, source: name };
  }
  return { value: undefined, source: names[0] };
}

function optionalBoolean(environment: Environment, name: string): { value: boolean; source: string } {
  return { value: environment[name] === 'true', source: environment[name] === undefined ? `default:false` : name };
}

function describeResolution(fields: Record<string, { value: string | number | boolean | undefined; source: string }>, password: string | undefined) {
  return {
    source: 'sdlc-integration-test-database-config',
    fields: Object.fromEntries(Object.entries(fields).map(([name, field]) => [name, { source: field.source, configured: !field.source.startsWith('default:') }])),
    host: fields.host.value,
    port: fields.port.value,
    database: fields.database.value,
    user: fields.user.value,
    ssl: fields.ssl.value,
    passwordConfigured: password !== undefined,
    passwordType: typeof password,
  };
}

/**
 * Resolves the real-PostgreSQL test connection without exposing credentials.
 * Explicit VDB_DB_* variables win; the VDB_POSTGRES_* names used by Compose are
 * accepted as a fallback so the documented Docker setup works without a manual
 * shell-only variable translation.
 */
export function resolveIntegrationDatabaseConfig(
  environment: Environment = process.env,
  writeDiagnostic: DiagnosticWriter = defaultDiagnosticWriter,
): VdbResolvedConfig {
  const host = firstNonEmpty(environment, ['VDB_DB_HOST', 'VDB_POSTGRES_HOST']);
  const port = firstNonEmpty(environment, ['VDB_DB_PORT', 'VDB_POSTGRES_PORT']);
  const database = firstNonEmpty(environment, ['VDB_DB_NAME', 'VDB_TEST_DATABASE']);
  const user = firstNonEmpty(environment, ['VDB_DB_USER', 'VDB_POSTGRES_USER']);
  const password = firstNonEmpty(environment, ['VDB_DB_PASSWORD', 'VDB_POSTGRES_PASSWORD']);
  const ssl = optionalBoolean(environment, 'VDB_DB_SSL');
  const resolved = {
    host: { value: host.value ?? '127.0.0.1', source: host.value === undefined ? 'default:127.0.0.1' : host.source },
    port: { value: Number(port.value ?? 5432), source: port.value === undefined ? 'default:5432' : port.source },
    database: { value: database.value ?? 'vdb_test', source: database.value === undefined ? 'default:vdb_test' : database.source },
    user: { value: user.value ?? 'vdb', source: user.value === undefined ? 'default:vdb' : user.source },
    ssl,
  };

  if (environment.VDB_DB_DIAGNOSTICS === '1') {
    writeDiagnostic(`[postgres-config] ${JSON.stringify(describeResolution(resolved, password.value))}`);
  }

  if (password.value === undefined) {
    throw new Error(`[postgres-config] Missing PostgreSQL password; set VDB_DB_PASSWORD or VDB_POSTGRES_PASSWORD (host=${resolved.host.value}, port=${resolved.port.value}, database=${resolved.database.value}, user=${resolved.user.value}).`);
  }
  if (!Number.isInteger(resolved.port.value) || resolved.port.value < 1 || resolved.port.value > 65535) {
    throw new Error(`[postgres-config] Invalid PostgreSQL port from ${resolved.port.source}.`);
  }

  return {
    provider: 'postgresql',
    database: {
      host: resolved.host.value,
      port: resolved.port.value,
      database: resolved.database.value,
      user: resolved.user.value,
      password: password.value,
      ssl: resolved.ssl.value,
    },
    embedding: { provider: 'openrouter', model: 'test', apiKey: 'test', dimensions: 1536 },
    logging: { level: 'info', format: 'text' },
    modules: {
      trustedLocalRoots: [],
      allowPackageResolution: false,
      requiredIntegrity: true,
      installCandidates: [],
    },
    resolvedAt: new Date(),
    cwd: process.cwd(),
  };
}