#!/usr/bin/env bash
set -u
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
allow_live_agents=false
for arg in "$@"; do
  case "$arg" in
    --allow-live-agents) allow_live_agents=true ;;
    --strict) ;;
    --report) printf 'AUDIT_LOG_ALL_ERROR report_mode_not_supported\n' >&2; exit 2 ;;
    --*) printf 'AUDIT_LOG_ALL_ERROR unsupported_option=%s\n' "$arg" >&2; exit 2 ;;
    *) printf 'AUDIT_LOG_ALL_ERROR unsupported_argument=%s\n' "$arg" >&2; exit 2 ;;
  esac
done
if [ "${npm_config_allow_live_agents:-}" = "true" ] || [ "${npm_config_allow_live_agents:-}" = "1" ]; then
  allow_live_agents=true
fi
LOG_FILE="${ROOT_DIR}/audit.log"
IMAGE="vector-postgres:pg17-age-1.6.0-pgvector-0.8.2"
RUN_ID="audit-log-all-$(date +%s)-$$"
CONTAINER="vector-${RUN_ID}"
DATA_DIR="/tmp/${CONTAINER}-data"
EVIDENCE_FILE="/tmp/${CONTAINER}-evidence.json"
PORT=$((30000 + ($$ % 7000)))
HTTP_PORT=$((40000 + ($$ % 5000)))
CONTROL_PORT=$((HTTP_PORT + 1))
SERVER_PID=""
cleanup() {
  local trap_exit=$?
  local cleanup_error=0
  if [ -n "$SERVER_PID" ]; then
    kill -TERM -- "-$SERVER_PID" >/dev/null 2>&1 || kill -TERM "$SERVER_PID" >/dev/null 2>&1 || true
    wait "$SERVER_PID" >/dev/null 2>&1 || true
  fi
  docker rm -f "$CONTAINER" >/dev/null 2>&1 || true
  docker run --rm --user 0:0 -v /tmp:/host-tmp alpine:3.20 sh -c "rm -rf /host-tmp/${CONTAINER}-data /host-tmp/${RUN_ID}-*" >/dev/null 2>&1 || cleanup_error=1
  rm -f "$EVIDENCE_FILE"
  docker ps -a --format '{{.Names}}' | grep -Fxq "$CONTAINER" && cleanup_error=1 || true
  [ -e "$DATA_DIR" ] && cleanup_error=1 || true
  [ -e "$EVIDENCE_FILE" ] && cleanup_error=1 || true
  compgen -G "/tmp/${RUN_ID}-*" >/dev/null && cleanup_error=1 || true
  [ "$cleanup_error" -eq 0 ] || { printf 'teardown=failed\n'; exit 1; }
  printf 'teardown=verified container_absent=true data_absent=true evidence_absent=true artifacts_absent=true\n'
  exit "$trap_exit"
}
mkdir -p "$DATA_DIR"
: > "$LOG_FILE"
exec > "$LOG_FILE" 2>&1
trap cleanup EXIT INT TERM
cd "$ROOT_DIR" || exit 1
set -a
# shellcheck disable=SC1091
. "$ROOT_DIR/.env"
set +a
command -v docker >/dev/null 2>&1 || { printf 'AUDIT_LOG_ALL_ERROR docker_not_found\n'; exit 1; }
: "${VDB_POSTGRES_USER:?VDB_POSTGRES_USER is required in .env}"
: "${VDB_POSTGRES_PASSWORD:?VDB_POSTGRES_PASSWORD is required in .env}"
: "${VDB_POSTGRES_DATABASE:?VDB_POSTGRES_DATABASE is required in .env}"
: "${VDB_TEST_DATABASE:?VDB_TEST_DATABASE is required in .env}"
export VDB_DB_HOST=127.0.0.1 VDB_DB_PORT="$PORT" VDB_DB_NAME="$VDB_TEST_DATABASE" VDB_DB_USER="$VDB_POSTGRES_USER" VDB_DB_PASSWORD="$VDB_POSTGRES_PASSWORD" VDB_DB_SSL=false
DB_ARGS=(--db-host 127.0.0.1 --db-port "$PORT" --db-name "$VDB_TEST_DATABASE" --db-user "$VDB_POSTGRES_USER" --db-password "$VDB_POSTGRES_PASSWORD" --no-db-ssl)
if [ "$allow_live_agents" = true ]; then
  export LIVE_AUDIT_RUN_ID="$RUN_ID" LIVE_AUDIT_EVIDENCE_FILE="$EVIDENCE_FILE"
