export const SDLC_GRAPH_ANSWER_PROVIDER_ID = 'sdlc.authorized-graph-answer';
export const SDLC_GRAPH_ANSWER_PROVIDER_VERSION = '1.0.0';
export const GRAPH_ANSWER_MAX_DEPTH = 3;
export const GRAPH_ANSWER_MAX_NODES = 100;
export const GRAPH_ANSWER_MAX_PATHS = 100;
const GRAPH_ANSWER_TITLE_MAX_LENGTH = 200;
const GRAPH_ANSWER_SUMMARY_MAX_LENGTH = 500;

const DEFAULT_PREDICATES = Object.freeze(['addresses', 'contains', 'decomposes', 'dependsOn', 'implements', 'references', 'requires', 'validates']);

/** Pure U3 result normalizer; graph facts remain read-only commentary, never authority. */
export const sdlcGraphAnswerProvider = Object.freeze({
  providerId: SDLC_GRAPH_ANSWER_PROVIDER_ID,
  version: SDLC_GRAPH_ANSWER_PROVIDER_VERSION,
  async answer(request, context) {
    const input = normalizeRequest(request, context.namespace);
    if (input.error) return input.error;
    if (!context.currentContext?.get) return unavailable('GRAPH_CONTEXT_UNAVAILABLE', input);
    const contextResult = await context.currentContext.get(context.namespace, {
      anchor: input.anchor,
      allowedPredicates: input.predicates,
      maxDepth: input.maxDepth,
      maxNodes: input.maxNodes,
      maxPaths: input.maxPaths,
    });
    return composeResult(input, contextResult);
  },
});

function normalizeRequest(request, namespace) {
  if (!isObject(request) || !nonEmpty(request.anchor)) return { error: unavailable('QUERY_SCOPE_INVALID') };
  if (request.namespace !== undefined && request.namespace !== namespace) return { error: unavailable('QUERY_NAMESPACE_NOT_AUTHORIZED') };
  const maxDepth = bound(request.maxDepth, 0, GRAPH_ANSWER_MAX_DEPTH, 2);
  const maxNodes = bound(request.maxNodes, 1, GRAPH_ANSWER_MAX_NODES, 50);
  const maxPaths = bound(request.maxPaths, 1, GRAPH_ANSWER_MAX_PATHS, 50);
  if ([maxDepth, maxNodes, maxPaths].some((value) => value === null)) return { error: unavailable('QUERY_BOUNDS_INVALID') };
  const predicates = Array.isArray(request.predicates) && request.predicates.length
    ? [...new Set(request.predicates.filter(nonEmpty).map(String))].sort()
    : [...DEFAULT_PREDICATES];
  if (!predicates.length) return { error: unavailable('QUERY_PREDICATES_INVALID') };
  return { anchor: String(request.anchor), namespace, predicates, maxDepth, maxNodes, maxPaths };
}

function composeResult(input, contextResult) {
  const records = [...(contextResult?.records ?? [])].sort((a, b) => String(a.logicalId).localeCompare(String(b.logicalId)));
  const citations = records.map((record) => ({
    namespace: input.namespace,
    logicalId: record.logicalId,
    logicalType: record.logicalType,
    includedBecause: record.includedBecause,
    summary: {
      title: boundedText(record.title, GRAPH_ANSWER_TITLE_MAX_LENGTH),
      text: boundedText(record.summary, GRAPH_ANSWER_SUMMARY_MAX_LENGTH),
    },
  })).sort((a, b) => a.logicalId.localeCompare(b.logicalId));
  const warnings = [...(contextResult?.warnings ?? [])].map((warning) => warning.code).sort();
  const truncated = [...(contextResult?.truncated ?? [])].sort();
  const state = !records.some((record) => record.logicalId === input.anchor)
    ? 'unavailable'
    : warnings.includes('ANCHOR_NOT_FOUND') ? 'unavailable'
      : warnings.length || truncated.length ? 'partial' : 'answered';
  return Object.freeze({
    provider: { id: SDLC_GRAPH_ANSWER_PROVIDER_ID, version: SDLC_GRAPH_ANSWER_PROVIDER_VERSION },
    state,
    question: { anchor: input.anchor, namespace: input.namespace, predicates: input.predicates },
    scope: { namespace: input.namespace, bounds: contextResult?.bounds ?? { maxDepth: input.maxDepth, maxNodes: input.maxNodes, maxPaths: input.maxPaths } },
    sources: Object.freeze(citations),
    paths: Object.freeze([...(contextResult?.paths ?? [])]),
    freshness: { kind: 'current-state-read', watermark: contextResult?.watermark ?? null, stale: false },
    provenance: { source: 'CurrentContextService', query: 'bounded-authorized-current-graph', warnings: Object.freeze(warnings) },
    omitted: Object.freeze(truncated.map((reason) => ({ reason: `BOUND_${reason.toUpperCase()}` }))),
    authority: { isHumanDecision: false, isApproval: false, isReadinessOverride: false, isAcceptance: false },
    nonAuthority: 'This result is bounded graph commentary and cannot answer, approve, dispatch, accept, or close work.',
  });
}

function unavailable(reason, input = {}) {
  return Object.freeze({ provider: { id: SDLC_GRAPH_ANSWER_PROVIDER_ID, version: SDLC_GRAPH_ANSWER_PROVIDER_VERSION }, state: 'unavailable', question: { anchor: input.anchor ?? null, namespace: input.namespace ?? null }, scope: { bounds: input.maxDepth === undefined ? null : { maxDepth: input.maxDepth, maxNodes: input.maxNodes, maxPaths: input.maxPaths } }, sources: [], paths: [], freshness: { kind: 'not-read', stale: false }, provenance: { source: 'none', query: 'bounded-authorized-current-graph', warnings: [reason] }, omitted: [], authority: { isHumanDecision: false, isApproval: false, isReadinessOverride: false, isAcceptance: false }, nonAuthority: 'This result is unavailable commentary and has no authority.' });
}
function bound(value, min, max, fallback) { if (value === undefined) return fallback; return Number.isInteger(value) && value >= min && value <= max ? value : null; }
function nonEmpty(value) { return typeof value === 'string' && value.trim().length > 0; }
function isObject(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function boundedText(value, maxLength) {
  if (typeof value !== 'string') return null;
  return value.length <= maxLength ? value : `${value.slice(0, maxLength - 1)}…`;
}