#!/usr/bin/env node

/** Explicit offline bootstrap for the database used by aggregate operator audits. */
import { prepareTestDatabase } from './testDatabaseBootstrap.js';
import { auditDatabaseArgs, parseAuditDatabaseArgs } from './auditConfiguration.js';

let result;
try {
  const database = parseAuditDatabaseArgs(process.argv.slice(2));
  result = prepareTestDatabase({ database, cliArgs: auditDatabaseArgs(database) });
} catch (error) {
  console.error(`Could not prepare aggregate-audit database: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
if (result.ok) {
  console.log(`Prepared aggregate-audit database '${result.database}' with explicit storage migrate then init.`);
} else {
  console.error(`Could not prepare aggregate-audit database: ${result.reason}`);
  process.exitCode = 1;
}