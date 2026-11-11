#!/usr/bin/env node
/** B0027 strict provider-free audit for complete selected-facade prompt schemas. */
import { ClineAdapter } from '../../src/runner/ClineAdapter.ts';
import { facadeFailureSchema, facadeHelpRequestSchema, facadeHelpResultSchema } from '../../src/core/agentTools/AgentToolFacade.ts';
import { canonicalFacadePromptJson, renderAgentFacadeSystemPrompt } from '../../src/core/agentTools/AgentFacadePrompt.ts';

const strict = process.argv.includes('--strict');
const digest = `sha256:${'a'.repeat(64)}`;
const capability = { attemptId: 'audit-attempt', leaseId: 'audit-lease', claimToken: 'audit-token', workerInstance: 'audit-worker', expiresAt: new Date(Date.now() + 60_000).toISOString() };
const requestSchema = { $schema: 'https://json-schema.org/draft/2020-12/schema', title: 'Audit request', description: 'Audit request.', type: 'object', additionalProperties: false, required: ['choice'], properties: { choice: { type: 'string', description: 'A bounded choice.', enum: ['one', 'two'] } } };
const resultSchema = { $schema: 'https://json-schema.org/draft/2020-12/schema', title: 'Audit result', description: 'Audit result.', type: 'object', additionalProperties: false, required: ['ok'], properties: { ok: { type: 'boolean', description: 'Whether the host accepted the request.' } } };
const selectedTool = { operationId: 'synthetic.selected@1', moduleId: 'synthetic', moduleVersion: '1', profileId: 'profile', profileDeclarationVersion: 1, requiredCapabilityIds: ['cap.read'], descriptorDigest: digest, description: 'Selected audit operation.', systemPromptFragment: 'Use selected audit operation.', mutability: 'read-only', requestSchemaVersion: '1', resultSchemaVersion: '1', requestSchemaTitle: 'Audit request', resultSchemaTitle: 'Audit result', requestSchema, resultSchema, requestSchemaDigest: digest, resultSchemaDigest: digest, maxInputBytes: 1024, maxOutputBytes: 2048 };
const manifest = { manifestApiVersion: 1, manifestId: 'manifest-audit', manifestDigest: digest, createdAt: new Date().toISOString(), expiresAt: capability.expiresAt, correlationId: 'correlation-audit', sessionRequestId: 'session-request-audit', attemptId: capability.attemptId, lease: { attemptId: capability.attemptId, leaseId: capability.leaseId, workerInstance: capability.workerInstance, expiresAt: capability.expiresAt }, hostCapability: capability, workerInstance: capability.workerInstance, registrationGeneration: 1, registrationDigest: digest, profileId: 'profile', profileDeclarationVersion: 1, grantDigest: digest, target: {}, context: { status: 'compiled', redactions: [], omissions: [] }, tools: [selectedTool] };
const runtime = { profileId: 'profile', declarationVersion: 1, roleId: 'role', agentSettings: { systemPrompt: 'Audit policy.', modelChain: [{ provider: 'provider', model: 'model' }] } };
const steps = new Map();
const invariants = {
  COMPLETE_SELECTED_SCHEMAS: { required: ['B1', 'B2'] },
  SELECTED_ONLY_VISIBILITY: { required: ['B3'] },
  FAIL_CLOSED_PROMPT_BOUND: { required: ['N1'] },
};
const failures = [];
const record = (id, passed) => { steps.set(id, { passed }); };
async function step(id, title, purpose, operation, checks, proves = []) {
  let output; let error; let exit = 0;
  try { output = await operation(); } catch (caught) { exit = 1; error = caught; output = { message: caught instanceof Error ? caught.message : String(caught) }; }
  const assertions = checks.map(([label, check]) => { let passed = false; try { passed = Boolean(check({ output, error, exit })); } catch {} return { label, passed }; });
  const passed = exit === 0 && assertions.every((assertion) => assertion.passed);
  record(id, passed);
  for (const invariant of proves) if (!passed) failures.push(`${id} failed ${invariant}`);
  console.log(`\nSTEP ${id} — ${title}\nPurpose: ${purpose}\nExpected exit: 0; actual exit: ${exit}\nRaw safe result:\n${JSON.stringify(output, null, 2)}`);
  console.log(`ASSERTION ${exit === 0 ? 'PASS' : 'FAIL'} expected exit 0`);
  assertions.forEach((assertion) => console.log(`ASSERTION ${assertion.passed ? 'PASS' : 'FAIL'} ${assertion.label}`));
  return output;
}

