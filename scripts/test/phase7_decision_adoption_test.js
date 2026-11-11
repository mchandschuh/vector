#!/usr/bin/env node
import { phase7DecisionAdoption } from '../../modules/sdlc/src/Phase7DecisionAdoption.mjs';

const strict = process.argv.includes('--strict'); const steps = []; const check = (id, title, test) => { const passed = Boolean(test()); steps.push({ id, title, passed }); console.log(`${passed ? 'PASS' : 'FAIL'} ${id}: ${title}`); return passed; };
console.log('Phase 07 P7-05 Decision Adoption Audit'); console.log('Scope: decision ownership, authority boundaries, deferred questions, and U1-U4 consumption.'); console.log('Non-goals: review state, inbox, roles, telemetry, execution, or automatic model escalation.');
check('H1', 'decision registry is valid', () => phase7DecisionAdoption.validate().valid);
check('B1', 'all decisions have explicit owner/outcome/evidence fields', () => phase7DecisionAdoption.decisions.every((decision) => decision.id && decision.owner && decision.outcome && Array.isArray(decision.evidence)));
check('N1', 'no adopted decision grants unauthorized authority', () => phase7DecisionAdoption.validate().issues.length === 0);
check('N2', 'broader unresolved questions remain explicitly deferred', () => phase7DecisionAdoption.openQuestions.length >= 2);
const success = steps.every((step) => step.passed); console.log(`Audit result: ${success ? 'PASS' : 'FAIL'}`); if (strict && !success) process.exit(1);