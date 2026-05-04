#!/usr/bin/env zsh
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
TARGET_DIR="${1:-$PWD}"
TARGET_DIR="$(cd "$TARGET_DIR" && pwd)"

"$ROOT_DIR/scripts/bind-codex-mcp.zsh" "$TARGET_DIR"
"$ROOT_DIR/scripts/bind-claude-mcp.zsh" "$TARGET_DIR"

echo "Unity project path: $TARGET_DIR"
echo "Web/API sidecar: auto-start on MCP launch, auto-stop on MCP exit when owned by this MCP process."
