import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { SchemaValidator } from '../../../src/core/schemas/SchemaValidator.js';
import { getInstallableDefinitions, readModuleCatalog, resolveCatalogArtifact } from '../../../src/core/schemas/ModuleCatalog.js';

export type SdlcCrossNamespaceDecision = 'allow' | 'deny';
export interface SdlcScenarioRecord { id: string; logicalType: string; namespace: string; document: Record<string, unknown>; }
export interface SdlcScenarioEdge { sourceId: string; predicate?: string; targetId: string; inheritedCrossNamespace?: SdlcCrossNamespaceDecision; }
export interface SdlcScenario { id: string; records: SdlcScenarioRecord[]; edges: SdlcScenarioEdge[]; }
export interface SdlcDomainViolation { code: string; message: string; edge?: SdlcScenarioEdge; recordId?: string; }
interface RelationshipPolicy { predicate: string; source: { allowedLogicalTypes: string[] }; target: { allowedLogicalTypes: string[] }; acyclic: boolean; storageMode: string; crossNamespace: 'allow' | 'deny' | 'inherit'; }

/** Resolves the three schema-supported cross-namespace modes without imposing a host authorization policy. */
export function evaluateSdlcCrossNamespacePolicy(policy: 'allow' | 'deny' | 'inherit', inherited?: SdlcCrossNamespaceDecision): boolean {
  return policy === 'allow' || (policy === 'inherit' && inherited === 'allow');
}

/** Pre-runtime reference evaluator for the enabled SDLC domain contract. It does not perform persistence or module loading. */
export class SdlcDomainContractEvaluator {
  private constructor(private readonly recordSchemas: Map<string, Record<string, unknown>>, private readonly policies: Map<string, RelationshipPolicy>, private readonly validator: SchemaValidator) {}

  static async fromModuleRoot(modulesRoot: string): Promise<SdlcDomainContractEvaluator> {
    const commonTypes = JSON.parse(await readFile(join(modulesRoot, 'core', 'schemas', 'common-types', 'core-common-types.schema.json'), 'utf8')) as Record<string, unknown>;
    const validator = new SchemaValidator({ trustedSchemas: [commonTypes] });
    const catalogFile = join(modulesRoot, 'sdlc', 'module-catalog.json');
    const catalog = await readModuleCatalog(catalogFile);
    const recordSchemas = new Map<string, Record<string, unknown>>();
    const policies = new Map<string, RelationshipPolicy>();
    for (const entry of getInstallableDefinitions(catalog)) {
      const artifact = JSON.parse(await readFile(resolveCatalogArtifact(catalogFile, entry), 'utf8')) as { payload: Record<string, unknown> };
      if (entry.kind === 'record') recordSchemas.set(entry.logicalType!, artifact.payload.jsonSchema as Record<string, unknown>);
      else policies.set(entry.predicate!, artifact.payload as unknown as RelationshipPolicy);
    }
    return new SdlcDomainContractEvaluator(recordSchemas, policies, validator);
  }

  evaluate(scenario: SdlcScenario): SdlcDomainViolation[] {
    const violations: SdlcDomainViolation[] = [];
    const records = new Map(scenario.records.map((record) => [record.id, record]));
    for (const record of scenario.records) {
      const schema = this.recordSchemas.get(record.logicalType);
      if (schema && !this.validator.validate(schema, record.document).valid) violations.push({ code: 'sdlc_invalid_document', message: `${record.id} fails its enabled record schema.`, recordId: record.id });
    }
    const namedEdges = scenario.edges.filter((edge) => edge.predicate);
    for (const edge of scenario.edges) {
      const source = records.get(edge.sourceId); const target = records.get(edge.targetId);
      if (!source || !target) { violations.push({ code: 'sdlc_missing_endpoint', message: 'Relationship endpoint is absent from the scenario.', edge }); continue; }
      if (!edge.predicate) continue; // protected core generic fallback is intentionally unconstrained.
      const policy = this.policies.get(edge.predicate);
      if (!policy) { violations.push({ code: 'sdlc_predicate_not_enabled', message: `${edge.predicate} is not an enabled SDLC predicate.`, edge }); continue; }
      if (!policy.source.allowedLogicalTypes.includes(source.logicalType) || !policy.target.allowedLogicalTypes.includes(target.logicalType)) violations.push({ code: 'sdlc_invalid_endpoint', message: `${source.logicalType} --${edge.predicate}--> ${target.logicalType} violates enabled policy.`, edge });
      if (source.namespace !== target.namespace) {
        const permitted = evaluateSdlcCrossNamespacePolicy(policy.crossNamespace, edge.inheritedCrossNamespace);
        if (!permitted) violations.push({ code: 'sdlc_cross_namespace_denied', message: `${edge.predicate} does not permit this cross-namespace edge.`, edge });
      }
    }
    for (const edge of namedEdges) if (this.policies.get(edge.predicate!)?.acyclic && introducesCycle(edge, namedEdges)) violations.push({ code: 'sdlc_cycle_detected', message: `${edge.predicate} would create a cycle.`, edge });
    return violations;
  }
}

function introducesCycle(candidate: SdlcScenarioEdge, edges: SdlcScenarioEdge[]): boolean {
  const graph = new Map<string, string[]>();
  for (const edge of edges.filter((edge) => edge.predicate === candidate.predicate)) graph.set(edge.sourceId, [...(graph.get(edge.sourceId) ?? []), edge.targetId]);
  const visit = (id: string, seen: Set<string>): boolean => id === candidate.sourceId || (seen.has(id) ? false : (seen.add(id), (graph.get(id) ?? []).some((next) => visit(next, seen))));
  return (graph.get(candidate.targetId) ?? []).some((next) => visit(next, new Set()));
}
