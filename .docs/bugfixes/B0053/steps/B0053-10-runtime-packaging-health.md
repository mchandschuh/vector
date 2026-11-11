# B0053-10 — Package lifecycle and health

## Objective

Make server and worker lifecycle observable and packageable under an external supervisor without
coupling Vector core to systemd.

## Design

- Separate liveness, readiness, and degraded status.
- Expose database, module, queue, worker, and active-attempt facts without secrets.
- Make SIGTERM shutdown stop new work, settle/release owned resources, and close runtime state.
- Leave systemd/Compose supervision outside core.

## Implement

- Add image/Compose entrypoints, environment documentation, and health/readiness fields.
- Keep Janus-specific paths configurable by environment.
- Preserve localhost-only default publication.

## Test

- Compose rendering and image build.
- Liveness/readiness/degraded states.
- SIGTERM and startup failure behavior.
- Server lock release and worker registration shutdown.

## Review

- Verify the Vector service does not start a repository-local PostgreSQL service when used by
  Janus.
- Verify secrets are not logged or committed.

## Commit

`B0053-C12: Package Vector server and worker lifecycle health`

## Completion record

- **Status:** implementation completed; fresh OS/process lifecycle and full restart evidence remain C13.
- **Implementation:** reconciled health/readiness with AgentWork and externally supervised workers,
  added worker registration revoke-on-stop, packaged both entrypoints, added `start:worker`, and
  documented external supervisor/environment/signal contracts.
- **Validation:** focused health/HTTP/worker tests, typecheck, lint, build, Compose rendering, and
  Docker image build passed after the final relevant changes.
- **Image evidence:** `vector-runtime:b0053-c12`, manifest
  `sha256:2e9b317e1c8acf5862430cffaf053631f8876a38927058cfc2b6adb3b076b9c3`.
- **Scope:** the pre-existing `compose.yaml` change was preserved and excluded; no PostgreSQL or
  Janus deployment change was added.
- **Limitation:** fresh SIGTERM/startup-failure and full worker registration/lease recovery evidence
  remain C13 operator gates.