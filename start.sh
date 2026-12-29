#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")"
if command -v node >/dev/null 2>&1; then
  exec node scripts/serve.mjs "$@"
elif [[ -n "${CODEX_MCP_NODE_PATH:-}" && -x "$CODEX_MCP_NODE_PATH" ]]; then
  exec "$CODEX_MCP_NODE_PATH" scripts/serve.mjs "$@"
elif [[ -x /usr/lib/chatgpt/resources/cua_node/bin/node ]]; then
  exec /usr/lib/chatgpt/resources/cua_node/bin/node scripts/serve.mjs "$@"
else
  printf 'Install Node.js 22 or newer, then run ./start.sh again.\n' >&2
  exit 1
fi
