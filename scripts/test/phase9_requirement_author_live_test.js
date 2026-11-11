#!/usr/bin/env node
import { auditDatabaseFromArgv } from '../auditConfiguration.js';
const auditDatabase = auditDatabaseFromArgv(process.argv);
/** P9-54 live owner for the B0016 bounded requirement-author session. */
import { createClineClient } from '../../automation/lib/cline_sdk_client.js';
import { readExplicitLiveProviderSettings } from '../../automation/lib/sdk_loader.js';
import { appendLiveAuditReceipt } from '../live_audit_evidence.js';
import { createLiveAuditEventLog } from '../live_audit_event_log.js';
import { requirementAuthorCompatibility } from '../../modules/sdlc/src/agent-work/requirementAuthor.agentWork.mjs';
import { sdlcAgentToolDefinitions } from '../../modules/sdlc/src/AgentToolDefinitions.mjs';
import { sdlcWorkflowProfileDefinitions } from '../../modules/sdlc/src/WorkflowProfileDefinitions.mjs';
import { createRequirementAuthorRuntime } from './requirement_author_live_runtime.mjs';
import { ClineConversationLogger } from '../../src/runner/ClineConversationLogger.mjs';

const strict = process.argv.includes('--strict');
const allowLive = process.argv.includes('--allow-live-agents');
const LIVE_MODEL_ID = 'openai/gpt-5.6-luna';
const liveSettings = tryReadExplicitLiveProviderSettings();
const settings = { ...liveSettings, modelId: LIVE_MODEL_ID };
const configured = Boolean(liveSettings);
const liveContext = Boolean(process.env.LIVE_AUDIT_RUN_ID && process.env.LIVE_AUDIT_EVIDENCE_FILE);
const profile = sdlcWorkflowProfileDefinitions.find((entry) => entry.profileId === requirementAuthorCompatibility.profileId);
const tools = sdlcAgentToolDefinitions.filter((entry) => requirementAuthorCompatibility.toolOperationIds.includes(entry.operationId));
const steps = [];
let activeEventLog;
function step(id, title, passed, blocked = false) { steps.push({ id, passed }); console.log(`${passed ? 'PASS' : blocked ? 'BLOCKED' : 'FAIL'} ${id}: ${title}`); }

console.log(`P9-54 requirement-author live owner mode=${allowLive ? 'live-opt-in' : strict ? 'strict' : 'report'}`);
console.log('Scope: bounded requirement-author target/manifest/tool/session/proposal proof with deterministic host authority.');
console.log('Non-goals: provider-free substitution, fabricated session evidence, secret output, finalization, human answers, dispatch, and promotion.');
step('H1', 'live owner is explicitly selected', allowLive);
step('H2', 'explicit shared provider/API configuration and owner model are present without logging values', configured && settings.modelId === LIVE_MODEL_ID, !configured);
step('H3', 'current aggregate evidence context is present', !allowLive || liveContext, !liveContext);
step('B1', 'exact requirement-author profile and two bounded tools are admitted', profile?.roleId === 'sdlc.requirement-author' && tools.length === 2 && tools.every((tool) => tool.profileId === profile.profileId && Object.values(tool.deniedAuthority).every((value) => value === false)));

