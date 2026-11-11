#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { sdlcAgentToolDefinitions } from '../../modules/sdlc/src/AgentToolDefinitions.mjs';
import { validateAgentToolDefinitions } from '../../src/core/modules/agentToolDefinitions.ts';
import { projectSelectedWorkflowToolManifestEntries } from '../../src/core/workflow/WorkflowAttemptManifestService.ts';

const strict = process.argv.includes('--strict');
const digest = `sha256:${'b'.repeat(64)}`;
const source = { moduleId: 'sdlc', moduleVersion: '1.0.0', sourceKind: 'local-path', canonicalSourceLocation: '/trusted/sdlc', entrypoint: 'index.mjs', sourceIntegrity: digest, apiVersion: 1 };
const failures = [];
const check = (name, fn) => { try { fn(); console.log(`PASS ${name}`); } catch (error) { failures.push(`${name}: ${error instanceof Error ? error.message : String(error)}`); console.log(`FAIL ${name}`); } };
const canonical = (value) => value === null || ['string', 'number', 'boolean'].includes(typeof value) ? JSON.stringify(value) : Array.isArray(value) ? `[${value.map(canonical).join(',')}]` : `{${Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => `${JSON.stringify(key)}:${canonical(child)}`).join(',')}}`;
const descriptorDigest = (tool) => { const { descriptorDigest: _digest, ...value } = tool; return `sha256:${createHash('sha256').update(canonical(value)).digest('hex')}`; };

console.log('P9-46 Tool Descriptor Prompt-Fragment and Manifest Compatibility Audit');
console.log('Scope: static bounded fragments, descriptor/manifest digest coverage, and selected-only model-facing tool visibility.');
console.log('Non-goals: prompt planning, model invocation, journal/cursor, queue/readiness, session execution, materialization, live providers, and DDL.');

check('P9_46_I1 checked-in descriptors carry valid static fragments', () => {
  if (sdlcAgentToolDefinitions.length !== 10 || sdlcAgentToolDefinitions.some((tool) => !tool.systemPromptFragment || descriptorDigest(tool) !== tool.descriptorDigest)) throw new Error('fragment or descriptor digest missing');
  validateAgentToolDefinitions(sdlcAgentToolDefinitions, source, new Set(['sdlc.clarification-author@1:1', 'sdlc.requirement-author@1:1', 'sdlc.test-planner@1:1', 'sdlc.hello-world-implementor@1:1', 'sdlc.hello-world-python-implementor@1:1', 'sdlc.architecture-proposer@1:1']));
});

check('P9_46_I2 changed fragments and unsafe fragments fail closed', () => {
  for (const fragment of ['Use ${context}.', 'Use the database directly.', 'Read the token from storage.']) {
    const changed = [{ ...sdlcAgentToolDefinitions[0], systemPromptFragment: fragment }];
    try { validateAgentToolDefinitions(changed, source); throw new Error(`unsafe fragment accepted: ${fragment}`); } catch (error) { if (!(error instanceof Error) || !error.message.includes('AGENT_TOOL_DESCRIPTOR_CONTRACT_INVALID') && !error.message.includes('AGENT_TOOL_DESCRIPTOR_DIGEST_INVALID')) throw error; }
  }
});

check('P9_46_I3 selected projection retains exact static fields and hides unselected tools', () => {
  const selected = new Set([sdlcAgentToolDefinitions[0].operationId, sdlcAgentToolDefinitions[2].operationId]);
  const entries = projectSelectedWorkflowToolManifestEntries(sdlcAgentToolDefinitions, selected);
  if (entries.length !== 2 || entries.some((entry) => !selected.has(entry.operationId) || !entry.description || !entry.systemPromptFragment || !/^sha256:[0-9a-f]{64}$/.test(entry.requestSchemaDigest ?? '') || !/^sha256:[0-9a-f]{64}$/.test(entry.resultSchemaDigest ?? ''))) throw new Error('selected projection is incomplete or leaked an unselected tool');
});

check('P9_46_I4 generic scope remains static and authority-free', () => {
  const sourceText = readFileSync(new URL('../../src/core/workflow/WorkflowAttemptManifestService.ts', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  if (/CREATE\s+TABLE|workflow_queue|\bjournal\b|materializ/i.test(sourceText)) throw new Error('manifest seam includes deferred runtime authority');
});

console.log(failures.length ? `NOT PROVEN P9-46: ${failures.join('; ')}` : 'PROVEN P9_46_I1 P9_46_I2 P9_46_I3 P9_46_I4');
if (strict && failures.length) process.exit(1);