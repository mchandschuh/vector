#!/usr/bin/env node
/** Provider-free P9-54 requirement-author owner. This never contacts a provider. */
import { sdlcAgentToolDefinitions } from '../../modules/sdlc/src/AgentToolDefinitions.mjs';
import { sdlcWorkflowProfileDefinitions } from '../../modules/sdlc/src/WorkflowProfileDefinitions.mjs';

const strict = process.argv.includes('--strict');
const profile = sdlcWorkflowProfileDefinitions.find((entry) => entry.profileId === 'sdlc.requirement-author@1');
const tools = sdlcAgentToolDefinitions.filter((entry) => entry.profileId === 'sdlc.requirement-author@1');
const steps = [];
const expectedTools = ['sdlc.requirement-author.read-bounded-context@1', 'sdlc.requirement-author.propose@1'];

function step(id, title, check) {
  const passed = Boolean(check());
  steps.push({ id, passed });
  console.log(`${passed ? 'PASS' : 'FAIL'} ${id}: ${title}`);
}

console.log(`P9-54 requirement-author mock owner mode=${strict ? 'strict' : 'report'}`);
console.log('Scope: provider-free profile/tool/authority contract only.');
console.log('Non-goals: provider/model invocation, live session evidence, persistence, finalization, human answers, dispatch, and promotion.');
step('H1', 'discover exact requirement-author profile', () => profile?.roleId === 'sdlc.requirement-author' && profile.filesystemPosture === 'none' && profile.networkPosture === 'none');
step('B1', 'retain only bounded read/propose tools', () => JSON.stringify(profile?.allowedToolOperationIds) === JSON.stringify(expectedTools) && tools.length === 2 && tools.every((tool) => tool.deniedAuthority.canApprove === false && tool.deniedAuthority.canAnswerHumanQuestion === false && tool.deniedAuthority.canDispatch === false));
step('N1', 'preserve fail-closed authority and provider-free boundary', () => Object.values(profile?.deniedAuthority ?? {}).every((value) => value === false) && !process.env.P9_REQUIREMENT_AUTHOR_API_KEY);
for (const invariant of [
  ['P9_54_MOCK_REQUIREMENT_AUTHOR', ['H1', 'B1', 'N1']],
  ['P9_54_MOCK_PROVIDER_FREE', ['H1', 'N1']],
]) console.log(`${invariant[1].every((id) => steps.find((stepResult) => stepResult.id === id)?.passed) ? 'PROVEN' : 'NOT PROVEN'} ${invariant[0]} [${invariant[1].join(', ')}]`);
const success = steps.every((entry) => entry.passed);
console.log(`Audit result: ${success ? 'PASS' : 'FAIL'}`);
if (strict && !success) process.exit(1);