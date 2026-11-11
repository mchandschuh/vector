#!/usr/bin/env bash
set -euo pipefail

: "${POSTGRES_USER:?POSTGRES_USER is required}"
: "${POSTGRES_DB:?POSTGRES_DB is required}"
: "${VDB_TEST_DATABASE:=vdb_test}"

for identifier in "$POSTGRES_USER" "$POSTGRES_DB" "$VDB_TEST_DATABASE"; do
  if [[ ! "$identifier" =~ ^[a-z_][a-z0-9_]*$ ]]; then
    echo "Database names and roles must be lowercase PostgreSQL identifiers: $identifier" >&2
    exit 1
  fi
done

psql --set=ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<'SQL'
CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS age;
SQL

if ! psql --tuples-only --no-align --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" --command "SELECT 1 FROM pg_database WHERE datname = '${VDB_TEST_DATABASE}'" | grep -qx '1'; then
  psql --set=ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" --command "CREATE DATABASE \"${VDB_TEST_DATABASE}\" OWNER \"${POSTGRES_USER}\""
fi

psql --set=ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$VDB_TEST_DATABASE" <<'SQL'
CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS age;
SQL