import { DomainError } from '../contracts/DomainError.js';
import type { ModuleRegistry } from '../modules/moduleRegistry.js';

/**
 * The only form of public cross-namespace reference (P4-D1). A bare local ID
 * remains valid same-namespace shorthand elsewhere but is never accepted here.
 */
export interface QualifiedLogicalRef {
  readonly namespace: string;
  readonly logicalId: string;
  readonly versionId?: string;
}

export function isQualifiedLogicalRef(value: unknown): value is QualifiedLogicalRef {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return typeof candidate.namespace === 'string' && candidate.namespace.trim().length > 0
    && typeof candidate.logicalId === 'string' && candidate.logicalId.trim().length > 0
    && (candidate.versionId === undefined || typeof candidate.versionId === 'string');
}

export interface CrossNamespaceEndpointDetails {
  readonly candidate: unknown;
}

/** Raised when a candidate cross-namespace endpoint is a bare ID or otherwise malformed. */
export class CrossNamespaceEndpointError extends DomainError<CrossNamespaceEndpointDetails> {
  readonly kind = 'CROSS_NAMESPACE_ENDPOINT_INVALID';
  readonly code = 'CROSS_NAMESPACE_ENDPOINT_INVALID' as const;
  constructor(details: CrossNamespaceEndpointDetails, options?: ErrorOptions) {
    super('A cross-namespace endpoint must be a qualified reference; a bare local ID is same-namespace shorthand only.', details, options);
    this.name = 'CrossNamespaceEndpointError';
  }
}

/**
 * Resolution-shape validation only — not authorization and not a write-path
 * guarantee. Rejects a bare string (same-namespace shorthand only) and any
 * malformed candidate; core never infers a namespace from context (P4-D1).
 */
export function resolveCrossNamespaceEndpoint(candidate: QualifiedLogicalRef | string): QualifiedLogicalRef {
  if (!isQualifiedLogicalRef(candidate)) throw new CrossNamespaceEndpointError({ candidate });
  return { namespace: candidate.namespace, logicalId: candidate.logicalId, ...(candidate.versionId !== undefined ? { versionId: candidate.versionId } : {}) };
}

/** Outcome of one authorization evaluation; reasonCode/message are present only when denied. */
export interface PolicyDecision {
  readonly allowed: boolean;
  readonly reasonCode?: string;
  readonly message?: string;
}

export interface CrossNamespaceRelationshipInput {
  readonly predicate: string;
  readonly source: QualifiedLogicalRef;
  readonly target: QualifiedLogicalRef;
}

export interface TraversalAuthorizationInput {
  readonly requestingNamespace: string;
  readonly target: QualifiedLogicalRef;
}

/**
 * Generic core evaluation seam (P4-D2). No module-specific branch may exist in any
 * implementation of this interface; a relationship-type definition's own declared
 * `crossNamespace` posture is a separate, independently enforced gate.
 */
export interface CrossNamespaceAuthorizationPolicy {
  canCreate(input: CrossNamespaceRelationshipInput): Promise<PolicyDecision>;
  canTraverse(input: TraversalAuthorizationInput): Promise<PolicyDecision>;
}

const DEFAULT_DENY_DECISION: PolicyDecision = Object.freeze({
  allowed: false,
  reasonCode: 'CROSS_NAMESPACE_POLICY_DEFAULT_DENY',
  message: 'No module explicitly permits this namespace pair; the default policy denies every pair (fail-closed).',
});

/**
 * Fail-closed default (P4-D2): denies every namespace pair until a future module
 * explicitly permits it. No module declares a permission in this step (P4-02
 * non-negotiable boundary); the optional ModuleRegistry parameter exists only so a
 * later module-permission adapter can extend evaluation without changing this
 * seam's public shape.
 */
export class DenyAllCrossNamespacePolicy implements CrossNamespaceAuthorizationPolicy {
  /**
   * Reserved for a future module-permission read path (P4-04+); the permission
   * grammar is an open operational question, so this default never reads it.
   */
  private readonly modules: ModuleRegistry | undefined;

  constructor(modules?: ModuleRegistry) {
    this.modules = modules;
  }

  async canCreate(_input: CrossNamespaceRelationshipInput): Promise<PolicyDecision> {
    void this.modules;
    return DEFAULT_DENY_DECISION;
  }

  async canTraverse(_input: TraversalAuthorizationInput): Promise<PolicyDecision> {
    void this.modules;
    return DEFAULT_DENY_DECISION;
  }
}
