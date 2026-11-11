import { describe, expect, it } from 'vitest';
import { createRiskPolicyEvaluationCommands } from '../../src/RiskPolicyEvaluationCommands.mjs';
import { createRiskClassificationCommands } from '../../src/RiskClassificationCommands.mjs';

const ref = (logicalId: string, recordId: string) => ({ namespace: 'team', logicalId, recordId, version: 1 });
const input = { classification: { status: 'classified', classification: 'privacy-sensitive', productRef: ref('feature.portal', 'feature-v1'), inputRefs: [ref('intention.portal', 'intention-v1')], policy: { id: 'phase09-risk-classification', version: '1.0.0', digest: `sha256:${'a'.repeat(64)}` }, provenance: { producer: 'sdlc.risk-classifier', policyVersion: '1.0.0', contextDigest: `sha256:${'b'.repeat(64)}` }, inputDigest: `sha256:${'c'.repeat(64)}`, requiresHumanOrPolicyGate: true, authoritative: false, persistent: false }, policy: { id: 'phase09-risk-policy', version: '1.0.0', digest: `sha256:${'d'.repeat(64)}`, dispositions: { lowRisk: 'continue', unclassified: 'remain-unclassified', policySensitive: 'require-human-review', highImpact: 'require-human-review' }, humanAuthority: { kind: 'human', id: 'risk-owner' } } };

describe('P9-21 risk evaluation command', () => {
  it('registers as a distinct closed command-file-compatible sibling', () => {
    const classification = createRiskClassificationCommands()[0];
    const evaluation = createRiskPolicyEvaluationCommands()[0];
    expect(evaluation).toMatchObject({ name: 'sdlc risk evaluate', command: 'sdlc risk evaluate', supportsCommandFile: true });
    expect(evaluation.name).not.toBe(classification.name);
    expect(evaluation.inputSchema.additionalProperties).toBe(false);
    expect(evaluation.parse({ input: JSON.stringify(input) })).toMatchObject({ policy: { id: 'phase09-risk-policy' } });
  });

  it('delegates evaluation without persistence or approval capabilities', async () => {
    const [command] = createRiskPolicyEvaluationCommands();
    await expect(command.run(input, { namespace: 'team', records: { create: async () => { throw new Error('must not persist'); } } })).resolves.toMatchObject({ disposition: 'require-human-review', authoritative: false, persistent: false, providerFree: true, liveProviderEvidence: false });
  });
});