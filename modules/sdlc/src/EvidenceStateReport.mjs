const STATES = new Set(['eligible', 'associated', 'stale', 'inapplicable', 'unverifiable']);
/** Shapes caller-resolved observations into a transparent, non-adjudicating report. */
export function reportEvidenceState({ observations, applicability }) {
  const normalized = observations.map((observation) => ({
    id: observation.id,
    claimRef: observation.claimRef,
    predicate: observation.predicate,
    outcome: observation.outcome,
    state: STATES.has(observation.state) ? observation.state : 'unverifiable',
    reasons: [...(observation.reasons ?? [])].sort(),
    exactRefs: [...new Set(observation.exactRefs ?? [])].sort(),
    snapshotRef: observation.snapshotRef ?? null,
    provenance: observation.inherited === true ? 'inherited' : observation.assertionId ? 'authored-assertion' : 'direct',
    assertionId: observation.assertionId ?? null,
    inherited: observation.inherited === true,
  })).sort((a, b) => String(a.id).localeCompare(String(b.id)));
  const grouped = Object.fromEntries([...STATES].map((state) => [state, normalized.filter((item) => item.state === state)]));
  const contradictory = normalized.filter((item) => item.predicate === 'supports' || item.predicate === 'contradicts').reduce((accumulator, item) => { const key = item.claimRef ?? 'unscoped'; (accumulator[key] ??= new Set()).add(item.predicate); return accumulator; }, {});
  const conflicts = Object.entries(contradictory).filter(([, predicates]) => predicates.size > 1).map(([claimRef]) => claimRef).sort();
  const missing = normalized.filter((item) => item.state === 'unverifiable' || item.reasons.includes('MISSING_EVIDENCE')).map((item) => item.id);
  return { observations: normalized, groups: grouped, conflicts, missing, applicability: applicability ?? null, adjudicated: false };
}

export function createEvidenceStateReportCommands() { return [{ apiVersion: 1, name: 'sdlc evidence state-report', command: 'sdlc evidence state-report', describe: 'Report evidence states and contradictions without adjudication', supportsCommandFile: true, inputSchema: { title: 'SDLC evidence state report input', type: 'object', additionalProperties: false, required: ['observations'], properties: { observations: { type: 'array', minItems: 1, items: { type: 'object' } }, applicability: { type: 'object' } } }, builder: (yargs) => yargs.option('input', { type: 'string', demandOption: true }), parse: (argv) => JSON.parse(String(argv.input)), run: async (input) => reportEvidenceState(input) }]; }