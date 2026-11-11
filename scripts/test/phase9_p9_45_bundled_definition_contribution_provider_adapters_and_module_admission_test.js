#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { AgentWorkDefinitionAdmission, admissionModuleFromLoadedModule } from '../../src/core/agentWork/index.ts';
import { contribution, vdbDomainModule } from '../../tests/fixtures/modules/agent-work-portability/index.mjs';

const strict = process.argv.includes('--strict');
const failures = [];
const source = { moduleId: 'synthetic-agent-work', moduleVersion: '1.0.0', sourceIntegrity: `sha256:${'a'.repeat(64)}`, sourceKind: 'local-path', canonicalSourceLocation: '/trusted/synthetic-agent-work', entrypoint: 'index.mjs', apiVersion: 1 };
const loaded = { module: vdbDomainModule, source };
const check = (name, fn) => { try { fn(); console.log(`PASS ${name}`); } catch (error) { failures.push(`${name}: ${error instanceof Error ? error.message : String(error)}`); console.log(`FAIL ${name}`); } };

console.log('P9-45 Bundled AgentWorkDefinition Admission Audit');
console.log('Scope: trusted bundled contribution normalization, exact provider binding, atomic publication, component ownership, and synthetic non-SDLC portability.');
console.log('Non-goals: journal/cursor, queue/readiness runtime, context/session execution, materialization, live providers, PostgreSQL, and module-private DDL.');

check('P9_45_I1 data-only descriptor and local adapters', () => {
  const registry = new AgentWorkDefinitionAdmission();
  const generation = registry.admit(admissionModuleFromLoadedModule(loaded));
  const definition = registry.resolve('synthetic.agent-work-definition', '1.0.0');
  if (generation.generation !== 1 || generation.targetProviders.length !== 1 || generation.readinessProviders.length !== 1) throw new Error('admission generation did not publish exact local adapters');
  if (JSON.stringify(definition.descriptor).includes('resolveTarget') || !/^sha256:[0-9a-f]{64}$/.test(definition.descriptor.descriptorDigest)) throw new Error('descriptor contains executable data or invalid digest');
  if (!definition.descriptor.context.componentId.startsWith('synthetic-agent-work.') || !definition.descriptor.prompts.systemPromptComponentId.startsWith('synthetic-agent-work.') || !definition.descriptor.prompts.promptComponentId.startsWith('synthetic-agent-work.')) throw new Error('component ownership is not module-qualified');
});

check('P9_45_I2 exact provider ID/version binding', () => {
  const provider = { ...generationProvider(), version: '2.0.0' };
  const module = admissionModuleFromLoadedModule(loaded);
  const registry = new AgentWorkDefinitionAdmission();
  try {
    registry.admit({ ...module, directTargetProviders: [provider], definitions: [{ ...contribution, workflow: { ...contribution.workflow, targetProvider: { kind: 'existing-provider' } } }] });
    throw new Error('provider version mismatch was accepted');
  } catch (error) {
    if (!(error instanceof Error) || !error.message.includes('AGENT_WORK_TARGET_PROVIDER_UNAVAILABLE')) throw error;
  }
});

check('P9_45_I3 atomic rejection leaves generation unchanged', () => {
  const registry = new AgentWorkDefinitionAdmission();
  const invalid = { ...contribution, definition: { ...contribution.definition, modelSelection: { mode: 'profile-primary', modelIndex: 1 } } };
  try { registry.admit({ ...admissionModuleFromLoadedModule(loaded), definitions: [contribution, invalid] }); } catch {}
  if (registry.generation.generation !== 0 || registry.generation.definitions.length !== 0 || registry.generation.targetProviders.length !== 0) throw new Error('invalid batch partially published');
});

check('P9_45_I3b published provider generation is retained and identity reuse is rejected', () => {
  const registry = new AgentWorkDefinitionAdmission();
  registry.admit(admissionModuleFromLoadedModule(loaded));
  const second = { ...contribution, definition: { ...contribution.definition, definitionId: 'synthetic.agent-work-definition-two' } };
  try { registry.admit({ ...admissionModuleFromLoadedModule(loaded), definitions: [second] }); throw new Error('provider identity reuse was accepted'); } catch (error) {
    if (!(error instanceof Error) || !error.message.includes('AGENT_WORK_PROVIDER_IDENTITY_COLLISION')) throw error;
  }
  if (registry.generation.generation !== 1 || registry.generation.targetProviders.length !== 1) throw new Error('published generation was not retained');
});

check('P9_45_I4 synthetic fixture is not SDLC-specific', () => {
  const sourceText = readFileSync(new URL('../../src/core/agentWork/AgentWorkDefinitionAdmission.ts', import.meta.url), 'utf8');
  if (sourceText.includes("moduleId === 'sdlc'") || sourceText.includes('module.id === \'sdlc\'')) throw new Error('core contains an SDLC module branch');
  if (vdbDomainModule.id === 'sdlc' || !Array.isArray(vdbDomainModule.agentWorkDefinitions) || vdbDomainModule.agentWorkDefinitions.length !== 1) throw new Error('fixture is not a generic one-file contribution');
});

check('P9_45_I5 verified loader path invokes admission', () => {
  const loaderSource = readFileSync(new URL('../../src/core/modules/NodeModuleLoader.ts', import.meta.url), 'utf8');
  if (!loaderSource.includes('admissionModuleFromLoadedModule') || !loaderSource.includes('new AgentWorkDefinitionAdmission().admit')) throw new Error('verified module loader does not invoke AgentWork admission');
});

check('P9_45_SCOPE no later runtime authority', () => {
  const sourceText = readFileSync(new URL('../../src/core/agentWork/AgentWorkDefinitionAdmission.ts', import.meta.url), 'utf8');
  if (/CREATE\s+TABLE|workflow_queue|\bjournal\b|\blease\b|\bsession\b/i.test(sourceText)) throw new Error('P9-45 admission contains deferred runtime authority');
});

console.log(failures.length ? `NOT PROVEN P9-45: ${failures.join('; ')}` : 'PROVEN P9_45_I1 P9_45_I2 P9_45_I3 P9_45_I3b P9_45_I4 P9_45_I5 P9_45_SCOPE');
if (strict && failures.length) process.exit(1);

function generationProvider() { return { providerId: 'synthetic.agent-work', version: '1.0.0', resolveTarget: async () => null }; }