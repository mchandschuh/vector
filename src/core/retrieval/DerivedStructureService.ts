/** Generic disposable cache entry. Its content is navigation-only, never canonical proof. */
export interface DerivedStructureInput {
  readonly namespace: string;
  readonly kind: string;
  readonly key: string;
  readonly content: Readonly<Record<string, unknown>>;
  readonly sourceIds: readonly string[];
  readonly algorithmVersion: string;
  readonly refreshedAt: string;
}

export interface DerivedStructure extends DerivedStructureInput {}

/** Public generic facade. Modules receive this cache API but no storage/transaction access. */
export interface DerivedStructureFacade {
  refresh(input: DerivedStructureInput): DerivedStructure;
  list(namespace: string, kind?: string): readonly DerivedStructure[];
  /** Removes every cached structure that could disclose a deleted/revoked source record. */
  tombstoneSource(sourceId: string): number;
}

/** Deterministic process-local cache for derived navigation structures (P5B-03). */
export class DerivedStructureService implements DerivedStructureFacade {
  private readonly entries = new Map<string, DerivedStructure>();

  refresh(input: DerivedStructureInput): DerivedStructure {
    validate(input);
    const entry = Object.freeze({
      ...input,
      content: Object.freeze({ ...input.content }),
      sourceIds: Object.freeze([...new Set(input.sourceIds)].sort()),
    });
    this.entries.set(keyFor(entry), entry);
    return entry;
  }

  list(namespace: string, kind?: string): readonly DerivedStructure[] {
    return Object.freeze([...this.entries.values()]
      .filter((entry) => entry.namespace === namespace && (kind === undefined || entry.kind === kind))
      .sort((left, right) => left.kind.localeCompare(right.kind) || left.key.localeCompare(right.key)));
  }
  tombstoneSource(sourceId: string): number {
    let removed = 0;
    for (const [key, entry] of this.entries) if (entry.sourceIds.includes(sourceId)) {
      this.entries.delete(key);
      removed += 1;
    }
    return removed;
  }
}

function keyFor(input: Pick<DerivedStructureInput, 'namespace' | 'kind' | 'key'>): string {
  return `${input.namespace}\u0000${input.kind}\u0000${input.key}`;
}

function validate(input: DerivedStructureInput): void {
  if (!input.namespace.trim() || !input.kind.trim() || !input.key.trim() || !input.algorithmVersion.trim()) throw new Error('Derived structure namespace, kind, key, and algorithm version are required.');
  if (!input.sourceIds.length || input.sourceIds.some((id) => !id.trim())) throw new Error('Derived structure source IDs are required.');
}