import { describe, expect, it } from 'vitest';
import { createRequirementsReadyCommands } from '../../src/RequirementsReadyCommands.mjs';

const ref = (logicalId: string, recordId: string) => ({ namespace: 'team', logicalId, recordId, version: 1 });
const identity = (id: string, fill: string) => ({ id, version: '1.0.0', digest: `sha256:${fill.repeat(64)}` });
const input = { product: { ref: ref('feature.portal', 'feature-v1'), current: true, status: 'active' }, requirements: [{ ref: ref('requirement.portal', 'requirement-v1'), current: true, status: 'finalized', criteria: [{ id: 'AC-1-portal-loads', statement: 'The portal loads for a customer.' }] }], planningIssues: [], riskEvaluation: { status: 'evaluated', disposition: 'continue', classification: 'low-risk', policy: identity('phase09-risk-policy', 'a'), dependencyDigest: `sha256:${'b'.repeat(64)}`, authoritative: false, persistent: false }, governingPolicy: identity('phase09-requirements-ready', 'c'), evaluator: identity('sdlc.requirements-ready', 'd') };

describe('P9-22 requirements-ready command', () => {
  it('registers a distinct closed command-file-compatible public surface', () => {
    const [command] = createRequirementsReadyCommands();
    expect(command).toMatchObject({ name: 'sdlc requirements ready', command: 'sdlc requirements ready', supportsCommandFile: true });
    expect(command.inputSchema.additionalProperties).toBe(false);
    expect(command.parse({ input: JSON.stringify(input) })).toMatchObject({ product: { status: 'active' } });
  });
  it('delegates repo-less evaluation without persistence or authority capabilities', async () => {
    const [command] = createRequirementsReadyCommands();
    await expect(command.run(input, { namespace: 'team', records: { create: async () => { throw new Error('must not persist'); } } })).resolves.toMatchObject({ status: 'ready', gate: 'requirements-ready', authoritative: false, persistent: false, repoLess: true, workflowEligible: false });
  });
});