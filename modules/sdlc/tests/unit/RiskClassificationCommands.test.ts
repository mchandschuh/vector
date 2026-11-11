import { describe, expect, it } from 'vitest';
import { createRiskClassificationCommands } from '../../src/RiskClassificationCommands.mjs';

const ref = (logicalId: string, recordId: string) => ({ namespace: 'team', logicalId, recordId, version: 1 });
const input = { productRef: ref('feature.portal', 'feature-v1'), inputRefs: [ref('intention.portal', 'intention-v1')], policy: { id: 'phase09-risk-classification', version: '1.0.0', digest: `sha256:${'a'.repeat(64)}` }, provenance: { producer: 'sdlc.risk-classifier', policyVersion: '1.0.0', contextDigest: `sha256:${'b'.repeat(64)}` }, signals: ['customer-financial-data'] };

describe('P9-20 risk classification command', () => {
  it('registers a closed command-file-compatible public surface', () => {
    const [command] = createRiskClassificationCommands();
    expect(command).toMatchObject({ name: 'sdlc risk classify', command: 'sdlc risk classify', supportsCommandFile: true });
    expect(command.inputSchema.additionalProperties).toBe(false);
    expect(command.parse({ input: JSON.stringify(input) })).toMatchObject({ signals: ['customer-financial-data'] });
  });

  it('delegates repo-less classification without records or persistence capabilities', async () => {
    const [command] = createRiskClassificationCommands();
    await expect(command.run(input, { namespace: 'team', records: { create: async () => { throw new Error('must not persist'); } } })).resolves.toMatchObject({ classification: 'privacy-sensitive', persistent: false, authoritative: false });
  });
});