if (!allowLive || !configured || !liveContext) {
  console.log('BLOCKED P9_REQUIREMENT_AUTHOR_LIVE_CONFIGURATION: explicit live session evidence is unavailable; no provider was contacted.');
} else {
  let runtime;
  const conversationLogPath = process.env.LIVE_AUDIT_CONVERSATION_LOG_FILE ?? `/tmp/${process.env.LIVE_AUDIT_RUN_ID}-requirement-author-conversation.jsonl`;
  const conversationLogger = new ClineConversationLogger({ runId: process.env.LIVE_AUDIT_RUN_ID, ownerId: 'audit.phase9.requirement-author-live', path: conversationLogPath });
  const eventLog = createLiveAuditEventLog({ runId: process.env.LIVE_AUDIT_RUN_ID, ownerId: 'audit.phase9.requirement-author-live', eventPath: process.env.LIVE_AUDIT_EVENT_LOG_FILE, metadataPath: process.env.LIVE_AUDIT_EVENT_LOG_METADATA_FILE });
  activeEventLog = eventLog;
  try {
    const config = runtimeConfig();
    const sdkFactory = await createLiveSdkFactory(conversationLogger);
    runtime = await createRequirementAuthorRuntime({ config, sdkFactory, apiKey: settings.apiKey, providerId: settings.providerId, modelId: LIVE_MODEL_ID, trace: safeTrace, conversationLogger });
    const liveTask = `Call sdlc.requirement-author.read-bounded-context@1 first with productRef=${JSON.stringify(runtime.refs.product)}, requirementRefs=${JSON.stringify([runtime.refs.requirement])}, and issueRefs=[]. Then submit exactly one bounded proposal through sdlc.requirement-author.propose@1 using complete affectedRefs copied from allowedAffectedRefs. Do not invent references or claim finalization, approval, evidence, dispatch, execution, or persistence authority.`;
    const session = await runtime.run(liveTask);
    step('B2', 'compose one target-bound live read/propose session through Workflow and ClineAdapter', session.cleanedUp && session.finishReason === 'completed' && runtime.hostCalls.includes('sdlc.requirement-author.read-bounded-context@1') && runtime.hostCalls.includes('sdlc.requirement-author.propose@1'));
    step('B3', 'retain exact manifest/profile/tool/session provenance without raw lease or credential fields', manifestSafe(runtime.manifest) && runtime.context.status === 'compiled' && runtime.manifest.tools.length === 2);
    step('B4', 'require host-validated bounded proposal output before live receipt', runtime.proposalReceipt?.status === 'accepted' && runtime.proposalReceipt.authority === 'deterministic-validation-required');
    const negatives = await runtime.authorityNegatives();
    step('N1', 'prove profile/tool authority matrix is deny-by-default', negatives.authorityMatrix && negatives.proposalAuthority === 'deterministic-validation-required');
    step('N2', 'reject stale lease and foreign session authority without provider contact', negatives.staleLease.reasonCode === 'WORKFLOW_LEASE_TOKEN_STALE' && negatives.foreignSession.message.includes('WORKFLOW_CLINE_TOOL_NOT_ALLOWED'));
    step('N3', 'reject expired manifest before session creation', negatives.expiredSession.message.includes('WORKFLOW_CLINE_MANIFEST_EXPIRED'));
    step('N4', 'prove protected state remains absent after model assertions', negatives.protectedRows.length === 0);
    if (!session.cleanedUp || session.finishReason !== 'completed' || !manifestSafe(runtime.manifest) || !runtime.proposalReceipt || !negatives.authorityMatrix) throw new Error('P9_REQUIREMENT_AUTHOR_LIVE_SESSION_NOT_PROVEN');
    const teardown = await runtime.teardown();
    runtime = undefined;
    step('T1', 'verify owner teardown and complete PostgreSQL fixture absence before evidence handoff', teardown?.absent === true);
    if (!teardown?.absent) throw new Error('P9_REQUIREMENT_AUTHOR_LIVE_TEARDOWN_NOT_PROVEN');
    console.log(JSON.stringify({ event: 'cline_conversation_log_closed', descriptor: conversationLogger.close('complete') }));
    const eventLogDescriptor = eventLog.close();
    appendLiveAuditReceipt(process.env.LIVE_AUDIT_EVIDENCE_FILE, {
      schemaVersion: 1,
      runId: process.env.LIVE_AUDIT_RUN_ID,
      ownerId: 'audit.phase9.requirement-author-live',
      evidenceKind: 'p9-requirement-author-live',
      status: 'passed',
      providerBacked: true,
      providerId: settings.providerId,
      modelId: settings.modelId,
      sessionId: session.sessionId,
      fixtureNamespace: 'p954-live',
      teardown: { status: 'verified', repositoryAbsent: true, telemetryAbsent: true, aggregateFixtureManagedByRunner: true },
      generatedAt: new Date().toISOString(),
      eventLog: eventLogDescriptor,
    });
  } catch (error) {
    console.log(JSON.stringify({ event: 'cline_conversation_log_closed', descriptor: conversationLogger.close('failed') }));
    eventLog.close();
    console.log(`BLOCKED P9_REQUIREMENT_AUTHOR_LIVE_SESSION: ${safeError(error)}`);
  } finally {
    await runtime?.teardown?.().catch(() => undefined);
    conversationLogger.close('aborted');
    eventLog.close();
    activeEventLog = undefined;
  }
}
const success = steps.every((entry) => entry.passed) && steps.some((entry) => entry.id === 'T1' && entry.passed);
console.log(`${success ? 'PROVEN' : 'NOT PROVEN'} P9_54_LIVE_REQUIREMENT_AUTHOR [H1, H2, H3, B1, B2, B3, B4, N1, N2, N3, N4, T1]`);
console.log(`Audit result: ${success ? 'PASS' : 'BLOCKED'}`);
if (strict && !success) process.exit(1);

