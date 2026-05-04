#!/usr/bin/env zsh
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
TARGET_DIR="${1:-$PWD}"
TARGET_DIR="$(cd "$TARGET_DIR" && pwd)"

cat > "$TARGET_DIR/.mcp.json" <<CONFIG
{
  "mcpServers": {
    "unity_ai_state_graph": {
      "command": "$ROOT_DIR/scripts/start-mcp-state-graph.zsh",
      "args": [],
      "env": {
        "AI_STATE_WORKSPACE": "$ROOT_DIR",
        "AI_STATE_PROJECTS_DIR": "$ROOT_DIR/projects",
        "UNITY_PROJECT_PATH": "$TARGET_DIR",
        "AI_STATE_AUTO_START_APP": "1"
      }
    }
  }
}
CONFIG

echo "Bound Claude Code MCP: $TARGET_DIR/.mcp.json"
