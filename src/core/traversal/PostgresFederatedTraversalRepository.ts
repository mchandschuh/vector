import type { StorageProvider } from '../contracts/StorageProvider.js';
import type { FederatedNamespaceGraph, FederatedTraversalEdge, FederatedTraversalRepository } from './FederatedTraversalService.js';

interface NodeRow { logical_id: string; logical_type: string; }
interface DirectEdgeRow { relationship_id: string; predicate: string; inverse_predicate: string | null; source: string; target: string; }
interface AssertionEdgeRow {
  assertion_id: string; predicate: string;
  source_namespace: string; source_logical_id: string;
  target_namespace: string; target_logical_id: string;
}

/**
 * PostgreSQL adapter for `FederatedTraversalRepository`. Reads a namespace's own
 * current logical records and canonical direct relationships exactly as
 * `PostgresCurrentContextRepository` does today, plus every relationship assertion
 * (P4-D3: cross-namespace links are always assertions, never direct edges) where the
 * namespace is either endpoint, so a cross-namespace edge is discoverable from
 * either side. Returns `null` when the namespace itself does not exist, mapping to
 * the "unavailable" disclosure status (P4-D5).
 */
export class PostgresFederatedTraversalRepository implements FederatedTraversalRepository {
  constructor(private readonly storage: StorageProvider) {}

  async loadNamespaceGraph(namespace: string): Promise<FederatedNamespaceGraph | null> {
    const exists = await this.storage.query<{ name: string }>('SELECT name FROM namespaces WHERE name = $1', [namespace]);
    if (exists.length === 0) return null;

    const nodeRows = await this.storage.query<NodeRow>(
      'SELECT logical_id, logical_type FROM logical_records WHERE namespace = $1',
      [namespace],
    );

    const directRows = await this.storage.query<DirectEdgeRow>(
      `SELECT r.relationship_id AS relationship_id, r.relationship_type AS predicate,
              definition.policy ->> 'inversePredicate' AS inverse_predicate,
              r.from_logical_id AS source, r.to_logical_id AS target
       FROM relationships r
       JOIN logical_records source ON source.namespace = r.namespace AND source.logical_id = r.from_logical_id
       JOIN logical_records target ON target.namespace = r.namespace AND target.logical_id = r.to_logical_id
       LEFT JOIN active_relationship_definitions definition ON definition.namespace = r.namespace AND definition.definition_logical_id = r.definition_logical_id
       WHERE r.namespace = $1 AND r.endpoint_resolution = 'resolved' AND r.from_logical_id IS NOT NULL AND r.to_logical_id IS NOT NULL
       ORDER BY r.relationship_id`,
      [namespace],
    );

    const assertionRows = await this.storage.query<AssertionEdgeRow>(
      `SELECT assertion_id, predicate, source_namespace, source_logical_id, target_namespace, target_logical_id
       FROM relationship_assertions
       WHERE cross_namespace = true AND (source_namespace = $1 OR target_namespace = $1)
       ORDER BY assertion_id`,
      [namespace],
    );

    const edges: FederatedTraversalEdge[] = [
      ...directRows.map((row) => ({
        relationshipId: row.relationship_id,
        predicate: row.predicate,
        ...(row.inverse_predicate ? { inversePredicate: row.inverse_predicate } : {}),
        source: { namespace, logicalId: row.source },
        target: { namespace, logicalId: row.target },
      })),
      ...assertionRows.map((row) => ({
        relationshipId: row.assertion_id,
        predicate: row.predicate,
        source: { namespace: row.source_namespace, logicalId: row.source_logical_id },
        target: { namespace: row.target_namespace, logicalId: row.target_logical_id },
      })),
    ];

    return {
      nodes: nodeRows.map((row) => ({ logicalId: row.logical_id, logicalType: row.logical_type })),
      edges,
    };
  }
}