function tryReadExplicitLiveProviderSettings(env = process.env) { try { return readExplicitLiveProviderSettings(env); } catch { return undefined; } }
function runtimeConfig() { return { provider: 'postgresql', database: { host: auditDatabase.host, port: Number(auditDatabase.port), database: auditDatabase.database, user: auditDatabase.user, password: auditDatabase.password, ssl: auditDatabase.ssl }, embedding: { provider: 'openrouter', model: 'test', apiKey: 'test', dimensions: 1536 }, logging: { level: 'error', format: 'text' }, modules: { trustedLocalRoots: [], allowPackageResolution: false, requiredIntegrity: true, installCandidates: [] }, resolvedAt: new Date(), cwd: process.cwd() }; }
async function createLiveSdkFactory(conversationLogger) { const { loadSdk } = await import('../../automation/lib/sdk_loader.js'); const sdk = await loadSdk((message) => { throw new Error(message); }); return { create: async (options) => { const core = await createClineClient(sdk, { ...options, conversationLogger, diagnosticTransport: { maxErrorBodyBytes: 8192 } }, safeTrace); const session = { sessionId: '', start: async ({ prompt, config, interactive }) => { session.sessionId = config.sessionId; const started = await core.start({ prompt, config, interactive }); session.sessionId = started.sessionId ?? session.sessionId; return { finishReason: started.result?.finishReason ?? 'unknown', error: started.result?.error, errorClass: started.result?.errorClass, errorReported: started.result?.errorReported }; }, abort: async () => { if (session.sessionId) await core.abort?.(session.sessionId); }, stop: async () => { if (session.sessionId) await core.stop?.(session.sessionId); }, dispose: async () => { await core.dispose?.(); }, getLastDiagnostic: () => core.getLastDiagnostic?.() ?? null }; return session; } }; }
function manifestSafe(manifest) { const serialized = JSON.stringify(manifest); return !serialized.includes('claimToken') && !serialized.includes('password') && !serialized.includes('apiKey') && manifest.context.status === 'compiled'; }
function safeTrace(event) { const safe = { event: event?.event, phase: event?.phase, operationId: event?.operationId, toolCalls: event?.toolCalls, finishReason: event?.finishReason, errorClass: event?.errorClass }; activeEventLog?.record(safe); console.log(JSON.stringify(safe)); }
function safeError(error) { return String(error?.message ?? error).replace(/(?:password|secret|token|api[_-]?key|credential|authorization)\s*[=:]\s*\S+/gi, '[REDACTED]').slice(0, 240); }