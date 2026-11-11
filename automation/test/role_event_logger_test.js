#!/usr/bin/env node
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

import { RoleEventLogger, roleEventLogPaths } from '../lib/orchestrator/role_event_logger.js';
import { describeTextArtifact, validatePlannerMemoryDumpManifest } from '../lib/orchestrator/handoff_artifacts.js';

const root = mkdtempSync(join(tmpdir(), 'role-event-logger-'));

function event(type, payload = {}) {
  return { type, payload };
}

function agentEvent(inner, sessionId = 'session-1') {
  return event('agent_event', { sessionId, event: inner });
}

function run() {
  let rejectsOutsideRoot = false;
  try {
    new RoleEventLogger({ root, path: join(tmpdir(), 'outside-role-events.jsonl'), metadataPath: join(tmpdir(), 'outside-role-events.meta.json'), runId: 'test-run', role: 'implementor' });
  } catch {
    rejectsOutsideRoot = true;
  }
  const roleDir = join(root, 'pipeline', 'implementor', 'X-01', 'X-01-01');
  const paths = roleEventLogPaths(roleDir);
  const logger = new RoleEventLogger({ root, ...paths, runId: 'test-run', role: 'implementor', stepId: 'X-01', packageId: 'X-01-01' });
  let unsubscribed = false;
  logger.attach({ subscribe(callback) {
    callback(event('chunk', { secret: 'sk-or-fixture-secret-value' }));
    callback(agentEvent({ type: 'content_start', contentType: 'text', text: 'token delta' }));
    callback(agentEvent({ type: 'content_end', contentType: 'text', text: 'complete response' }));
    callback(agentEvent({ type: 'usage', inputTokens: 10, outputTokens: 3, cacheReadTokens: 2, cacheWriteTokens: 1, cost: 0.25 }));
    callback(event('hook', { sessionId: 'session-1', hookEventName: 'tool_result', toolName: 'run_commands', output: { exitCode: 1, value: 'password=fixture-secret-value' } }));
    return () => { unsubscribed = true; };
  } });
  const descriptor = logger.close('complete');
  const lines = readFileSync(paths.path, 'utf8').trim().split('\n').map((line) => JSON.parse(line));
  const metadata = JSON.parse(readFileSync(paths.metadataPath, 'utf8'));
  const filteredTypes = lines.map((line) => line.event.type);
  const safeJson = JSON.stringify({ lines, metadata });
  const checks = [
    rejectsOutsideRoot,
    existsSync(paths.path) && existsSync(paths.metadataPath),
    filteredTypes.includes('agent_event') && filteredTypes.includes('hook'),
    lines.length === 3,
    !safeJson.includes('fixture-secret-value') && !safeJson.includes('sk-or-fixture-secret-value'),
    metadata.runId === 'test-run' && metadata.role === 'implementor' && metadata.status === 'complete',
    metadata.eventCount === 5 && metadata.filteredEventCount === 3,
    metadata.sessionIds.includes('session-1') && metadata.usage.input === 10 && metadata.usage.output === 3 && metadata.usage.costUsd === 0.25,
    descriptor.metadata?.sha256 && unsubscribed,
  ];

  const bypassDir = join(root, 'pipeline', 'problem-decomposer');
  const bypassPaths = roleEventLogPaths(bypassDir);
  const bypassLogger = new RoleEventLogger({ root, ...bypassPaths, runId: 'bypass-run', role: 'problem_decomposer', stepId: 'X-01' });
  bypassLogger.markDeterministicBypass();
  const bypass = bypassLogger.close();
  const bypassMetadata = JSON.parse(readFileSync(bypassPaths.metadataPath, 'utf8'));
  checks.push(bypass.status === 'deterministic-bypass' && bypassMetadata.status === 'deterministic-bypass' && bypassMetadata.eventCount === 0);

  const manifestRoot = join(root, 'manifest');
  mkdirSync(manifestRoot, { recursive: true });
  const stepPath = join(manifestRoot, 'X-01.md');
  const ledgerPath = join(manifestRoot, 'todo.md');
  const planPath = join(manifestRoot, 'plan.txt');
  const dumpPath = join(manifestRoot, 'dump.md');
  writeFileSync(stepPath, '# X-01\n', 'utf8');
  writeFileSync(ledgerPath, '- [ ] **X-01** fixture\n', 'utf8');
  writeFileSync(planPath, 'plan\n', 'utf8');
  writeFileSync(dumpPath, 'dump\n', 'utf8');
  const plannerEventPaths = roleEventLogPaths(join(manifestRoot, 'planner'));
  const plannerEventLogger = new RoleEventLogger({ root, ...plannerEventPaths, runId: 'manifest-run', role: 'planner', stepId: 'X-01' });
  const plannerEventLog = plannerEventLogger.close('complete');
  const manifest = {
    artifactVersion: 1,
    kind: 'planner-memory-dump',
    generatingRole: 'planner',
    status: 'completed',
    runId: 'manifest-run',
    step: { id: 'X-01', path: stepPath, ledgerPath },
    plan: describeTextArtifact(root, planPath),
    memoryDump: describeTextArtifact(root, dumpPath),
    eventLog: plannerEventLog,
  };
  checks.push(validatePlannerMemoryDumpManifest(root, manifest).eventLog?.metadata?.sha256 === plannerEventLog.metadata.sha256);
  return checks.every(Boolean);
}

try {
  const passed = run();
  console.log(`${passed ? 'PASS' : 'FAIL'} role event logger filtering, redaction, metadata, bypass, and manifest validation`);
  if (!passed) process.exitCode = 1;
} finally {
  rmSync(root, { recursive: true, force: true });
}