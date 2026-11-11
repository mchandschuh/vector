const SAFE_ENVIRONMENT_NAME = /^[A-Z][A-Z0-9_]{0,63}$/;
const SECRET_NAME = /password|secret|token|api[_-]?key|credential|authorization|cookie|private[_-]?key/i;
const SAFE_ENVIRONMENT_VALUE = /^[A-Za-z0-9._:/-]{1,160}$/;
const LIVE_CONFIGURATION_NAMES = new Set([
  'CLINE_PROVIDER', 'CLINE_API_KEY',
]);
const LEGACY_LIVE_CONFIGURATION_NAMES = new Set([
  'P8_CLINE_PROVIDER', 'P8_CLINE_MODEL', 'P8_CLINE_API_KEY',
  'P9_REQUIREMENT_AUTHOR_PROVIDER', 'P9_REQUIREMENT_AUTHOR_MODEL', 'P9_REQUIREMENT_AUTHOR_API_KEY',
  'CLINE_MODEL', 'CLINE_PROVIDER_ID', 'CLINE_MODEL_ID',
  'OPENROUTER_API_KEY', 'ANTHROPIC_API_KEY', 'OPENAI_API_KEY',
]);
const STRIPPED_LIVE_CONFIGURATION_NAMES = new Set([...LIVE_CONFIGURATION_NAMES, ...LEGACY_LIVE_CONFIGURATION_NAMES]);

/**
 * Resolve one manifest owner's explicit live additions. Dedicated live owners receive
 * fresh evidence and event-log paths for the current aggregate run.
 */
export function resolveLiveAuditExecution(audit, { allowLiveAgents, runId, evidenceFile, sourceEnvironment = process.env, baseEnvironment = process.env }) {
  if (!allowLiveAgents) return { args: [], environment: sanitizeBaseEnvironment(baseEnvironment) };
  if (!audit || typeof audit !== 'object') throw new Error('LIVE_AUDIT_OWNER_REQUIRED');
  if (typeof runId !== 'string' || !runId) throw new Error('LIVE_AUDIT_RUN_ID_REQUIRED');
  if (typeof evidenceFile !== 'string' || !evidenceFile.startsWith('/')) throw new Error('LIVE_AUDIT_EVIDENCE_FILE_REQUIRED');
  const args = audit.liveArgs ?? [];
  const declaredEnvironment = audit.liveEnvironment ?? {};
  const declaredEnvironmentNames = audit.liveEnvironmentNames ?? [];
  validateLiveMetadata({ liveArgs: args, liveEnvironment: declaredEnvironment, liveEnvironmentNames: declaredEnvironmentNames }, audit.id ?? '<unknown>');
  const inheritedEnvironment = Object.fromEntries(declaredEnvironmentNames.filter((name) => typeof sourceEnvironment[name] === 'string').map((name) => [name, sourceEnvironment[name]]));
  const ownerPart = String(audit.id ?? 'owner').replace(/[^A-Za-z0-9._-]/g, '_');
  return {
    args: [...args],
    environment: {
      ...sanitizeBaseEnvironment(baseEnvironment),
      LIVE_AUDIT_RUN_ID: runId,
      LIVE_AUDIT_EVIDENCE_FILE: evidenceFile,
      LIVE_AUDIT_EVENT_LOG_FILE: `/tmp/${runId}-${ownerPart}-events.jsonl`,
      LIVE_AUDIT_EVENT_LOG_METADATA_FILE: `/tmp/${runId}-${ownerPart}-events.jsonl.meta.json`,
      ...inheritedEnvironment,
      ...declaredEnvironment,
    },
  };
}

export function validateLiveMetadata(metadata, auditId = '<unknown>') {
  const args = metadata?.liveArgs;
  if (args !== undefined && (!Array.isArray(args) || !args.every((arg) => typeof arg === 'string' && arg.length > 0 && !arg.includes('\0')))) {
    throw new Error(`audit '${auditId}' liveArgs must be non-empty strings.`);
  }
  const environment = metadata?.liveEnvironment;
  if (environment !== undefined && (!environment || typeof environment !== 'object' || Array.isArray(environment))) {
    throw new Error(`audit '${auditId}' liveEnvironment must be an object.`);
  }
  const names = metadata?.liveEnvironmentNames;
  if (names !== undefined && (!Array.isArray(names) || !names.every((name) => LIVE_CONFIGURATION_NAMES.has(name)))) throw new Error(`audit '${auditId}' liveEnvironmentNames contains an undeclared or unsafe name.`);
  for (const [name, value] of Object.entries(environment ?? {})) {
    if (!SAFE_ENVIRONMENT_NAME.test(name) || SECRET_NAME.test(name) || name === 'LIVE_AUDIT_RUN_ID' || name === 'LIVE_AUDIT_EVIDENCE_FILE') {
      throw new Error(`audit '${auditId}' liveEnvironment contains unsafe name '${name}'.`);
    }
    if (typeof value !== 'string' || !SAFE_ENVIRONMENT_VALUE.test(value)) throw new Error(`audit '${auditId}' liveEnvironment value for '${name}' is unsafe.`);
  }
}

export function sanitizeBaseEnvironment(environment) {
  return Object.fromEntries(Object.entries(environment ?? {}).filter(([name]) => !STRIPPED_LIVE_CONFIGURATION_NAMES.has(name) && name !== 'LIVE_AUDIT_RUN_ID' && name !== 'LIVE_AUDIT_EVIDENCE_FILE' && name !== 'P8_PHASE8_DURABLE_FIXTURE'));
}