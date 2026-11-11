import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const adoption = JSON.parse(readFileSync(join(ROOT, '.docs/workflows/sdlc/phases/08/decision-adoption.json'), 'utf8'));
const decisions = Object.freeze(adoption.adoptions.map((entry) => Object.freeze({ ...entry, constraints: Object.freeze([...entry.constraints]), routes: Object.freeze([...entry.routes]) })));
const REQUIRED_CONSTRAINTS = ['domain-neutral-control-plane', 'no-module-ddl', 'fresh-attempt-session', 'no-agent-database-authority', 'dedicated-executable-owner'];
const FORBIDDEN_CLAIMS = /(?:runtime|database|worker|cline|tool|queue|profile|wait|intake)\s+(?:is|are)\s+(?:already\s+)?(?:available|implemented|proven)|pretend(?:s|ed)?\s+runtime/i;

export const phase8DecisionAdoption = Object.freeze({
  phase: adoption.phase,
  version: adoption.version,
  decisions,
  deferredBeyondPhase: Object.freeze([...adoption.deferredBeyondPhase]),
  validate() {
    const issues = [];
    const ids = new Set();
    for (const decision of decisions) {
      if (ids.has(decision.id)) issues.push('DUPLICATE_DECISION_ID');
      ids.add(decision.id);
      if (!decision.owner || decision.constraints.length === 0 || decision.routes.length === 0) issues.push('DECISION_METADATA_MISSING');
      if (decision.constraints.some((constraint) => FORBIDDEN_CLAIMS.test(constraint))) issues.push('UNSAFE_DECISION_CONSTRAINT');
    }
    for (const constraint of REQUIRED_CONSTRAINTS) {
      if (!decisions.some((decision) => decision.constraints.includes(constraint))) issues.push(`REQUIRED_CONSTRAINT_MISSING:${constraint}`);
    }
    if (adoption.openQuestions.length !== 0) issues.push('P8_CLOSED_TERMS_HAVE_OPEN_QUESTIONS');
    if (adoption.deferredBeyondPhase.length < 5) issues.push('P8_DEFERRALS_INCOMPLETE');
    return Object.freeze({ valid: issues.length === 0, issues: Object.freeze([...new Set(issues)].sort()) });
  },
});
