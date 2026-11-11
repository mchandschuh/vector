export const PHASE7_DECISION_ADOPTION_VERSION = '1.0.0';

const DECISIONS = Object.freeze([
  Object.freeze({ id: 'P7-D1', owner: 'workflow', outcome: 'Phase 07 consumes U1-U4 exact contracts and does not bypass their authority boundaries.', evidence: ['P7-01', 'P7-02', 'P7-03', 'P7-04'] }),
  Object.freeze({ id: 'P7-D2', owner: 'module:sdlc', outcome: 'Graph answers are bounded read-only facts and never human answers, approval, readiness override, or acceptance.', evidence: ['P7-03'] }),
  Object.freeze({ id: 'P7-D3', owner: 'module:sdlc', outcome: 'Coverage evaluation is policy/evaluator-owned and cannot manufacture Phase 02 evidence.', evidence: ['P7-04'] }),
  Object.freeze({ id: 'P7-D4', owner: 'workflow + module:sdlc', outcome: 'Independent review is separate from implementation and acceptance consumes exact coverage inputs.', evidence: ['P7-06'] }),
  Object.freeze({ id: 'P7-D5', owner: 'human authority', outcome: 'Policy-selected human questions remain human-attributed; graph commentary cannot answer them.', evidence: ['P7-07'] }),
  Object.freeze({ id: 'P7-D6', owner: 'runner + workflow', outcome: 'Technical retry, semantic revision, and policy escalation remain distinct deterministic states.', evidence: ['P7-06', 'P7-10'] }),
  Object.freeze({ id: 'P7-D7', owner: 'module:sdlc', outcome: 'Focused roles propose attributed content only; they cannot allocate criteria, dispatch, execute, review, accept, or close work.', evidence: ['P7-08', 'P7-09'] }),
  Object.freeze({ id: 'P7-D8', owner: 'workflow + runner', outcome: 'Deterministic facts are authoritative for containment and observability; summarizer output is commentary.', evidence: ['P7-10'] }),
  Object.freeze({ id: 'P7-D9', owner: 'deferred', outcome: 'Broad product discovery, W8 enrichment, broad W9/W10 composition, fleet scheduling, model scoring, and deployment remain deferred.', evidence: [] }),
]);

export const phase7DecisionAdoption = Object.freeze({ version: PHASE7_DECISION_ADOPTION_VERSION, decisions: DECISIONS, openQuestions: Object.freeze(['P7-Q1: broader multi-domain wait/fan-out semantics remain deferred beyond Phase 07.', 'P7-Q2: calibrated model quality scoring and automatic escalation remain deferred beyond Phase 07.']), validate() { const ids = new Set(); const issues = []; for (const decision of DECISIONS) { if (ids.has(decision.id)) issues.push('DUPLICATE_DECISION_ID'); ids.add(decision.id); if (!decision.owner || !decision.outcome) issues.push('DECISION_OWNER_OR_OUTCOME_MISSING'); if (/auto-approve|self-review|allocate.*criterion|passing command.*accept/i.test(decision.outcome)) issues.push('UNAUTHORIZED_AUTHORITY_CLAIM'); } return Object.freeze({ valid: issues.length === 0, issues: Object.freeze([...new Set(issues)].sort()), decisions: DECISIONS }); } });