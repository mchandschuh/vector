/**
 * Explicit PostgreSQL configuration contract for aggregate audits.
 *
 * This module intentionally does not read process.env or configuration files.
 * The aggregate runner must receive every connection value from its command
 * line and pass the resulting object to each child process.
 */

const OPTION_NAMES = Object.freeze({
  host: '--db-host',
  port: '--db-port',
  database: '--db-name',
  user: '--db-user',
  password: '--db-password',
});

export function parseAuditDatabaseArgs(argv) {
  const values = {};
  let ssl;
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === '--db-ssl') {
      ssl = true;
      continue;
    }
    if (argument === '--no-db-ssl') {
      ssl = false;
      continue;
    }
    const entry = Object.entries(OPTION_NAMES).find(([, option]) => argument === option || argument.startsWith(`${option}=`));
    if (!entry) continue;
    const [key, option] = entry;
    const inline = argument.startsWith(`${option}=`) ? argument.slice(option.length + 1) : undefined;
    const value = inline ?? argv[++index];
    if (value === undefined || value === '' || value.startsWith('--')) throw new Error(`${option} requires a non-empty value.`);
    if (Object.hasOwn(values, key)) throw new Error(`${option} may be specified only once.`);
    values[key] = value;
  }
  if (ssl === undefined) throw new Error('Specify exactly one of --db-ssl or --no-db-ssl.');
  const database = { ...values, port: values.port === undefined ? undefined : Number(values.port), ssl };
  validateAuditDatabase(database);
  return database;
}

export function auditDatabaseFromArgv(argv) {
  return parseAuditDatabaseArgs(argv);
}

export function validateAuditDatabase(database) {
  for (const key of ['host', 'database', 'user', 'password']) {
    if (typeof database?.[key] !== 'string' || database[key].trim() === '') throw new Error(`Database option '${key}' is required and must be non-empty.`);
  }
  if (!Number.isInteger(database.port) || database.port < 1 || database.port > 65535) throw new Error('Database option port must be an integer from 1 through 65535.');
  if (typeof database.ssl !== 'boolean') throw new Error('Database option ssl must be boolean.');
  return database;
}

export function auditDatabaseArgs(database) {
  validateAuditDatabase(database);
  return [
    OPTION_NAMES.host, database.host,
    OPTION_NAMES.port, String(database.port),
    OPTION_NAMES.database, database.database,
    OPTION_NAMES.user, database.user,
    OPTION_NAMES.password, database.password,
    database.ssl ? '--db-ssl' : '--no-db-ssl',
  ];
}

export function auditDatabaseEnvironment(database, baseEnvironment = {}) {
  validateAuditDatabase(database);
  return {
    ...baseEnvironment,
    VDB_DB_HOST: database.host,
    VDB_DB_PORT: String(database.port),
    VDB_DB_NAME: database.database,
    VDB_DB_USER: database.user,
    VDB_DB_PASSWORD: database.password,
    VDB_DB_SSL: String(database.ssl),
  };
}

export function redactedAuditDatabase(database) {
  validateAuditDatabase(database);
  return { ...database, password: '[redacted]' };
}