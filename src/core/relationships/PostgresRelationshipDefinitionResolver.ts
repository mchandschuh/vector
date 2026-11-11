import type { StorageProvider } from '../contracts/StorageProvider.js';
import { PostgresActiveRelationshipDefinitionRepository } from './postgresRepositories.js';
import { validateRelationshipTypeDefinition } from './relationshipDefinition.js';
import { InvalidActiveRelationshipDefinitionError, type RelationshipDefinitionResolver, type ResolveRelationshipDefinitionInput, type ResolvedRelationshipDefinition } from './relationshipDefinitionResolver.js';

/** Deterministic exact → namespace default → protected core-default resolver. */
export class PostgresRelationshipDefinitionResolver implements RelationshipDefinitionResolver {
  private readonly cache = new Map<string, ResolvedRelationshipDefinition>();
  constructor(private readonly storage: StorageProvider) {}
  async resolve(input: ResolveRelationshipDefinitionInput): Promise<ResolvedRelationshipDefinition> {
    const cacheKey = keyFor(input);
    const cached = this.cache.get(cacheKey);
    if (cached) return cached;
    const resolved = await this.storage.withTransaction(async (tx) => {
      const repo = new PostgresActiveRelationshipDefinitionRepository(tx); const trace: Array<ResolvedRelationshipDefinition['resolutionTrace'][number]> = [];
      if (input.predicate) { const exact = await repo.findExact(input.namespace, input.predicate); if (exact) return selected(exact, 'namespace-exact', trace); trace.push({ kind: 'namespace-exact', outcome: 'not-found' }); }
      else trace.push({ kind: 'namespace-exact', outcome: 'inapplicable', detail: 'No predicate supplied.' });
      const local = await repo.findDefault(input.namespace, input.category); if (local) return selected(local, 'namespace-default', trace); trace.push({ kind: 'namespace-default', outcome: 'not-found', detail: `No ${input.category} default.` });
      const core = await repo.findDefault('default', input.category); if (core && core.source.kind === 'core-default') return selected(core, 'core-default', trace);
      throw new Error('Protected core default relationship definition is unavailable.');
    });
    this.cache.set(cacheKey, resolved);
    return resolved;
  }
  invalidate(namespace?: string): void {
    if (namespace === undefined) { this.cache.clear(); return; }
    for (const key of this.cache.keys()) if (key.startsWith(`${namespace}\u0000`)) this.cache.delete(key);
  }
}

function selected(active: { readonly definition: ResolvedRelationshipDefinition['definition']; readonly source: ResolvedRelationshipDefinition['source'] }, kind: ResolvedRelationshipDefinition['source']['kind'], trace: readonly ResolvedRelationshipDefinition['resolutionTrace'][number][]): ResolvedRelationshipDefinition {
  let issues: ReturnType<typeof validateRelationshipTypeDefinition>;
  try { issues = validateRelationshipTypeDefinition(active.definition); } catch { issues = [{ code: 'INVALID_DEFINITION_SHAPE', message: 'The active relationship definition has an invalid shape.' }]; }
  if (issues.length) throw new InvalidActiveRelationshipDefinitionError({ ...active.source, kind }, issues);
  return { definition: active.definition, source: { ...active.source, kind }, resolutionTrace: [...trace, { kind, outcome: 'selected', definitionLogicalId: active.definition.logicalId }] };
}
function keyFor(input: ResolveRelationshipDefinitionInput): string { return [input.namespace, input.predicate ?? '', input.category].join('\u0000'); }
