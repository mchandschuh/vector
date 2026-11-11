// Redact anything that looks like a secret from a tool input/output string
// before it lands in the live-events JSONL or status.json. Conservative:
// matches sk-/sk-or-/Bearer/JWT/password= prefixes and any *_PASSWORD/
// *_TOKEN/*_SECRET/*_CREDENTIAL/API_KEY-style env-var assignment. Keeps the
// heuristic local and dependency-free.
const SECRET_PATTERNS = [
  /sk-[A-Za-z0-9_-]{16,}/g,
  /sk-or-[A-Za-z0-9_-]{16,}/g,
  /Bearer\s+[A-Za-z0-9._~+/=-]{16,}/gi,
  /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g, // JWT
  // Anything starting with a known-sensitive env-var name (VDB_*, DB_*,
  // API_KEY, SECRET, *PASSWORD, *TOKEN, *CREDENTIAL) followed by '=' gets
  // redacted -- a model shelling out to `cat .env` or similar during an
  // act turn must not leak raw credentials into a durable log artifact.
  /(?:VDB_[A-Z_]+|DB_[A-Z_]+|API_KEY|SECRET|PASSWORD|TOKEN|CREDENTIAL)\s*=\s*['"]?[^\s'",]+['"]?/gi,
];

export function redactSecrets(s) {
  if (typeof s !== 'string') return s;
  let out = s;
  for (const re of SECRET_PATTERNS) out = out.replace(re, '[REDACTED]');
  return out;
}

// Stringify arbitrary structured input/output for the live-events stream.
// Truncates large payloads to keep the JSONL bounded; full payloads are
// still available in the verbose *-events.jsonl via --verbose-events.
export const INPUT_PREVIEW_CHARS = 240;
export const OUTPUT_PREVIEW_CHARS = 120;
export function previewPayload(value, maxChars) {
  let s;
  if (typeof value === 'string') s = value;
  else {
    try {
      s = JSON.stringify(value);
    } catch {
      s = String(value);
    }
  }
  s = redactSecrets(s);
  if (s.length > maxChars) {
    return `${s.slice(0, maxChars)}... [truncated ${s.length - maxChars} chars, see --verbose-events for full]`;
  }
  return s;
}

// Heuristically extract the file path from a tool input object. The
// vocabulary of tool names varies between Cline builds, so we look for the
// *property* that holds the path (`path`, `file_path`, `target_path`,
// `notebook_path`) instead of hard-coding the tool vocabulary. Same applies
// to `command`/`cmd` for CLI invocations. If neither matches, the entry
// just shows the tool name. Plural-array forms (read_files takes
// `{files: [{path: ...}, ...]}`; run_commands takes `{commands: [...]}`)
// are unwrapped to the first non-null entry so the activity ring still
// surfaces a meaningful path or command string for the most common case.
export function extractFileFromInput(input) {
  if (!input || typeof input !== 'object') return null;
  const single = input.path ?? input.file_path ?? input.target_path ?? input.notebook_path;
  if (single) return single;
  for (const plural of ['files', 'file_paths', 'paths', 'edits']) {
    const arr = input[plural];
    if (Array.isArray(arr) && arr.length > 0) {
      const first = arr[0];
      if (typeof first === 'string') return first;
      if (first && typeof first === 'object') {
        return first.path ?? first.file_path ?? first.target_path ?? null;
      }
    }
  }
  return null;
}

export function extractCommandFromInput(input) {
  if (!input || typeof input !== 'object') return null;
  const single = input.command ?? input.cmd ?? input.shell_command;
  if (single) return single;
  for (const plural of ['commands', 'cmd', 'shell_commands']) {
    const arr = input[plural];
    if (Array.isArray(arr) && arr.length > 0) {
      const first = arr[0];
      if (typeof first === 'string') return first;
      if (first && typeof first === 'object') {
        return first.command ?? first.cmd ?? null;
      }
    }
  }
  return null;
}