fi
printf 'audit_log_all_fixture container=%s port=%s data_dir=%s image=%s\n' "$CONTAINER" "$PORT" "$DATA_DIR" "$IMAGE"
printf 'audit_log_all_scope provider_live_execution=%s\n' "$([ "$allow_live_agents" = true ] && printf enabled || printf disabled)"
if [ "$allow_live_agents" = true ]; then printf 'audit_log_all_evidence_scope run_id=%s evidence_file=%s\n' "$LIVE_AUDIT_RUN_ID" "$LIVE_AUDIT_EVIDENCE_FILE"; fi
docker run -d --name "$CONTAINER" -p "127.0.0.1:${PORT}:5432" -v "${DATA_DIR}:/var/lib/postgresql/data" -v "$ROOT_DIR/docker/postgres/initdb:/docker-entrypoint-initdb.d:ro" -e POSTGRES_USER="$VDB_POSTGRES_USER" -e POSTGRES_PASSWORD="$VDB_POSTGRES_PASSWORD" -e POSTGRES_DB="$VDB_POSTGRES_DATABASE" -e VDB_TEST_DATABASE="$VDB_TEST_DATABASE" "$IMAGE" postgres -c shared_preload_libraries=age >/dev/null || exit 1
ready=false
for _ in $(seq 1 60); do
  if docker exec "$CONTAINER" pg_isready -U "$VDB_POSTGRES_USER" -d "$VDB_POSTGRES_DATABASE" >/dev/null 2>&1; then ready=true; break; fi
  sleep 2
done
[ "$ready" = true ] || { printf 'AUDIT_LOG_ALL_ERROR postgres_not_ready\n'; docker logs "$CONTAINER" || true; exit 1; }
# Audits such as b0030-compiled-cli-discovery and b0053-restart-recovery run dist/;
# build it from the current source so they never exercise a stale build.
printf '%s\n' '--- build ---'
npm run build -- --pretty false && mkdir -p dist/core/storage/postgres && rm -rf dist/core/storage/postgres/sql && cp -R src/core/storage/postgres/sql dist/core/storage/postgres/sql
build_exit=$?
[ "$build_exit" -eq 0 ] || { printf 'build_exit_code=%s\n' "$build_exit"; exit "$build_exit"; }
printf '%s\n' '--- prepare:test-db ---'
npm run prepare:test-db -- "${DB_ARGS[@]}"
prepare_exit=$?
[ "$prepare_exit" -eq 0 ] || { printf 'prepare_exit_code=%s\n' "$prepare_exit"; exit "$prepare_exit"; }
printf '%s\n' '--- managed Vector HTTP server ---'
setsid env \
  VDB_DB_HOST=127.0.0.1 VDB_DB_PORT="$PORT" VDB_DB_NAME="$VDB_TEST_DATABASE" VDB_DB_USER="$VDB_POSTGRES_USER" VDB_DB_PASSWORD="$VDB_POSTGRES_PASSWORD" VDB_DB_SSL=false \
  VDB_HTTP_HOST=127.0.0.1 VDB_HTTP_PORT="$HTTP_PORT" VDB_CONTROL_HOST=127.0.0.1 VDB_CONTROL_PORT="$CONTROL_PORT" \
  VDB_EMBEDDING_SUPERVISOR_ENABLED=false VDB_AGENT_WORK_SUPERVISOR_ENABLED=false \
  "$ROOT_DIR/node_modules/.bin/tsx" "$ROOT_DIR/src/server/main.ts" > "/tmp/${RUN_ID}-server.log" 2>&1 &
SERVER_PID=$!
VECTOR_SERVER_ENDPOINT="http://127.0.0.1:${HTTP_PORT}"
VECTOR_CONTROL_ENDPOINT="http://127.0.0.1:${CONTROL_PORT}"
export VECTOR_SERVER_ENDPOINT VECTOR_CONTROL_ENDPOINT
server_ready=false
for _ in $(seq 1 120); do
  if curl --silent --show-error --fail --max-time 1 "${VECTOR_SERVER_ENDPOINT}/healthz" >/dev/null 2>&1 \
    && curl --silent --show-error --fail --max-time 1 "${VECTOR_CONTROL_ENDPOINT}/healthz" >/dev/null 2>&1; then
    server_ready=true
    break
  fi
  sleep 1
done
[ "$server_ready" = true ] || { printf 'AUDIT_LOG_ALL_ERROR vector_server_not_ready\n'; cat "/tmp/${RUN_ID}-server.log"; exit 1; }
printf 'managed_vector_http public=%s control=%s\n' "$VECTOR_SERVER_ENDPOINT" "$VECTOR_CONTROL_ENDPOINT"
printf '%s\n' '--- test:all ---'
if [ "$allow_live_agents" = true ]; then
  npm run test:all -- --allow-live-agents "${DB_ARGS[@]}"
else
  npm run test:all -- "${DB_ARGS[@]}"
fi
audit_exit=$?
printf 'audit_exit_code=%s\n' "$audit_exit"
exit "$audit_exit"