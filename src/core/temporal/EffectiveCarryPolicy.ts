import { createHash } from 'node:crypto';
import { CARRY_POLICIES, type CarryPolicy } from '../relationships/relationshipDefinition.js';

export class InvalidCarryPolicyOverrideError extends Error {
  readonly code = 'TEMPORAL_CARRY_POLICY_OVERRIDE_INVALID' as const;
  constructor(message: string) { super(message); this.name = 'InvalidCarryPolicyOverrideError'; }
}

export interface EffectiveCarryPolicyInput {
  readonly definitionRecordId: string;
  readonly definitionPolicy: CarryPolicy;
  readonly definitionPolicyDigest: string;
  readonly override?: CarryPolicy;
}

/** Immutable provenance captured on a relationship segment at creation time. */
export interface EffectiveCarryPolicy {
  readonly definitionRecordId: string;
  readonly definitionPolicy: CarryPolicy;
  readonly definitionPolicyDigest: string;
  readonly override?: CarryPolicy;
  readonly effectivePolicy: CarryPolicy;
  readonly effectivePolicyDigest: string;
}

/**
 * Resolves a definition default and optional per-instance override without any storage
 * dependency. Exact-provenance defaults (`never`) cannot become inheritable by override.
 */
export function resolveEffectiveCarryPolicy(input: EffectiveCarryPolicyInput): EffectiveCarryPolicy {
  if (!input.definitionRecordId) throw new InvalidCarryPolicyOverrideError('An exact definition record is required.');
  if (!input.definitionPolicyDigest.startsWith('sha256:')) throw new InvalidCarryPolicyOverrideError('A definition policy digest is required.');
  if (!isCarryPolicy(input.definitionPolicy)) throw new InvalidCarryPolicyOverrideError('The definition carry policy is invalid.');
  if (input.override !== undefined && !isCarryPolicy(input.override)) throw new InvalidCarryPolicyOverrideError('The carry policy override is invalid.');
  if (input.definitionPolicy === 'never' && input.override !== undefined && input.override !== 'never') {
    throw new InvalidCarryPolicyOverrideError('A never-policy definition cannot be overridden to an inheritable policy.');
  }
  const effectivePolicy = input.override ?? input.definitionPolicy;
  const provenance = { definitionRecordId: input.definitionRecordId, definitionPolicy: input.definitionPolicy, definitionPolicyDigest: input.definitionPolicyDigest, override: input.override, effectivePolicy };
  return { ...provenance, effectivePolicyDigest: `sha256:${createHash('sha256').update(canonicalJson(provenance)).digest('hex')}` };
}

/** Stable digest for the selected definition's carry default. */
export function digestDefinitionCarryPolicy(policy: CarryPolicy): string {
  return `sha256:${createHash('sha256').update(canonicalJson({ carryPolicy: policy })).digest('hex')}`;
}

function isCarryPolicy(value: unknown): value is CarryPolicy { return typeof value === 'string' && (CARRY_POLICIES as readonly string[]).includes(value); }
function canonicalJson(value: Record<string, unknown>): string { return `{${Object.entries(value).filter(([, item]) => item !== undefined).sort(([left], [right]) => left.localeCompare(right)).map(([key, item]) => `${JSON.stringify(key)}:${JSON.stringify(item)}`).join(',')}}`; }