export function classifyToolOperation(toolName, input) {
  if (!toolName) return 'unknown';
  const n = toolName.toLowerCase();
  if (n.includes('write') || n.includes('create')) return 'write';
  if (n.includes('edit') || n.includes('patch') || n.includes('modify') || n.includes('replace')) return 'edit';
  if (n.includes('delete') || n.includes('remove')) return 'delete';
  if (n.includes('read') || n.includes('view') || n.includes('get')) return 'read';
  if (extractCommandFromInput(input)) return 'shell';
  return 'tool';
}

// Max number of CLI invocations retained in the activity block's
// `lastCliCalls` ring buffer.
const LAST_CLI_CALLS_KEEP = 5;

/**
 * `ActivityTracker` -- per-attempt observability state. Populated live by
 * `step_iterator.js`'s SDK event handler and exposed both as the
 * `activity` block in `status.json` (throttled) and as a per-event JSONL
 * stream (unthrottled, but filtered). Extracted from `step_iterator.js`'s
 * former module-level `makeActivityState`/`touchFile`/`pushCliCall`
 * functions as part of the OOP prefactor described in
 * `.docs/long-term-planning/automation_orchestrator_design_notes.md`. The
 * serialized shape (own enumerable properties) is byte-for-byte unchanged
 * from the plain object the old `makeActivityState()` returned, so no
 * `status.json`/live-events schema changes.
 */
export class ActivityTracker {
  constructor() {
    this.currentState = 'idle';
    this.currentTool = null;      // { name, toolCallId, startedAt, inputPreview }
    this.lastEventAt = null;      // ISO ts; supervisors compute their own
                                   // "seconds since last event" from this
                                   // + their own clock.
    this.iterationsSoFar = 0;
    this.toolCallsSoFar = 0;
    this.filesTouched = [];       // [{ path, firstSeenAt, lastSeenAt,
                                   //    lastReadAt, lastEditAt, operations:
                                   //    [{op, at}], summaryCount: N }]
                                   // Tracks EVERY file operation (read,
                                   // write, edit, delete, etc.) per path,
                                   // not just the latest.
    this.lastCliCalls = [];       // ring of last 5: [{ ts, command, exitOk?, durationMs?, toolName }]
    this.tokensThisAttempt = {
      input: 0, output: 0, cacheRead: 0, cacheWrite: 0, costUsd: 0,
    };
  }

  // Record one file-touching operation against filesTouched.
  // Tracks per-path: every operation (not just the latest), distinct
  // lastReadAt / lastEditAt timestamps, and a total summaryCount.
  touchFile(path, operation) {
    if (!path) return;
    const now = new Date().toISOString();
    const isRead = operation === 'read';
    const isMutating = operation === 'write' || operation === 'edit' || operation === 'delete' || operation === 'patch';
    let entry = this.filesTouched.find((f) => f.path === path);
    if (!entry) {
      entry = {
        path,
        firstSeenAt: now,
        lastSeenAt: now,
        lastReadAt: isRead ? now : null,
        lastEditAt: isMutating ? now : null,
        operations: [{ op: operation, at: now }],
        summaryCount: 1,
      };
      this.filesTouched.push(entry);
    } else {
      entry.lastSeenAt = now;
      if (isRead) entry.lastReadAt = now;
      if (isMutating) entry.lastEditAt = now;
      entry.operations.push({ op: operation, at: now });
      entry.summaryCount += 1;
      // Keep operations list bounded so a hot file (read repeatedly during
      // research) doesn't grow unbounded. Cap at 50 entries; supervisors
      // can use firstSeenAt/lastSeenAt for total span.
      if (entry.operations.length > 50) {
        entry.operations.splice(0, entry.operations.length - 50);
      }
    }
  }

  pushCliCall(entry) {
    this.lastCliCalls.unshift(entry);
    if (this.lastCliCalls.length > LAST_CLI_CALLS_KEEP) {
      this.lastCliCalls.length = LAST_CLI_CALLS_KEEP;
    }
  }
}