console.log(`B0027 selected facade prompt audit mode=${strict ? 'strict' : 'report'}`);
console.log('Scope: provider-free exact schema rendering, selected-only visibility, deterministic startup prompt binding, and fail-closed prompt size.');
console.log('Non-goals: live providers, persistence, database fixtures, module loading, tool side effects, and generalized API discovery.');

const prompt = await step('B1', 'Render the selected facade schemas', 'The renderer includes exact selected request/result and generic facade schemas.', async () => renderAgentFacadeSystemPrompt({ manifest, baseSystemPrompt: 'Audit policy.', transientPrompt: 'Task.' }), [
  ['selected request schema is present', ({ output }) => output.includes(canonicalFacadePromptJson(requestSchema))],
  ['selected result schema is present', ({ output }) => output.includes(canonicalFacadePromptJson(resultSchema))],
  ['help request schema is present', ({ output }) => output.includes(canonicalFacadePromptJson(facadeHelpRequestSchema))],
  ['help result schema is present', ({ output }) => output.includes(canonicalFacadePromptJson(facadeHelpResultSchema))],
  ['failure schema is present', ({ output }) => output.includes(canonicalFacadePromptJson(facadeFailureSchema))],
], ['COMPLETE_SELECTED_SCHEMAS']);

await step('B2', 'Bind the complete contract to Cline startup', 'The adapter passes one identical schema-bearing prompt to the SDK prompt and systemPrompt config.', async () => {
  let startup;
  const session = { sessionId: 'audit-session', start: async (input) => { startup = input; return { finishReason: 'completed' }; }, abort: async () => undefined, stop: async () => undefined, dispose: async () => undefined };
  const sdk = { create: async () => session };
  const adapter = new ClineAdapter({ heartbeat: async () => manifest.lease }, sdk);
  const result = await adapter.run(manifest, runtime, 'Task.', { listTools: () => [selectedTool.operationId], callTool: async () => ({ ok: true }) }, 1000);
  return { result, prompt: startup?.prompt, configPrompt: startup?.config?.systemPrompt };
}, [
  ['session completed', ({ output }) => output.result.finishReason === 'completed'],
  ['request schema reached SDK prompt', ({ output }) => output.prompt?.includes(canonicalFacadePromptJson(requestSchema))],
  ['result schema reached SDK prompt', ({ output }) => output.prompt?.includes(canonicalFacadePromptJson(resultSchema))],
  ['prompt/config prompt are identical', ({ output }) => output.prompt === output.configPrompt],
], ['COMPLETE_SELECTED_SCHEMAS']);

await step('B3', 'Exclude unselected operation material', 'The selected manifest renderer has no path to a generalized catalog.', async () => prompt, [
  ['selected operation is present', ({ output }) => output.includes(selectedTool.operationId)],
  ['unselected operation is absent', ({ output }) => !output.includes('synthetic.unselected@1')],
  ['unselected schema marker is absent', ({ output }) => !output.includes('unselected-schema-marker')],
], ['SELECTED_ONLY_VISIBILITY']);

await step('N1', 'Reject an oversized complete prompt', 'The adapter rejects before provider session creation rather than truncating schema content.', async () => {
  let created = false;
  const adapter = new ClineAdapter({ heartbeat: async () => manifest.lease }, { create: async () => { created = true; throw new Error('must not create'); } });
  try { await adapter.run(manifest, { ...runtime, agentSettings: { ...runtime.agentSettings, systemPrompt: 'x'.repeat(40_000) } }, 'Task.', { listTools: () => [], callTool: async () => undefined }, 1000); } catch (error) { return { created, message: error instanceof Error ? error.message : String(error) }; }
  return { created, unexpectedSuccess: true };
}, [
  ['stable size error', ({ output }) => output.message?.includes('AGENT_FACADE_PROMPT_TOO_LARGE')],
  ['provider session was not created', ({ output }) => output.created === false],
], ['FAIL_CLOSED_PROMPT_BOUND']);

let success = true;
for (const [id, invariant] of Object.entries(invariants)) { const proven = invariant.required.every((stepId) => steps.get(stepId)?.passed); console.log(`${proven ? 'PROVEN' : 'NOT PROVEN'} ${id} [${invariant.required.join(', ')}]`); success &&= proven; }
console.log(`Audit result: ${success ? 'PASS' : 'FAIL'}`);
if (strict && !success) process.exit(1);