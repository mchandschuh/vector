export const SDLC_RUN_HEALTH_PROVIDER_ID = 'sdlc.run-health';
export const SDLC_RUN_HEALTH_PROVIDER_VERSION = '1.0.0';

const SECRET = /(?:password|secret|token|api[_-]?key|authorization|bearer)\s*[:=]\s*[^\s,;]+/giu;

export const sdlcRunHealthProvider = Object.freeze({
  providerId: SDLC_RUN_HEALTH_PROVIDER_ID,
  version: SDLC_RUN_HEALTH_PROVIDER_VERSION,
  summarize(input) {
    const safeEvents = (input?.events ?? []).map((event) => ({ id: event.id, kind: event.kind, state: event.state, text: sanitize(event.text), at: event.at })).sort((a, b) => String(a.id).localeCompare(String(b.id)));
    const coverage = input?.coverage ?? { state: 'unknown', authoritative: false };
    const command = input?.command ?? { state: 'not-started' };
    const budget = input?.budget ?? { state: 'within-limit' };
    const liveness = input?.heartbeat ? (input.heartbeat.stale === true ? 'stale' : 'live') : 'unknown';
    const containment = budget.state === 'exceeded' || command.state === 'crashed' ? 'contained' : 'uncontained';
    return Object.freeze({ provider: { id: SDLC_RUN_HEALTH_PROVIDER_ID, version: SDLC_RUN_HEALTH_PROVIDER_VERSION }, runId: input?.runId ?? null, liveness, command, validation: input?.validation ?? { state: 'not-run' }, budget, containment, coverage: { state: coverage.state, authoritative: coverage.authoritative === true }, events: Object.freeze(safeEvents), summarizer: { text: sanitize(input?.summarizer?.text), authoritative: false }, authority: { canContain: true, canAccept: false, canApprove: false, canOverrideCoverage: false } });
  },
});
function sanitize(value) { if (value === undefined || value === null) return null; return String(value).replace(SECRET, '[redacted]').slice(0, 500); }