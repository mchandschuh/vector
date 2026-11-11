#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { phase8DecisionAdoption } from '../../modules/sdlc/src/Phase8DecisionAdoption.mjs';

const strict = process.argv.includes('--strict');
const decisions = readFileSync('.docs/workflows/sdlc/phases/08/decisions.md', 'utf8');
const steps = [];
const check = (id, title, test) => { const passed = Boolean(test()); steps.push({ id, title, passed }); console.log(`${passed ? 'PASS' : 'FAIL'} ${id}: ${title}`); return passed; };

console.log('Phase 08 P8-01 Decision Adoption Audit');
console.log('Scope: closed terms, ownership, authority boundaries, idempotency, availability gates, and explicit deferrals.');
console.log('Non-goals: persistence, worker registration, queueing, live sessions, tool invocation, and runtime capability proof.');
check('H1', 'decision registry validates', () => phase8DecisionAdoption.validate().valid);
check('H2', 'all decisions have stable owner, constraints, and routes', () => phase8DecisionAdoption.decisions.every((decision) => /^P8-D\d+$/.test(decision.id) && decision.owner && decision.constraints.length > 0 && decision.routes.length > 0));
check('B1', 'closed terms cover every P8 contract family', () => ['Raw command/intake', 'Execution requirement', 'Agent profile', 'Worker registration', 'Capability grant', 'Queue projection', 'Attempt/lease', 'Agent tool definition', 'Attempt manifest', 'Session', 'Wait/condition', 'Runner result/evidence', 'Human answer', 'Review'].every((term) => decisions.includes(`| ${term} |`)));
check('N1', 'authority negatives and queue/tool boundaries are explicit', () => decisions.includes('Never infer architecture') && decisions.includes('Never an arbitrary job list') && decisions.includes('Not a CLI command') && /agent may propose bounded content only\. It cannot answer/.test(decisions));
check('N2', 'idempotency, correlation, failure-closed, and evidence rules are explicit', () => /Same source key and same canonical\s+input/.test(decisions) && decisions.includes('Correlation immutability') && decisions.includes('Failure closed') && decisions.includes('Observed evidence'));
check('D1', 'deferred scope is retained and runtime is not claimed', () => phase8DecisionAdoption.deferredBeyondPhase.length >= 5 && decisions.includes('not runtime evidence') && !/runtime capability is available/i.test(decisions));
const success = steps.every((step) => step.passed);
console.log(`Audit result: ${success ? 'PASS' : 'FAIL'}`);
if (strict && !success) process.exit(1);
