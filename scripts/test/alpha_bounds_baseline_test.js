#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { traverseGraph } from '../../src/core/traversal/GraphTraversalService.ts';
import { DefaultRelationshipContractValidator } from '../../src/core/relationships/RelationshipContractValidator.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const fixture = JSON.parse(await readFile(join(root, 'tests/fixtures/sdlc/gold-phase1.json'), 'utf8'));
const edges = fixture.relationships.map((edge, index) => ({ relationshipId: `gold_${index}`, predicate: edge.predicate, source: edge.from, target: edge.to }));
const allPredicates = [...new Set(edges.map((edge) => edge.predicate))].sort();
const started = performance.now();
const bounded = traverseGraph({ anchor: 'gold_feature_resilient_checkout', edges, allowedPredicates: allPredicates, maxDepth: 1, maxNodes: 2, maxPaths: 1 });
const elapsedMs = Number((performance.now() - started).toFixed(3));

let reads = 0;
const candidate = { predicate: 'decomposes', category: 'logical', source: { namespace: fixture.namespace, logicalId: 'gold_work_retry', recordId: 'gold_work_retry_v1', version: 1 }, sourceLogicalType: 'work-item', target: { namespace: fixture.namespace, logicalId: 'gold_work_checkout', recordId: 'gold_work_checkout_v1', version: 1 }, targetLogicalType: 'work-item', effectiveDefinition: { logicalId: 'gold_decomposes', predicate: 'decomposes', category: 'logical', ownerModuleId: 'sdlc', ownerModuleVersion: '1.0.0', storageMode: 'direct', acyclic: true }, definitionSource: { namespace: fixture.namespace, definitionVersion: 1, definitionLogicalId: 'gold_decomposes' } };
const context = { getModuleInstallation: async () => null, listAssertions: async () => [], getRecord: async () => null, listRelationships: async (query) => { reads++; if (query.predicate !== 'decomposes') return []; return [{ fromRefId: 'gold_work_checkout', toRefId: 'gold_work_retry' }]; } };
const violations = await new DefaultRelationshipContractValidator().validateCreate({ relationship: candidate }, context);
const report = { fixture: { records: fixture.records.length, relationships: fixture.relationships.length }, traversal: { elapsedMs, bounds: bounded.bounds, nodes: bounded.nodes.length, paths: bounded.paths.length, truncated: bounded.truncated, writes: 0 }, validation: { cycleQueryReads: reads, cycleDetected: violations.some((violation) => violation.code === 'RELATIONSHIP_CYCLE_DETECTED'), writes: 0 } };

// One duplicate-identity lookup plus one bounded predicate reachability lookup are
// expected; validation receives no write capability.
if (!report.validation.cycleDetected || report.validation.cycleQueryReads !== 2 || report.traversal.writes !== 0 || report.validation.writes !== 0) throw new Error('Alpha bounds baseline invariants failed.');
console.log(JSON.stringify(report, null, 2));