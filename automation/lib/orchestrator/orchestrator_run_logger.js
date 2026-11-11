import { appendFileSync, mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { sanitizeRoleDetails } from './role_telemetry.js';

function writeAtomicJson(path, value) {
  const temporaryPath = `${path}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(temporaryPath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  renameSync(temporaryPath, path);
}

/**
 * `OrchestratorRunLogger` -- mirrors `automation/lib/run_logger.js`'s
 * `RunLogger` pattern for the orchestrator's OWN output files (distinct
 * from the monitored task's own status.json/run.log, which the
 * orchestrator only reads, never writes). Writes:
 *   - orchestrator.log            line-numbered console mirror
 *   - orchestrator-status.json    heartbeat, updated every poll
 *   - review-NN.json              one per poll, the full verdict + reviewer cost
 *   - orchestrator-summary.json   written once at the end
 */
export class OrchestratorRunLogger {
  constructor(logDir, { quiet = false, output = process.stdout, errorOutput = process.stderr, heartbeatIntervalMs = 30_000 } = {}) {
    this.logDir = logDir;
    this.logPath = join(logDir, 'orchestrator.log');
    this.statusPath = join(logDir, 'orchestrator-status.json');
    this.summaryPath = join(logDir, 'orchestrator-summary.json');
    this.quiet = quiet;
    this.output = output;
    this.errorOutput = errorOutput;
    this.heartbeatIntervalMs = heartbeatIntervalMs;
    this.lineNumber = 0;
    this.reviewCount = 0;
    this.status = {};
    this.heartbeatTimer = null;
    this.activeProgress = null;
  }

  terminal(message, { force = false, error = false } = {}) {
    if (this.quiet && !force) return;
    const stream = error ? this.errorOutput : this.output;
    stream.write(`${String(message)}\n`);
  }

  log(message) {
    this.terminal(message);
    this.append(message);
  }

  logWarn(message) {
    this.terminal(message, { error: true });
    this.append(message);
  }

  logError(message) {
    this.terminal(message, { force: true, error: true });
    this.append(message);
  }

  append(message) {
    try {
      mkdirSync(this.logDir, { recursive: true });
      for (const line of String(message).split('\n')) {
        this.lineNumber += 1;
        appendFileSync(this.logPath, `${this.lineNumber}\t${line}\n`, 'utf8');
      }
    } catch {
      // Best-effort only.
    }
  }

  writeStatus(status) {
    this.status = { ...this.status, ...status, updatedAt: new Date().toISOString() };
    mkdirSync(this.logDir, { recursive: true });
    writeAtomicJson(this.statusPath, this.status);
    return this.status;
  }

  writeReview(verdict, extra = {}) {
    this.reviewCount += 1;
    const path = join(this.logDir, `review-${String(this.reviewCount).padStart(2, '0')}.json`);
    writeFileSync(path, JSON.stringify({ ...verdict.toJSON(), ...extra, generatedAt: new Date().toISOString() }, null, 2), 'utf8');
    return path;
  }

  writeSummary(summary) {
    mkdirSync(this.logDir, { recursive: true });
    writeAtomicJson(this.summaryPath, { ...summary, generatedAt: new Date().toISOString() });
    this.terminal(`Orchestrator summary written to ${this.summaryPath}`, { force: true });
    return this.summaryPath;
  }

  reportBoundary(telemetry) {
    const role = telemetry.role ?? 'direct-role';
    const state = telemetry.state === 'failed' ? 'FAILED' : telemetry.state;
    const details = sanitizeRoleDetails(telemetry.error?.details ?? telemetry.details, { root: process.cwd() });
    const detailText = details
      ? Object.entries(details)
        .filter(([, value]) => value !== null && value !== undefined && typeof value !== 'object')
        .map(([key, value]) => `${key}=${value}`)
        .join(' ')
      : '';
    this.terminal(`[${role}] ${state}: ${telemetry.boundary}${detailText ? ` (${detailText})` : ''}`, { error: telemetry.state === 'failed' });
    if (telemetry.state === 'entered') {
      this.activeProgress = { role, boundary: telemetry.boundary, startedAt: Date.now() };
      this.startHeartbeat();
    } else if (telemetry.state === 'failed' || (telemetry.state === 'passed' && this.activeProgress?.role === role && this.activeProgress?.boundary === telemetry.boundary)) {
      this.stopHeartbeat();
    }
  }

  startHeartbeat() {
    if (this.quiet || this.heartbeatTimer || !this.activeProgress || this.heartbeatIntervalMs <= 0) return;
    this.heartbeatTimer = setInterval(() => {
      if (!this.activeProgress) return;
      const elapsedSeconds = Math.floor((Date.now() - this.activeProgress.startedAt) / 1000);
      this.terminal(`[${this.activeProgress.role}] still running at ${this.activeProgress.boundary}; elapsed=${elapsedSeconds}s`);
    }, this.heartbeatIntervalMs);
    this.heartbeatTimer.unref?.();
  }

  stopHeartbeat() {
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    this.heartbeatTimer = null;
    this.activeProgress = null;
  }

  writeRoleEventLog(role, eventLog) {
    this.writeStatus({ roleEventLogs: [...(this.status.roleEventLogs ?? []).filter((entry) => entry.role !== role), { role, ...eventLog }] });
  }
}
