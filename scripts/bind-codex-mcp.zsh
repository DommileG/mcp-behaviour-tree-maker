#!/usr/bin/env zsh
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
TARGET_DIR="${1:-$PWD}"
TARGET_DIR="$(cd "$TARGET_DIR" && pwd)"
CODEX_DIR="$TARGET_DIR/.codex"

mkdir -p "$CODEX_DIR"

cat > "$CODEX_DIR/config.toml" <<CONFIG
[mcp_servers.unity_ai_state_graph]
command = "$ROOT_DIR/scripts/start-mcp-state-graph.zsh"
args = []

[mcp_servers.unity_ai_state_graph.env]
AI_STATE_WORKSPACE = "$ROOT_DIR"
AI_STATE_PROJECTS_DIR = "$ROOT_DIR/projects"
UNITY_PROJECT_PATH = "$TARGET_DIR"
AI_STATE_AUTO_START_APP = "1"
CONFIG

echo "Bound Codex MCP: $CODEX_DIR/config.toml"
