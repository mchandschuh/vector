const BOUNDARY_STATES = new Set(['entered', 'passed', 'failed']);
const SENSITIVE_TEXT = /(?:api[-_ ]?key|access[-_ ]?token|auth(?:orization)?|bearer\s+|password|secret|credential|connection\s*string|process\.env|\.env\b|base64|-----BEGIN)/i;
const HIGH_ENTROPY_TOKEN = /[A-Za-z0-9_=-]{24,}/;
const SAFE_DETAIL_KEYS = new Set([
  'finishReason', 'sessionId', 'provider', 'model', 'timeoutMs',
  'settlementTimeoutSeconds', 'exitCode', 'signal', 'supervisorAlive',
  'supervisorWasAlive', 'cancellationRequested',
  'planTextPath', 'memoryDumpPath', 'actTextPath', 'eventLogPath',
  'eventLogMetadataPath', 'errorMessage',
]);

function assert(condition, message) {
  if (!condition) throw new Error(`Role telemetry: ${message}`);
}

function safeMessage(error) {
  const message = error instanceof Error ? error.message : String(error ?? '');
  if (!message) return { message: 'No error message was supplied.' };
  if (SENSITIVE_TEXT.test(message) || HIGH_ENTROPY_TOKEN.test(message)) {
    return { messageWithheld: true };
  }
  return { message: message.replace(/[\r\n\t]+/g, ' ').trim().slice(0, 320) };
}
function safeDetailString(value) {
  const text = String(value).replace(/[\r\n\t]+/g, ' ').trim().slice(0, 320);
  if (!text) return null;
  if (SENSITIVE_TEXT.test(text) || HIGH_ENTROPY_TOKEN.test(text)) return { messageWithheld: true };
  return text;
}

/** Extracts only a known provider connection failure shape from model/session text. */
export function extractSafeProviderError(value) {
  const text = String(value ?? '');
  const match = /Cannot connect to API\s*:{1,2}\s*(?:(?:AggregateError\s*:\s*)?connect\s+)?(?:[\w.-]+:\d+\s+)?(ETIMEDOUT|ECONNREFUSED|ENETUNREACH|EAI_AGAIN|ECONNRESET)\b/i.exec(text);
  return match ? `Cannot connect to API: connect ${match[1].toUpperCase()}` : null;
}

export function sanitizeRoleDetails(details, { root = process.cwd() } = {}) {
  if (!details || typeof details !== 'object' || Array.isArray(details)) return undefined;
  const output = {};
  for (const [key, value] of Object.entries(details)) {
    if (key === 'artifactPaths' && value && typeof value === 'object' && !Array.isArray(value)) {
      const paths = {};
      for (const [pathKey, pathValue] of Object.entries(value)) {
        if (typeof pathValue !== 'string' || !SAFE_DETAIL_KEYS.has(`${pathKey}Path`)) continue;
        const normalizedRoot = root.replace(/\\/g, '/').replace(/\/$/, '');
        const normalizedPath = pathValue.replace(/\\/g, '/');
        if (normalizedPath === normalizedRoot || normalizedPath.startsWith(`${normalizedRoot}/`)) paths[pathKey] = normalizedPath.slice(normalizedRoot.length + 1);
      }
      if (Object.keys(paths).length) output.artifactPaths = paths;
      continue;
    }
    if (!SAFE_DETAIL_KEYS.has(key)) continue;
    if (typeof value === 'number' && Number.isFinite(value)) output[key] = value;
    else if (typeof value === 'boolean') output[key] = value;
    else if (value === null) output[key] = null;
    else if (typeof value === 'string') {
      const safe = safeDetailString(value);
      if (safe !== null) output[key] = safe;
    }
  }
  return Object.keys(output).length ? output : undefined;
}

function safeStackLocations(error, root = process.cwd()) {
  if (!(error instanceof Error) || typeof error.stack !== 'string') return [];
  const normalizedRoot = root.replace(/\\/g, '/').replace(/\/$/, '');
  const locations = [];
  const seen = new Set();
  const re = /(?:file:\/\/)?(\/[^\s()]+):(\d+):(\d+)/g;
  for (const match of error.stack.matchAll(re)) {
    const absolutePath = match[1].replace(/\\/g, '/');
    let file = null;
    if (absolutePath.startsWith(`${normalizedRoot}/`)) file = absolutePath.slice(normalizedRoot.length + 1);
    else {
      const clineOffset = absolutePath.indexOf('/node_modules/@cline/');
      if (clineOffset !== -1) file = absolutePath.slice(clineOffset + 1);
    }
    if (!file || SENSITIVE_TEXT.test(file)) continue;
    const value = `${file}:${match[2]}:${match[3]}`;
    if (!seen.has(value)) {
      seen.add(value);
      locations.push(value);
    }
    if (locations.length === 3) break;
  }
  return locations;
}

export function sanitizeRoleError(error, { root = process.cwd() } = {}) {
  const message = error instanceof Error ? error.message : String(error ?? '');
  const locations = safeStackLocations(error, root);
  const details = sanitizeRoleDetails(error?.diagnostics, { root });
  const category = /Cannot read properties of (null|undefined) \(reading ['"][^'"]+['"]\)/.test(message)
    ? 'null-or-undefined-access'
    : details?.finishReason && details.finishReason !== 'completed'
      ? 'agent-turn-failure'
      : locations.some((location) => location.startsWith('node_modules/@cline/')) || /@cline\/|ClineCore/i.test(message)
        ? 'sdk-startup-error'
        : 'direct-role-error';
  return {
    category,
    errorType: error instanceof Error ? error.name : typeof error,
    ...safeMessage(error),
    ...(locations.length ? { locations } : {}),
    ...(details ? { details } : {}),
  };
}

export function normalizeBoundaryEvent(event, { root = process.cwd() } = {}) {
  assert(event && typeof event === 'object', 'event must be an object.');
  assert(typeof event.boundary === 'string' && /^[a-z][a-z0-9_-]*$/.test(event.boundary), 'boundary must be a lower-case identifier using letters, digits, hyphens, or underscores.');
  assert(BOUNDARY_STATES.has(event.state), `state must be one of ${[...BOUNDARY_STATES].join(', ')}.`);
  if (event.state === 'failed') assert(event.error, 'failed boundary events require an error.');
  const details = sanitizeRoleDetails(event.details ?? event.error?.diagnostics, { root });
  return {
    boundary: event.boundary,
    state: event.state,
    at: new Date().toISOString(),
    ...(event.error ? { error: sanitizeRoleError(event.error, { root }) } : {}),
    ...(details ? { details } : {}),
  };
}