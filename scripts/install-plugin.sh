#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TARGET_DIR="${HOME}/.gemini/config/plugins/gemini-handoff"

chmod +x "${REPO_ROOT}/bin/gemini-handoff-server"
mkdir -p "$(dirname "${TARGET_DIR}")"

if [[ -L "${TARGET_DIR}" ]]; then
  rm -f "${TARGET_DIR}"
elif [[ -e "${TARGET_DIR}" ]]; then
  echo "Target exists and is not a symlink: ${TARGET_DIR}" >&2
  exit 1
fi

ln -s "${REPO_ROOT}" "${TARGET_DIR}"
echo "Linked plugin: ${TARGET_DIR} -> ${REPO_ROOT}"

if [[ -n "${ANTIGRAVITY_CSRF_TOKEN:-}" ]]; then
  curl -sf -H "Content-Type: application/json" \
    -H "x-codeium-csrf-token: ${ANTIGRAVITY_CSRF_TOKEN}" \
    -d '{"serverName": "gemini-handoff_handoff"}' \
    "http://${ANTIGRAVITY_LS_ADDRESS:-localhost:5387}/exa.language_server_pb.LanguageServerService/RefreshMcpServers" >/dev/null || true
  echo "Requested MCP server refresh for gemini-handoff_handoff"
fi
