# B0052-01 — Define the HTTP command-file runtime boundary

## Objective

Expose the existing Vector command-file methodology through a local HTTP server without
creating an arbitrary process-execution API or changing command semantics.

## Requirements

- Accept exactly the existing command-file document shape: one `{ command, args }`
  object or a non-empty array of those objects.
- Validate and normalize the document before any command executes.
- Execute entries sequentially and stop on the first failure, matching
  `runCommandFiles()`.
- Reuse one startup-loaded command registry/module runtime and close it on server
  shutdown.
- Serialize HTTP command requests so a shared runtime context is not concurrently
  driven by independent command-file executions.
- Bound request body size and return sanitized structured errors.
- Provide liveness without requiring a command-file request.
- Preserve no-write behavior for malformed input and command validation failures.

## API contract

```text
GET  /healthz
POST /v1/command-file
Content-Type: application/json
Body: { "command": "doctor", "args": { "namespace": "janus" } }
   or: [{ "command": "...", "args": {} }, ...]
```

Successful command-file responses use the existing CLI envelope:

```json
{
  "action": "command-file",
  "results": [{ "command": "...", "result": {} }],
  "total": 1,
  "dryRun": false
}
```

## Security and operational boundary

- Use Node's standard HTTP server and JSON parsing; no shell interpolation or arbitrary
  child-process execution is introduced.
- Compose publishes the endpoint only on `127.0.0.1` by default.
- The server binds `0.0.0.0` only inside the container so the host port mapping can
  enforce the local boundary.
- Request bodies are limited to a bounded size and unsupported routes/methods fail
  without touching runtime state.
- Startup does not run migrations or reset data.

## Required tests

- Object and array request acceptance.
- Malformed JSON/document rejection before runner invocation.
- Method/path/content-type/size rejection.
- Sequential request serialization.
- Structured mapped command errors and status codes.
- Health response and graceful close.
- Existing command-file runner regression suite remains passing.

## Planned commit

`B0052-C2: Add Vector command-file HTTP runtime`

## Evidence status

`planned` before implementation. Container-backed persistence and trusted-module
reload remain B0052-02/B0052-03 evidence, not unit-test claims.