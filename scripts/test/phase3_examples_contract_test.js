#!/usr/bin/env node
/** Static audit of closed target-state Phase 3 temporal JSON examples. */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const strict = process.argv.includes('--strict');
const text = readFileSync(join(root, '.docs/workflows/sdlc/phases/03/examples.md'), 'utf8');
const commands = readFileSync(join(root, '.docs/workflows/sdlc/phases/03/commands.md'), 'utf8');
const blocks = [...text.matchAll(/```json\n([\s\S]*?)\n```/g)].map((match) => JSON.parse(match[1]));
const errors = ['TEMPORAL_SCOPE_INVALID','TEMPORAL_SEGMENT_NOT_FOUND','TEMPORAL_POLICY_REQUIRED','TEMPORAL_NEVER_CARRY','TEMPORAL_REVALIDATION_REQUIRED','TEMPORAL_CORRECTION_CONFLICT','TEMPORAL_PROJECTION_LAG','TEMPORAL_PROJECTION_MISMATCH','TEMPORAL_REVISION_CONFLICT','TEMPORAL_VALID_TIME_INDETERMINATE','TEMPORAL_POLICY_PROVENANCE_INVALID','TEMPORAL_ROUTE_UNAVAILABLE'];
const steps = [];
function step(id, title, checks) { const outcomes = checks.map(([label, test]) => ({ label, passed: Boolean(test()) })); steps.push({ id, title, outcomes, passed: outcomes.every((entry) => entry.passed) }); }
const success = blocks.filter((value) => value.success === true && typeof value.action === 'string');
const failure = blocks.find((value) => value.success === false);
step('B1', 'validate exact Vector envelopes', [['all action results declare success true', () => success.length >= 5 && success.every((value) => value.result && !Object.hasOwn(value, 'ok'))], ['failure declares success false with a stable error envelope', () => failure?.action === 'temporal route unavailable' && failure?.error?.code === 'TEMPORAL_ROUTE_UNAVAILABLE' && typeof failure.error.message === 'string']]);
step('B2', 'validate transition, scope, and watermark contracts', [['preview has exact refs, decisions, and a numeric watermark', () => { const t = success.find((value) => value.action === 'update')?.result?.transition; return t?.base?.recordId && t?.successor?.recordId && Array.isArray(t.changedFields) && t?.decisions?.every((d) => d.segmentId && d.reasonCode && d.definition?.recordId) && /^(0|[1-9][0-9]*)$/.test(t?.sourceWatermark?.sourceSequence ?? ''); }], ['historical scope separates unknown valid material', () => { const value = success.find((item) => item.action === 'relationships' && item.result?.indeterminateRelationships); return Array.isArray(value?.result?.relationships) && Array.isArray(value?.result?.indeterminateRelationships) && value.result.indeterminateRelationships[0]?.validTime?.kind === 'unknown'; }]]);
step('B3', 'validate correction and projection reports', [['correction identifies prior and next revisions', () => { const value = success.find((item) => item.action === 'temporal-relationship-correct')?.result; return value?.correctedSegmentId && value?.priorRevisionId && value?.correctingRevisionId && value?.transactionTime?.prior?.from; }], ['projection report has canonical and projection watermarks plus recovery', () => { const value = success.find((item) => item.action === 'temporal-projection-verify')?.result; return typeof value?.consistent === 'boolean' && value?.canonicalWatermark?.sourceSequence && value?.projectionWatermark?.sourceSequence && typeof value?.recovery === 'string'; }]]);
step('B4', 'validate stable temporal error catalog', [['command contract lists every stable error and examples use only catalogued errors', () => errors.every((code) => commands.includes(`\`${code}\``)) && blocks.filter((value) => value.success === false).every((value) => errors.includes(value.error?.code))]]);
let passed = true;
console.log('Phase 3 Canonical Examples Audit'); console.log('Scope: static DTO/example compatibility only. Non-goals: CLI routing, persistence, and lifecycle execution.');
for (const entry of steps) { console.log(`${entry.passed ? 'PASS' : 'FAIL'} ${entry.id}: ${entry.title}`); for (const check of entry.outcomes) console.log(`  ${check.passed ? 'PASS' : 'FAIL'} ${check.label}`); passed &&= entry.passed; }
console.log(`Audit result: ${passed ? 'PASS' : 'FAIL'}`); if (strict && !passed) process.exit(1);
