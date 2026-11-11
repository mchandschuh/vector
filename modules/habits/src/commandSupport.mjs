const LOGICAL_ID_PATTERN = /^[a-z][a-zA-Z0-9]*(?:[._-][a-zA-Z0-9]+)*$/;

export const SCORE_KEYS = Object.freeze([
  'physical',
  'cognitive',
  'psychological',
  'experiential',
  'social',
  'autonomy',
  'resourceCost',
  'initiationFeasibility',
  'maintenanceFeasibility',
  'recoveryRobustness',
]);

const GROWTH_KEYS = new Set(['physical', 'cognitive', 'psychological', 'experiential', 'social', 'autonomy']);

export const EMPTY_SCORES = Object.freeze(Object.fromEntries(SCORE_KEYS.map((key) => [key, null])));

export function assertLogicalId(value, field = 'logical ID') {
  if (typeof value !== 'string' || !LOGICAL_ID_PATTERN.test(value)) {
    throw new Error(`${field} must match ${LOGICAL_ID_PATTERN}`);
  }
  return value;
}

export function assertNonEmpty(value, field) {
  if (typeof value !== 'string' || value.trim().length === 0) throw new Error(`${field} is required`);
  return value.trim();
}

export function parseJsonObject(value, field) {
  let parsed;
  try { parsed = JSON.parse(String(value)); }
  catch { throw new Error(`${field} must be valid JSON`); }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error(`${field} must be a JSON object`);
  return parsed;
}

export function parseScorePatch(value) {
  const patch = value && typeof value === 'object' && !Array.isArray(value)
    ? value
    : parseJsonObject(value, 'scores');
  for (const [key, score] of Object.entries(patch)) {
    if (!SCORE_KEYS.includes(key)) throw new Error(`scores contains unknown dimension '${key}'`);
    if (score !== null && (!Number.isInteger(score) || score < (GROWTH_KEYS.has(key) ? -5 : 0) || score > 5)) {
      throw new Error(`scores.${key} must be null or an integer in ${GROWTH_KEYS.has(key) ? '-5..5' : '0..5'}`);
    }
  }
  return patch;
}

export function currentVersion(history, logicalId) {
  const current = history.find((version) => version.isCurrent);
  if (!current) throw new Error(`Current version is missing: ${logicalId}`);
  return current;
}

export async function requireHabit(context, habitId) {
  assertLogicalId(habitId, 'habit ID');
  const current = currentVersion(await context.records.getHistory(habitId, context.namespace), habitId);
  if (current.logicalType !== 'habit') throw new Error(`Record '${habitId}' is not a habit`);
  return current;
}

export function scorePayload({ existing, patch, horizonDays, confidence, rationale, scoredAt }) {
  const previous = existing?.payload?.scores && typeof existing.payload.scores === 'object'
    ? existing.payload.scores
    : EMPTY_SCORES;
  return {
    methodology: existing?.payload?.methodology ?? 'growth-centric-habit-framework-v1',
    method: 'inference',
    horizonDays: horizonDays ?? existing?.payload?.horizonDays ?? 90,
    confidence: confidence ?? existing?.payload?.confidence ?? 'unknown',
    scores: { ...EMPTY_SCORES, ...previous, ...patch },
    rationale: rationale ?? existing?.payload?.rationale ?? 'Inference score recorded without additional rationale.',
    scoredAt: scoredAt ?? existing?.payload?.scoredAt ?? new Date().toISOString(),
  };
}

export function relationshipOperation({ ref, predicate, source, target, actorId, reason }) {
  return {
    op: 'create-relationship',
    ref,
    input: {
      namespace: source.namespace,
      predicate,
      category: 'logical',
      source,
      target,
      actorId,
      reason,
    },
  };
}