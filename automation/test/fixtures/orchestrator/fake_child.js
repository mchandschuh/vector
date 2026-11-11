#!/usr/bin/env node
/**
 * Deterministic, env-var-paced fake child process used by
 * `automation/test/orchestrator_test.js` to exercise `Monitor`'s
 * spawn/poll/exit-detection loop WITHOUT calling the real
 * `automation/step_iterator.js` (which requires a live @cline/sdk session
 * and real money). Writes status.json/run.log/summary.json in the exact
 * same shape `automation/step_iterator.js` writes, so `Monitor`'s
 * VerdictEvaluator deterministic checks can be proven against it.
 *
 * Controlled via environment variables (all optional):
 *   FAKE_CHILD_LOG_DIR        (required) absolute directory to write into
 *   FAKE_CHILD_SCENARIO       'complete' (default) | 'crash' | 'budget-exhausted' | 'step-failed' | 'slow'
 *   FAKE_CHILD_TICKS          number of run.log lines to write before finishing (default: 3)
 *   FAKE_CHILD_TICK_MS        delay between ticks in ms (default: 50)
 */
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const logDir = process.env.FAKE_CHILD_LOG_DIR;
if (!logDir) {
  console.error('FAKE_CHILD_LOG_DIR is required');
  process.exit(3);
}
const scenario = process.env.FAKE_CHILD_SCENARIO ?? 'complete';
const ticks = Number.parseInt(process.env.FAKE_CHILD_TICKS ?? '3', 10);
const tickMs = Number.parseInt(process.env.FAKE_CHILD_TICK_MS ?? '50', 10);

mkdirSync(logDir, { recursive: true });
const runLogPath = join(logDir, 'run.log');
const statusPath = join(logDir, 'status.json');
writeFileSync(runLogPath, '', 'utf8');

function appendRunLog(line, n) {
  appendFileSync(runLogPath, `${n}\t${line}\n`, 'utf8');
}
function writeStatus(status) {
  writeFileSync(statusPath, JSON.stringify({ ...status, updatedAt: new Date().toISOString() }, null, 2), 'utf8');
}
function writeSummary(summary) {
  writeFileSync(join(logDir, 'summary.json'), JSON.stringify({ ...summary, generatedAt: new Date().toISOString() }, null, 2), 'utf8');
}

async function main() {
  let n = 0;
  const runTotals = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, costUsd: 0, sessionsCompleted: 0 };
  for (let i = 1; i <= ticks; i++) {
    n += 1;
    appendRunLog(`fake child tick ${i}/${ticks}`, n);
    runTotals.input += 100;
    runTotals.output += 20;
    runTotals.costUsd += 0.001;
    writeStatus({ phase: 'tick', tick: i, totalSessions: i, maxIterations: ticks, runTotals, runLogLine: n });
    if (scenario === 'slow') {
      await new Promise((r) => setTimeout(r, tickMs * 10));
    } else {
      await new Promise((r) => setTimeout(r, tickMs));
    }
  }

  if (scenario === 'crash') {
    // Exit without ever writing summary.json -- simulates a hard fault.
    process.exit(1);
  }
  if (scenario === 'budget-exhausted') {
    writeSummary({ status: 'budget-exhausted', steps: [], runTotals });
    process.exit(1);
  }
  if (scenario === 'step-failed') {
    writeSummary({ status: 'step-failed', steps: [], failedStep: 'X-01', runTotals });
    process.exit(2);
  }
  // 'complete' and 'slow' both finish cleanly.
  writeSummary({ status: 'complete', steps: [], runTotals });
  process.exit(0);
}

main();
