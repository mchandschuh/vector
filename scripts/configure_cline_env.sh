#!/usr/bin/env bash

# Source this file from a parent shell to configure the live Cline SDK audit.
# The API key is kept in the desktop secret store and is never written to .env.

if [[ "${BASH_SOURCE[0]}" == "${0}" ]]; then
  echo "Source this script: . scripts/configure_cline_env.sh" >&2
  exit 2
fi

if [[ -z "${CLINE_PROVIDER:-}" ]]; then
  CLINE_PROVIDER="openrouter"
fi
export CLINE_PROVIDER

if [[ -n "${CLINE_API_KEY:-}" ]]; then
  export CLINE_API_KEY
  return 0
fi

if ! command -v secret-tool >/dev/null 2>&1; then
  echo "secret-tool is required to configure CLINE_API_KEY" >&2
  return 1
fi

local_key="$(secret-tool lookup service vector provider "$CLINE_PROVIDER" name cline-api-key 2>/dev/null || true)"
if [[ -z "$local_key" ]]; then
  if [[ ! -t 0 ]]; then
    echo "No stored Cline API key and stdin is not interactive" >&2
    return 1
  fi
  read -r -s -p 'Enter OpenRouter API key: ' local_key
  printf '\n' >&2
  if [[ -z "$local_key" ]]; then
    echo "No API key supplied" >&2
    return 1
  fi
  if ! printf '%s' "$local_key" | secret-tool store \
      --label='Vector Cline API key' \
      service vector provider "$CLINE_PROVIDER" name cline-api-key; then
    echo "Could not store the Cline API key" >&2
    unset local_key
    return 1
  fi
fi

export CLINE_API_KEY="$local_key"
unset local_key